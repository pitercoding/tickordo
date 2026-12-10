package repositories

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pitercoding/tickordo/internal/models"
)

// ErrTicketNotFound is returned when no ticket matches the given ID.
var ErrTicketNotFound = errors.New("ticket not found")

type TicketRepository struct {
	db *pgxpool.Pool
}

func NewTicketRepository(db *pgxpool.Pool) *TicketRepository {
	return &TicketRepository{
		db: db,
	}
}

func (r *TicketRepository) Create(ctx context.Context, ticket *models.Ticket) error {
	query := `
		INSERT INTO tickets (
			id,
			title,
			description,
			status
		)
		VALUES ($1, $2, $3, $4)
		RETURNING created_at, updated_at
	`

	err := r.db.QueryRow(
		ctx,
		query,
		ticket.ID,
		ticket.Title,
		ticket.Description,
		ticket.Status,
	).Scan(
		&ticket.CreatedAt,
		&ticket.UpdatedAt,
	)

	if err != nil {
		return fmt.Errorf("failed to create ticket: %w", err)
	}

	return nil
}

// latestTriageJoin attaches the category and priority of the most recent
// triage of each ticket. Both are NULL for tickets without one.
const latestTriageJoin = `
	LEFT JOIN LATERAL (
		SELECT
			category,
			priority
		FROM ticket_triages
		WHERE ticket_id = t.id
		ORDER BY created_at DESC, id DESC
		LIMIT 1
	) AS latest_triage ON TRUE
`

const ticketColumns = `
	t.id,
	t.title,
	t.description,
	t.status,
	latest_triage.category,
	latest_triage.priority,
	t.created_at,
	t.updated_at
`

// ticketOrderings maps each sort option to its ORDER BY clause. Only these
// fixed strings reach the query. The id breaks ties, so pages never overlap.
var ticketOrderings = map[models.TicketSort]string{
	// false sorts before true, so resolved tickets come last.
	models.SortPriority: `(t.status = 'resolved'),
		CASE latest_triage.priority
			WHEN 'critical' THEN 1
			WHEN 'high' THEN 2
			WHEN 'medium' THEN 3
			WHEN 'low' THEN 4
			ELSE 5
		END,
		t.created_at DESC, t.id DESC`,
	models.SortNewest:    "t.created_at DESC, t.id DESC",
	models.SortOldest:    "t.created_at ASC, t.id ASC",
	models.SortTitleAsc:  "lower(t.title) ASC, t.id ASC",
	models.SortTitleDesc: "lower(t.title) DESC, t.id DESC",
}

// ticketFilter builds the condition for the filters in params and the values
// of its placeholders.
func ticketFilter(params models.TicketListParams) (string, []any) {
	conditions := []string{"TRUE"}
	args := []any{}

	add := func(condition string, value string) {
		if value == "" {
			return
		}

		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(condition, len(args)))
	}

	add("t.status = $%d", params.Status)
	add("latest_triage.priority = $%d", params.Priority)
	add("latest_triage.category = $%d", params.Category)
	// strpos matches the text literally, unlike LIKE, where % and _ are wildcards.
	add("strpos(lower(t.title), lower($%d)) > 0", params.Query)

	return strings.Join(conditions, " AND "), args
}

// List returns the requested page of tickets and the matching totals.
func (r *TicketRepository) List(
	ctx context.Context,
	params models.TicketListParams,
) (*models.TicketList, error) {
	ordering, ok := ticketOrderings[params.Sort]
	if !ok {
		return nil, fmt.Errorf("unsupported ticket sort: %q", params.Sort)
	}

	condition, args := ticketFilter(params)

	list := &models.TicketList{
		Page:  params.Page,
		Limit: params.Limit,
	}

	countQuery := "SELECT COUNT(*) FILTER (WHERE " + condition + "), COUNT(*) FROM tickets AS t" + latestTriageJoin

	if err := r.db.QueryRow(ctx, countQuery, args...).Scan(&list.Total, &list.TotalUnfiltered); err != nil {
		return nil, fmt.Errorf("failed to count tickets: %w", err)
	}

	list.TotalPages = (list.Total + params.Limit - 1) / params.Limit

	query := fmt.Sprintf(
		"SELECT %s FROM tickets AS t %s WHERE %s ORDER BY %s LIMIT $%d OFFSET $%d",
		ticketColumns, latestTriageJoin, condition, ordering, len(args)+1, len(args)+2,
	)

	items, err := r.queryTickets(ctx, query, append(args, params.Limit, (params.Page-1)*params.Limit)...)
	if err != nil {
		return nil, err
	}

	list.Items = items

	return list, nil
}

// ListNeedingAttention returns unresolved tickets whose latest triage is
// critical or high, most urgent first and newest first within a priority.
func (r *TicketRepository) ListNeedingAttention(ctx context.Context, limit int) ([]models.Ticket, error) {
	query := "SELECT " + ticketColumns + " FROM tickets AS t" + latestTriageJoin + `
		WHERE t.status <> 'resolved'
			AND latest_triage.priority IN ('critical', 'high')
		ORDER BY (latest_triage.priority = 'critical') DESC, t.created_at DESC, t.id DESC
		LIMIT $1
	`

	return r.queryTickets(ctx, query, limit)
}

// ListCategories returns the distinct categories of the latest triages, in
// alphabetical order.
func (r *TicketRepository) ListCategories(ctx context.Context) ([]string, error) {
	query := `
		SELECT DISTINCT category
		FROM (
			SELECT DISTINCT ON (ticket_id) category
			FROM ticket_triages
			ORDER BY ticket_id, created_at DESC, id DESC
		) AS latest_triages
		ORDER BY category
	`

	rows, err := r.db.Query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("failed to get ticket categories: %w", err)
	}

	categories, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("failed to read ticket categories: %w", err)
	}

	if categories == nil {
		categories = []string{}
	}

	return categories, nil
}

// queryTickets runs a query selecting ticketColumns. The result is never nil,
// so it is encoded as [] instead of null.
func (r *TicketRepository) queryTickets(ctx context.Context, query string, args ...any) ([]models.Ticket, error) {
	rows, err := r.db.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to get tickets: %w", err)
	}
	defer rows.Close()

	tickets := make([]models.Ticket, 0)

	for rows.Next() {
		var ticket models.Ticket

		if err := rows.Scan(
			&ticket.ID,
			&ticket.Title,
			&ticket.Description,
			&ticket.Status,
			&ticket.LatestTriageCategory,
			&ticket.LatestTriagePriority,
			&ticket.CreatedAt,
			&ticket.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("failed to scan ticket: %w", err)
		}

		tickets = append(tickets, ticket)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("failed to iterate tickets: %w", err)
	}

	return tickets, nil
}

func (r *TicketRepository) GetByID(
	ctx context.Context,
	id uuid.UUID,
) (*models.Ticket, error) {
	query := `
		SELECT
			t.id,
			t.title,
			t.description,
			t.status,
			latest_triage.category,
			latest_triage.priority,
			t.created_at,
			t.updated_at
		FROM tickets AS t
		LEFT JOIN LATERAL (
			SELECT
				category,
				priority
			FROM ticket_triages
			WHERE ticket_id = t.id
			ORDER BY created_at DESC, id DESC
			LIMIT 1
		) AS latest_triage ON TRUE
		WHERE t.id = $1
	`

	var ticket models.Ticket

	err := r.db.QueryRow(
		ctx,
		query,
		id,
	).Scan(
		&ticket.ID,
		&ticket.Title,
		&ticket.Description,
		&ticket.Status,
		&ticket.LatestTriageCategory,
		&ticket.LatestTriagePriority,
		&ticket.CreatedAt,
		&ticket.UpdatedAt,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrTicketNotFound
		}

		return nil, fmt.Errorf("failed to get ticket: %w", err)
	}

	return &ticket, nil
}

func (r *TicketRepository) UpdateStatus(
	ctx context.Context,
	id uuid.UUID,
	status string,
) error {
	query := `
		UPDATE tickets
		SET
			status = $1,
			updated_at = NOW()
		WHERE id = $2
	`

	result, err := r.db.Exec(
		ctx,
		query,
		status,
		id,
	)
	if err != nil {
		return fmt.Errorf("failed to update ticket status: %w", err)
	}

	if result.RowsAffected() == 0 {
		return ErrTicketNotFound
	}

	return nil
}
