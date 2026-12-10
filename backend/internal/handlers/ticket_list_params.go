package handlers

import (
	"errors"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/pitercoding/tickordo/internal/models"
)

const (
	defaultPageSize = 10
	maxPageSize     = 50

	// maxPage keeps the query offset far from overflowing.
	maxPage = 1_000_000

	// maxCategoryLength matches the VARCHAR(50) limit of ticket_triages.category.
	maxCategoryLength = 50
)

var (
	ticketStatuses   = []string{"open", "in_progress", "resolved"}
	ticketPriorities = []string{"low", "medium", "high", "critical"}
	ticketSorts      = []models.TicketSort{
		models.SortPriority,
		models.SortNewest,
		models.SortOldest,
		models.SortTitleAsc,
		models.SortTitleDesc,
	}
)

// parseTicketListParams reads the query of GET /tickets. A missing or empty
// parameter uses its default; an invalid one is an error whose message is safe
// to show to the client.
func parseTicketListParams(query url.Values) (models.TicketListParams, error) {
	params := models.TicketListParams{
		Page:     1,
		Limit:    defaultPageSize,
		Sort:     models.SortPriority,
		Status:   query.Get("status"),
		Priority: query.Get("priority"),
		Category: query.Get("category"),
		Query:    strings.TrimSpace(query.Get("q")),
	}

	if value := query.Get("page"); value != "" {
		page, err := strconv.Atoi(value)
		if err != nil || page < 1 || page > maxPage {
			return params, errors.New("page must be a positive integer")
		}

		params.Page = page
	}

	if value := query.Get("limit"); value != "" {
		limit, err := strconv.Atoi(value)
		if err != nil || limit < 1 || limit > maxPageSize {
			return params, errors.New("limit must be an integer between 1 and 50")
		}

		params.Limit = limit
	}

	if value := query.Get("sort"); value != "" {
		params.Sort = models.TicketSort(value)

		if !slices.Contains(ticketSorts, params.Sort) {
			return params, errors.New("invalid sort")
		}
	}

	if params.Status != "" && !slices.Contains(ticketStatuses, params.Status) {
		return params, errors.New("invalid ticket status")
	}

	if params.Priority != "" && !slices.Contains(ticketPriorities, params.Priority) {
		return params, errors.New("invalid priority")
	}

	if !isValidFilterText(params.Category, maxCategoryLength) {
		return params, errors.New("invalid category")
	}

	if !isValidFilterText(params.Query, maxTitleLength) {
		return params, errors.New("invalid search query")
	}

	return params, nil
}

// isValidFilterText rejects values PostgreSQL cannot compare (invalid UTF-8 or
// NUL) and values longer than the column they are matched against.
func isValidFilterText(value string, maxLength int) bool {
	return utf8.ValidString(value) &&
		!strings.ContainsRune(value, 0) &&
		utf8.RuneCountInString(value) <= maxLength
}
