package repositories

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/pitercoding/tickordo/internal/models"
)

// seedTicketList empties the tables and creates four tickets, one hour apart
// in the order listed:
//
//	"Alpha 100% broken"  resolved, critical, billing
//	"bravo login"        open,     high,     account
//	"Charlie login"      open,     critical, technical
//	"delta_report"       open,     not triaged
func seedTicketList(t *testing.T) *TicketRepository {
	t.Helper()

	db := requireTestDB(t)
	clearDashboardTables(t, db)
	repo := NewTicketRepository(db)
	triageRepo := NewTicketTriageRepository(db)
	base := time.Date(2024, time.May, 1, 9, 0, 0, 0, time.UTC)

	seeds := []struct {
		title, status, priority, category string
	}{
		{"Alpha 100% broken", "resolved", "critical", "billing"},
		{"bravo login", "open", "high", "account"},
		{"Charlie login", "open", "critical", "technical"},
		{"delta_report", "open", "", ""},
	}

	for i, seed := range seeds {
		at := base.Add(time.Duration(i) * time.Hour)
		ticket := createTestTicketWithStatus(t, repo, seed.title, seed.status)
		setTicketTimestamps(t, repo, ticket.ID, at, at)

		if seed.priority == "" {
			continue
		}

		triage := createTestTriage(t, triageRepo, uuid.New(), ticket.ID, seed.priority, at)

		if _, err := db.Exec(context.Background(), "UPDATE ticket_triages SET category = $1 WHERE id = $2", seed.category, triage.ID); err != nil {
			t.Fatalf("failed to set triage category: %v", err)
		}
	}

	return repo
}

func titles(tickets []models.Ticket) []string {
	result := []string{}

	for _, ticket := range tickets {
		result = append(result, ticket.Title)
	}

	return result
}

func TestTicketRepositoryListFiltersAndSorts(t *testing.T) {
	repo := seedTicketList(t)

	tests := []struct {
		name   string
		params models.TicketListParams
		want   []string
	}{
		{
			name:   "priority puts unresolved first, then critical to not analyzed",
			params: models.TicketListParams{Sort: models.SortPriority},
			want:   []string{"Charlie login", "bravo login", "delta_report", "Alpha 100% broken"},
		},
		{
			name:   "newest first",
			params: models.TicketListParams{Sort: models.SortNewest},
			want:   []string{"delta_report", "Charlie login", "bravo login", "Alpha 100% broken"},
		},
		{
			name:   "oldest first",
			params: models.TicketListParams{Sort: models.SortOldest},
			want:   []string{"Alpha 100% broken", "bravo login", "Charlie login", "delta_report"},
		},
		{
			name:   "title ascending ignores case",
			params: models.TicketListParams{Sort: models.SortTitleAsc},
			want:   []string{"Alpha 100% broken", "bravo login", "Charlie login", "delta_report"},
		},
		{
			name:   "title descending ignores case",
			params: models.TicketListParams{Sort: models.SortTitleDesc},
			want:   []string{"delta_report", "Charlie login", "bravo login", "Alpha 100% broken"},
		},
		{
			name:   "status",
			params: models.TicketListParams{Sort: models.SortOldest, Status: "resolved"},
			want:   []string{"Alpha 100% broken"},
		},
		{
			name:   "priority",
			params: models.TicketListParams{Sort: models.SortOldest, Priority: "critical"},
			want:   []string{"Alpha 100% broken", "Charlie login"},
		},
		{
			name:   "category",
			params: models.TicketListParams{Sort: models.SortOldest, Category: "account"},
			want:   []string{"bravo login"},
		},
		{
			name:   "search ignores case",
			params: models.TicketListParams{Sort: models.SortOldest, Query: "LOGIN"},
			want:   []string{"bravo login", "Charlie login"},
		},
		{
			name:   "percent is literal",
			params: models.TicketListParams{Sort: models.SortOldest, Query: "%"},
			want:   []string{"Alpha 100% broken"},
		},
		{
			name:   "underscore is literal",
			params: models.TicketListParams{Sort: models.SortOldest, Query: "_"},
			want:   []string{"delta_report"},
		},
		{
			name:   "filters combine",
			params: models.TicketListParams{Sort: models.SortOldest, Status: "open", Priority: "critical", Query: "login"},
			want:   []string{"Charlie login"},
		},
		{
			name:   "no match",
			params: models.TicketListParams{Sort: models.SortOldest, Query: "missing"},
			want:   []string{},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.params.Page, tt.params.Limit = 1, 10

			list, err := repo.List(context.Background(), tt.params)
			if err != nil {
				t.Fatalf("List returned error: %v", err)
			}

			if got := titles(list.Items); !slices.Equal(got, tt.want) {
				t.Errorf("titles = %q, want %q", got, tt.want)
			}

			if list.Total != len(tt.want) || list.TotalUnfiltered != 4 {
				t.Errorf("total = %d of %d, want %d of 4", list.Total, list.TotalUnfiltered, len(tt.want))
			}
		})
	}
}

func TestTicketRepositoryListPaginates(t *testing.T) {
	repo := seedTicketList(t)

	tests := []struct {
		page int
		want []string
	}{
		{page: 1, want: []string{"Alpha 100% broken", "bravo login", "Charlie login"}},
		{page: 2, want: []string{"delta_report"}},
		{page: 3, want: []string{}},
	}

	for _, tt := range tests {
		list, err := repo.List(context.Background(), models.TicketListParams{Page: tt.page, Limit: 3, Sort: models.SortOldest})
		if err != nil {
			t.Fatalf("List returned error: %v", err)
		}

		if got := titles(list.Items); list.Items == nil || !slices.Equal(got, tt.want) {
			t.Errorf("page %d titles = %q, want %q", tt.page, got, tt.want)
		}

		if list.Page != tt.page || list.Limit != 3 || list.Total != 4 || list.TotalPages != 2 {
			t.Errorf("page %d metadata = %+v", tt.page, list)
		}
	}
}

func TestTicketRepositoryListRejectsUnknownSort(t *testing.T) {
	repo := NewTicketRepository(requireTestDB(t))

	_, err := repo.List(context.Background(), models.TicketListParams{Page: 1, Limit: 10, Sort: "id; DROP TABLE tickets"})
	if err == nil {
		t.Fatal("expected an error for an unknown sort")
	}
}

func TestTicketRepositoryListNeedingAttention(t *testing.T) {
	repo := seedTicketList(t)

	// The resolved ticket is critical but needs no attention; critical comes
	// before high even though the high ticket exists too.
	tickets, err := repo.ListNeedingAttention(context.Background(), 5)
	if err != nil {
		t.Fatalf("ListNeedingAttention returned error: %v", err)
	}

	if got, want := titles(tickets), []string{"Charlie login", "bravo login"}; !slices.Equal(got, want) {
		t.Errorf("titles = %q, want %q", got, want)
	}

	limited, err := repo.ListNeedingAttention(context.Background(), 1)
	if err != nil {
		t.Fatalf("ListNeedingAttention returned error: %v", err)
	}

	if len(limited) != 1 {
		t.Errorf("got %d tickets, want 1", len(limited))
	}
}

func TestTicketRepositoryListCategories(t *testing.T) {
	repo := seedTicketList(t)

	categories, err := repo.ListCategories(context.Background())
	if err != nil {
		t.Fatalf("ListCategories returned error: %v", err)
	}

	if want := []string{"account", "billing", "technical"}; !slices.Equal(categories, want) {
		t.Errorf("categories = %q, want %q", categories, want)
	}
}
