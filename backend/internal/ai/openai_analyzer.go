package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/openai/openai-go/v3"
	"github.com/openai/openai-go/v3/packages/respjson"
	"github.com/openai/openai-go/v3/responses"
	"github.com/pitercoding/tickordo/internal/models"
)

const (
	// analyzeTimeout limits how long a single OpenAI triage call may take.
	analyzeTimeout = 60 * time.Second

	// maxOutputTokens caps the tokens a single triage call may generate,
	// including reasoning tokens, to bound the cost of each response.
	maxOutputTokens = 4096

	// maxCategoryLength matches the VARCHAR(50) limit of ticket_triages.category.
	maxCategoryLength = 50

	// maxSuggestedTeamLength matches the VARCHAR(100) limit of ticket_triages.suggested_team.
	maxSuggestedTeamLength = 100
)

type OpenAIAnalyzer struct {
	client *OpenAIClient
	model  string

	// reasoningEffort is sent as reasoning.effort. Empty omits the field, so
	// the model uses its own default.
	reasoningEffort openai.ReasoningEffort
}

type triageResponse struct {
	Category        string  `json:"category"`
	Priority        string  `json:"priority"`
	Sentiment       string  `json:"sentiment"`
	SuggestedTeam   string  `json:"suggested_team"`
	Summary         string  `json:"summary"`
	SuggestedAction string  `json:"suggested_action"`
	Confidence      float64 `json:"confidence"`
}

func NewOpenAIAnalyzer(
	client *OpenAIClient,
	model string,
	reasoningEffort openai.ReasoningEffort,
) *OpenAIAnalyzer {
	return &OpenAIAnalyzer{
		client:          client,
		model:           model,
		reasoningEffort: reasoningEffort,
	}
}

func (a *OpenAIAnalyzer) Analyze(
	ctx context.Context,
	ticket *models.Ticket,
) (*models.TicketTriage, error) {
	if ticket == nil {
		return nil, fmt.Errorf("ticket cannot be nil")
	}

	schema := map[string]any{
		"type": "object",
		"properties": map[string]any{
			"category": map[string]any{
				"type":        "string",
				"description": "The main category of the support ticket, as a short label of at most 50 characters.",
			},
			"priority": map[string]any{
				"type":        "string",
				"enum":        []string{"low", "medium", "high", "critical"},
				"description": "The urgency of the support ticket.",
			},
			"sentiment": map[string]any{
				"type":        "string",
				"enum":        []string{"positive", "neutral", "negative", "frustrated"},
				"description": "The customer's emotional sentiment.",
			},
			"suggested_team": map[string]any{
				"type":        "string",
				"description": "The support team that should handle the ticket, at most 100 characters.",
			},
			"summary": map[string]any{
				"type":        "string",
				"description": "A concise summary of the customer's issue.",
			},
			"suggested_action": map[string]any{
				"type":        "string",
				"description": "The recommended next action for the support agent.",
			},
			"confidence": map[string]any{
				"type":        "number",
				"description": "The model's confidence in the overall triage, from 0 to 1.",
			},
		},
		"required": []string{
			"category",
			"priority",
			"sentiment",
			"suggested_team",
			"summary",
			"suggested_action",
			"confidence",
		},
		"additionalProperties": false,
	}

	input := fmt.Sprintf(
		"Analyze the following customer support ticket.\n\nTitle: %s\n\nDescription: %s",
		ticket.Title,
		ticket.Description,
	)

	params := responses.ResponseNewParams{
		Model: openai.ResponsesModel(a.model),
		Input: responses.ResponseNewParamsInputUnion{
			OfString: openai.String(input),
		},
		Instructions: openai.String(
			"You are a support ticket triage assistant. " +
				"Analyze the ticket and classify it accurately. " +
				"Return only the requested structured data.",
		),
		MaxOutputTokens: openai.Int(maxOutputTokens),
		// Tickets may contain personal data, and responses are never
		// retrieved later, so OpenAI should not store them.
		Store: openai.Bool(false),
		Text: responses.ResponseTextConfigParam{
			Format: responses.ResponseFormatTextConfigUnionParam{
				OfJSONSchema: &responses.ResponseFormatTextJSONSchemaConfigParam{
					Name:        "ticket_triage",
					Description: openai.String("Structured support ticket triage result."),
					Schema:      schema,
					Strict:      openai.Bool(true),
				},
			},
		},
	}

	if a.reasoningEffort != "" {
		params.Reasoning = openai.ReasoningParam{Effort: a.reasoningEffort}
	}

	// Bound the OpenAI call so a slow response cannot hang the request.
	ctx, cancel := context.WithTimeout(ctx, analyzeTimeout)
	defer cancel()

	response, err := a.client.Client.Responses.New(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("failed to analyze ticket with OpenAI: %w", err)
	}

	// Log usage before any check, since unusable responses are billed too.
	// When the SDK retries, this is the final response, not every attempt.
	logUsage(ctx, ticket, response)

	// An incomplete response (e.g. token limit reached) has truncated JSON.
	if response.Status != responses.ResponseStatusCompleted {
		return nil, fmt.Errorf(
			"OpenAI triage response not completed: status %q, reason %q",
			response.Status,
			response.IncompleteDetails.Reason,
		)
	}

	// A refusal produces no output text instead of the structured data.
	outputText := response.OutputText()
	if outputText == "" {
		return nil, fmt.Errorf("OpenAI triage response has no output text")
	}

	var result triageResponse

	if err := json.Unmarshal([]byte(outputText), &result); err != nil {
		return nil, fmt.Errorf("failed to decode OpenAI triage response: %w", err)
	}

	if err := result.validate(); err != nil {
		return nil, fmt.Errorf("invalid OpenAI triage response: %w", err)
	}

	return &models.TicketTriage{
		TicketID:        ticket.ID,
		Category:        truncate(result.Category, maxCategoryLength),
		Priority:        result.Priority,
		Sentiment:       result.Sentiment,
		SuggestedTeam:   truncate(result.SuggestedTeam, maxSuggestedTeamLength),
		Summary:         result.Summary,
		SuggestedAction: result.SuggestedAction,
		Confidence:      result.Confidence,
		Model:           a.model,
	}, nil
}

// logUsage logs the token usage of an OpenAI response in a single record. It
// logs only identifiers and counts, never the ticket or response content.
func logUsage(ctx context.Context, ticket *models.Ticket, response *responses.Response) {
	usage := response.Usage

	slog.InfoContext(ctx, "openai usage",
		"ticket_id", ticket.ID.String(),
		"response_id", response.ID,
		"model", response.Model,
		"status", response.Status,
		"input_tokens", usageCount(usage.InputTokens, usage.JSON.InputTokens),
		"cached_input_tokens", usageCount(usage.InputTokensDetails.CachedTokens, usage.InputTokensDetails.JSON.CachedTokens),
		"cache_write_tokens", usageCount(usage.InputTokensDetails.CacheWriteTokens, usage.InputTokensDetails.JSON.CacheWriteTokens),
		// output_tokens already includes reasoning_tokens; they are not summed.
		"output_tokens", usageCount(usage.OutputTokens, usage.JSON.OutputTokens),
		"reasoning_tokens", usageCount(usage.OutputTokensDetails.ReasoningTokens, usage.OutputTokensDetails.JSON.ReasoningTokens),
		"total_tokens", usageCount(usage.TotalTokens, usage.JSON.TotalTokens),
	)
}

// usageCount returns a token count, or "unknown" when the API omitted it or
// sent null, so a missing count is never reported as zero.
func usageCount(n int64, field respjson.Field) any {
	if !field.Valid() {
		return "unknown"
	}

	return n
}

// validate checks the fields that the JSON schema cannot fully guarantee.
func (r triageResponse) validate() error {
	switch r.Priority {
	case "low", "medium", "high", "critical":
	default:
		return fmt.Errorf("unexpected priority %q", r.Priority)
	}

	switch r.Sentiment {
	case "positive", "neutral", "negative", "frustrated":
	default:
		return fmt.Errorf("unexpected sentiment %q", r.Sentiment)
	}

	if strings.TrimSpace(r.Category) == "" ||
		strings.TrimSpace(r.SuggestedTeam) == "" ||
		strings.TrimSpace(r.Summary) == "" ||
		strings.TrimSpace(r.SuggestedAction) == "" {
		return fmt.Errorf("category, suggested_team, summary and suggested_action are required")
	}

	if r.Confidence < 0 || r.Confidence > 1 {
		return fmt.Errorf("confidence %v is out of range [0, 1]", r.Confidence)
	}

	return nil
}

// truncate shortens s to at most max runes so it fits its VARCHAR column.
func truncate(s string, max int) string {
	s = strings.TrimSpace(s)

	if utf8.RuneCountInString(s) <= max {
		return s
	}

	return string([]rune(s)[:max])
}
