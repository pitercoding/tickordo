package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/google/uuid"
	"github.com/pitercoding/tickordo/internal/models"
	"github.com/pitercoding/tickordo/internal/ratelimit"
	"github.com/pitercoding/tickordo/internal/repositories"
	"github.com/pitercoding/tickordo/internal/services"
)

// busyRetryAfterSeconds is the Retry-After sent when every triage slot is in
// use. Slots free up as analyses finish, so a short wait is enough.
const busyRetryAfterSeconds = "5"

// ticketTriageService lists the service methods TicketTriageHandler calls.
// Production passes *services.TicketTriageService; tests pass a fake so they
// can return any error without a database or OpenAI.
type ticketTriageService interface {
	AnalyzeTicket(ctx context.Context, ticketID uuid.UUID) (*models.TicketTriage, error)
	ListTriagesByTicketID(ctx context.Context, ticketID uuid.UUID) ([]*models.TicketTriage, error)
	GetLatestTriageByTicketID(ctx context.Context, ticketID uuid.UUID) (*models.TicketTriage, error)
}

// The real service must keep satisfying ticketTriageService.
var _ ticketTriageService = (*services.TicketTriageService)(nil)

type TicketTriageHandler struct {
	service ticketTriageService
}

func NewTicketTriageHandler(
	service ticketTriageService,
) *TicketTriageHandler {
	return &TicketTriageHandler{
		service: service,
	}
}

func (h *TicketTriageHandler) Create(w http.ResponseWriter, r *http.Request) {
	// Extract the ticket ID from the URL.
	ticketID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, "invalid ticket ID", http.StatusBadRequest)
		return
	}

	// Triage takes no input besides the ticket ID, so any body content is
	// rejected instead of silently ignored. Reading one byte is enough to
	// tell; io.ReadFull returns io.EOF only when the body is empty. An empty
	// body with a Content-Type header (as the frontend sends) is accepted.
	if _, err := io.ReadFull(r.Body, make([]byte, 1)); !errors.Is(err, io.EOF) {
		writeError(w, "request body must be empty", http.StatusBadRequest)
		return
	}

	// Analyze the ticket and save the AI triage result.
	triage, err := h.service.AnalyzeTicket(r.Context(), ticketID)
	if err != nil {
		if errors.Is(err, repositories.ErrTicketNotFound) {
			writeError(w, "ticket not found", http.StatusNotFound)
			return
		}

		var quotaErr *services.QuotaExceededError
		if errors.As(err, &quotaErr) {
			w.Header().Set("Retry-After", ratelimit.RetryAfterSeconds(quotaErr.RetryAfter))
			writeError(w, "triage limit reached, please try again later", http.StatusTooManyRequests)
			return
		}

		if errors.Is(err, services.ErrTriageBusy) {
			w.Header().Set("Retry-After", busyRetryAfterSeconds)
			writeError(w, "triage service is busy, please try again shortly", http.StatusServiceUnavailable)
			return
		}

		slog.ErrorContext(r.Context(), "failed to triage ticket", "error", err)
		writeError(w, "failed to triage ticket", http.StatusInternalServerError)
		return
	}

	// Encode before writing headers so encoding errors can still return 500.
	response, err := json.Marshal(triage)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to marshal ticket triage response", "error", err)
		writeError(w, "failed to encode response", http.StatusInternalServerError)
		return
	}

	// Return the AI triage result as JSON.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write ticket triage response", "error", err)
	}
}

func (h *TicketTriageHandler) List(w http.ResponseWriter, r *http.Request) {
	// Extract the ticket ID from the URL.
	ticketID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, "invalid ticket ID", http.StatusBadRequest)
		return
	}

	// Load the ticket's triage history.
	triages, err := h.service.ListTriagesByTicketID(r.Context(), ticketID)
	if err != nil {
		if errors.Is(err, repositories.ErrTicketNotFound) {
			writeError(w, "ticket not found", http.StatusNotFound)
			return
		}

		slog.ErrorContext(r.Context(), "failed to list ticket triages", "error", err)
		writeError(w, "failed to retrieve ticket triage history", http.StatusInternalServerError)
		return
	}

	// A nil slice marshals to null; clients expect an array, even when empty.
	if triages == nil {
		triages = []*models.TicketTriage{}
	}

	// Encode before writing headers so encoding errors can still return 500.
	response, err := json.Marshal(triages)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to marshal ticket triages response", "error", err)
		writeError(w, "failed to encode response", http.StatusInternalServerError)
		return
	}

	// Return the triage history as JSON.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write ticket triages response", "error", err)
	}
}

func (h *TicketTriageHandler) GetLatest(w http.ResponseWriter, r *http.Request) {
	// Extract the ticket ID from the URL.
	ticketID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, "invalid ticket ID", http.StatusBadRequest)
		return
	}

	// Load the most recent triage for the ticket.
	triage, err := h.service.GetLatestTriageByTicketID(r.Context(), ticketID)
	if err != nil {
		if errors.Is(err, repositories.ErrTicketNotFound) {
			writeError(w, "ticket not found", http.StatusNotFound)
			return
		}

		if errors.Is(err, repositories.ErrTicketTriageNotFound) {
			writeError(w, "ticket triage not found", http.StatusNotFound)
			return
		}

		slog.ErrorContext(r.Context(), "failed to get latest ticket triage", "error", err)
		writeError(w, "failed to retrieve latest ticket triage", http.StatusInternalServerError)
		return
	}

	// Convert the response to JSON before writing the HTTP headers.
	response, err := json.Marshal(triage)
	if err != nil {
		slog.ErrorContext(r.Context(), "failed to marshal ticket triage", "error", err)
		writeError(w, "failed to retrieve latest ticket triage", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	if _, err := w.Write(response); err != nil {
		slog.WarnContext(r.Context(), "failed to write ticket triage response", "error", err)
	}
}
