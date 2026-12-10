package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/pitercoding/tickordo/internal/models"
	"github.com/pitercoding/tickordo/internal/repositories"
	"github.com/pitercoding/tickordo/internal/services"
)

const (
	// maxTitleLength matches the VARCHAR(255) limit of tickets.title.
	maxTitleLength = 255

	// maxDescriptionLength is an application rule (the column is TEXT): it
	// keeps tickets readable and bounds what is sent to OpenAI for triage.
	maxDescriptionLength = 5000

	// maxRequestBodyBytes caps JSON request bodies so a client cannot send
	// an arbitrarily large payload (1 MB). Larger bodies get a 413.
	maxRequestBodyBytes = 1 << 20
)

// ticketService lists the service methods TicketHandler calls. Production
// passes *services.TicketService; tests pass a fake so they can return any error without a database.
type ticketService interface {
	CreateTicket(ctx context.Context, title string, description string) (*models.Ticket, error)
	ListTickets(ctx context.Context, params models.TicketListParams) (*models.TicketList, error)
	ListTicketsNeedingAttention(ctx context.Context) ([]models.Ticket, error)
	ListTicketCategories(ctx context.Context) ([]string, error)
	GetTicketByID(ctx context.Context, id uuid.UUID) (*models.Ticket, error)
	UpdateTicketStatus(ctx context.Context, id uuid.UUID, status string) error
}

// The real service must keep satisfying ticketService.
var _ ticketService = (*services.TicketService)(nil)

type TicketHandler struct {
	service ticketService
}

type createTicketRequest struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

type updateTicketStatusRequest struct {
	Status string `json:"status"`
}

func NewTicketHandler(service ticketService) *TicketHandler {
	return &TicketHandler{
		service: service,
	}
}

func (h *TicketHandler) Create(w http.ResponseWriter, r *http.Request) {
	var request createTicketRequest

	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)

	if err := decodeJSONBody(r.Body, &request); err != nil {
		writeDecodeError(w, err)
		return
	}

	request.Title = strings.TrimSpace(request.Title)
	request.Description = strings.TrimSpace(request.Description)

	if request.Title == "" || request.Description == "" {
		writeError(w, "title and description are required", http.StatusBadRequest)
		return
	}

	if utf8.RuneCountInString(request.Title) > maxTitleLength {
		writeError(w, "title must be at most 255 characters", http.StatusBadRequest)
		return
	}

	if utf8.RuneCountInString(request.Description) > maxDescriptionLength {
		writeError(w, "description must be at most 5000 characters", http.StatusBadRequest)
		return
	}

	// PostgreSQL text columns cannot store the NUL character, so reject it
	// here instead of letting the insert fail with a 500.
	if strings.ContainsRune(request.Title, 0) || strings.ContainsRune(request.Description, 0) {
		writeError(w, "title and description must not contain null characters", http.StatusBadRequest)
		return
	}

	ticket, err := h.service.CreateTicket(
		r.Context(),
		request.Title,
		request.Description,
	)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to create ticket", "error", err)
		writeError(w, "failed to create ticket", http.StatusInternalServerError)
		return
	}

	response, err := json.Marshal(ticket)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to encode ticket response", "error", err)
		writeError(w, "failed to encode response", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write ticket response", "error", err)
	}
}

func (h *TicketHandler) List(w http.ResponseWriter, r *http.Request) {
	params, err := parseTicketListParams(r.URL.Query())
	if err != nil {
		writeError(w, err.Error(), http.StatusBadRequest)
		return
	}

	list, err := h.service.ListTickets(r.Context(), params)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to list tickets", "error", err)
		writeError(w, "failed to list tickets", http.StatusInternalServerError)
		return
	}

	writeJSON(w, r, list)
}

// ListNeedingAttention returns the most urgent unresolved tickets.
func (h *TicketHandler) ListNeedingAttention(w http.ResponseWriter, r *http.Request) {
	tickets, err := h.service.ListTicketsNeedingAttention(r.Context())
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to list tickets needing attention", "error", err)
		writeError(w, "failed to list tickets", http.StatusInternalServerError)
		return
	}

	writeJSON(w, r, tickets)
}

// ListCategories returns the categories that can be used to filter tickets.
func (h *TicketHandler) ListCategories(w http.ResponseWriter, r *http.Request) {
	categories, err := h.service.ListTicketCategories(r.Context())
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to list ticket categories", "error", err)
		writeError(w, "failed to list ticket categories", http.StatusInternalServerError)
		return
	}

	writeJSON(w, r, categories)
}

// writeJSON sends value with status 200.
func writeJSON(w http.ResponseWriter, r *http.Request, value any) {
	response, err := json.Marshal(value)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to marshal response", "error", err)
		writeError(w, "failed to encode response", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write response", "error", err)
	}
}

func (h *TicketHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, "invalid ticket ID", http.StatusBadRequest)
		return
	}

	ticket, err := h.service.GetTicketByID(r.Context(), id)
	if err != nil {
		if errors.Is(err, repositories.ErrTicketNotFound) {
			writeError(w, "ticket not found", http.StatusNotFound)
			return
		}

		slog.ErrorContext(r.Context(), "failed to get ticket", "error", err)
		writeError(w, "failed to get ticket", http.StatusInternalServerError)
		return
	}

	response, err := json.Marshal(ticket)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to marshal ticket response", "error", err)
		writeError(w, "failed to encode response", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write ticket response", "error", err)
	}
}

func (h *TicketHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, "invalid ticket ID", http.StatusBadRequest)
		return
	}

	var request updateTicketStatusRequest

	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)

	if err := decodeJSONBody(r.Body, &request); err != nil {
		writeDecodeError(w, err)
		return
	}

	request.Status = strings.TrimSpace(request.Status)

	switch request.Status {
	case "open", "in_progress", "resolved":
		// Valid status.
	default:
		writeError(w, "invalid ticket status", http.StatusBadRequest)
		return
	}

	if err := h.service.UpdateTicketStatus(
		r.Context(),
		id,
		request.Status,
	); err != nil {
		if errors.Is(err, repositories.ErrTicketNotFound) {
			writeError(w, "ticket not found", http.StatusNotFound)
			return
		}

		slog.ErrorContext(r.Context(), "failed to update ticket status", "error", err)
		writeError(w, "failed to update ticket status", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
