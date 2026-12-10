package models

// TicketSort is a supported ordering of the ticket list.
type TicketSort string

const (
	// SortPriority lists unresolved tickets first, from critical to not
	// analyzed, newest first within each group.
	SortPriority  TicketSort = "priority"
	SortNewest    TicketSort = "newest"
	SortOldest    TicketSort = "oldest"
	SortTitleAsc  TicketSort = "title-asc"
	SortTitleDesc TicketSort = "title-desc"
)

// TicketListParams selects one page of tickets. Empty filters match every
// ticket. Page and Limit must be positive and Sort must be one of the
// TicketSort values.
type TicketListParams struct {
	Page  int
	Limit int
	Sort  TicketSort

	Status   string
	Priority string
	Category string

	// Query matches part of the title, ignoring case.
	Query string
}

// TicketList is one page of tickets.
type TicketList struct {
	Items      []Ticket `json:"items"`
	Page       int      `json:"page"`
	Limit      int      `json:"limit"`
	Total      int      `json:"total"`
	TotalPages int      `json:"total_pages"`

	// TotalUnfiltered counts every ticket, so clients can tell an empty
	// backlog from filters that match nothing.
	TotalUnfiltered int `json:"total_unfiltered"`
}
