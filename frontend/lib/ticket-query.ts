// The ticket list selection lives in the page URL, so filters, sort order and
// page survive a reload and can be shared.

export const STATUSES = ["open", "in_progress", "resolved"] as const;
export const PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const SORTS = ["priority", "newest", "oldest", "title-asc", "title-desc"] as const;

export type TicketQuery = {
    page: number;
    sort: (typeof SORTS)[number];
    // Empty filters match every ticket.
    status: "" | (typeof STATUSES)[number];
    priority: "" | (typeof PRIORITIES)[number];
    category: string;
    q: string;
};

export const DEFAULT_TICKET_QUERY: TicketQuery = {
    page: 1,
    sort: "priority",
    status: "",
    priority: "",
    category: "",
    q: "",
};

// Limits the API enforces; longer values would turn the page into an error.
const MAX_PAGE = 1_000_000;
export const MAX_SEARCH_LENGTH = 255;
const MAX_CATEGORY_LENGTH = 50;

export type SearchParams = Record<string, string | string[] | undefined>;

function oneOf<T extends string>(
    value: string,
    allowed: readonly T[],
): T | undefined {
    return allowed.find((option) => option === value);
}

// Reads the page URL. Anyone can edit it, so invalid values fall back to the
// defaults instead of reaching the API.
export function parseTicketQuery(searchParams: SearchParams): TicketQuery {
    function read(key: string): string {
        const value = searchParams[key];

        return (Array.isArray(value) ? value[0] : value) ?? "";
    }

    const page = Number(read("page"));

    return {
        page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
        sort: oneOf(read("sort"), SORTS) ?? "priority",
        status: oneOf(read("status"), STATUSES) ?? "",
        priority: oneOf(read("priority"), PRIORITIES) ?? "",
        category: read("category").slice(0, MAX_CATEGORY_LENGTH),
        q: read("q").trim().slice(0, MAX_SEARCH_LENGTH),
    };
}

// Builds the query string for the page URL and the API, leaving out defaults.
export function toQueryString(query: TicketQuery): string {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(query)) {
        const fallback = DEFAULT_TICKET_QUERY[key as keyof TicketQuery];

        if (value !== fallback) {
            params.set(key, String(value));
        }
    }

    const queryString = params.toString();

    return queryString ? `?${queryString}` : "";
}
