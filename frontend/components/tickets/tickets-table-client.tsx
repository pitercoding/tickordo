"use client";

import { useEffect, useOptimistic, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TicketList, TicketStatus } from "@/lib/api/tickets";
import {
    DEFAULT_TICKET_QUERY,
    MAX_SEARCH_LENGTH,
    toQueryString,
    type TicketQuery,
} from "@/lib/ticket-query";

type TicketsTableClientProps = {
    list: TicketList;
    categories: string[];
    query: TicketQuery;
};

// Wait for a pause in typing before searching.
const SEARCH_DELAY_MS = 300;

const statusLabels: Record<TicketStatus, string> = {
    open: "Open",
    in_progress: "In progress",
    resolved: "Resolved",
};

const statusOptions: { value: TicketQuery["status"]; label: string }[] = [
    { value: "", label: "All statuses" },
    { value: "open", label: statusLabels.open },
    { value: "in_progress", label: statusLabels.in_progress },
    { value: "resolved", label: statusLabels.resolved },
];

const priorityOptions: { value: TicketQuery["priority"]; label: string }[] = [
    { value: "", label: "All priorities" },
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "critical", label: "Critical" },
];

// Badge colors for the priorities the AI analyzer can return.
const priorityStyles: Record<string, string> = {
    low: "bg-slate-100 text-slate-700",
    medium: "bg-blue-100 text-blue-700",
    high: "bg-amber-100 text-amber-800",
    critical: "bg-red-100 text-red-700",
};

const sortOptions: { value: TicketQuery["sort"]; label: string }[] = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "title-asc", label: "Title A–Z" },
    { value: "title-desc", label: "Title Z–A" },
];

function StatusBadge({ status }: { status: TicketStatus }) {
    return (
        <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {statusLabels[status]}
        </span>
    );
}

function PriorityBadge({ priority }: { priority: string | null }) {
    if (!priority) {
        return <NotAnalyzed />;
    }

    return (
        <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
                priorityStyles[priority] ?? priorityStyles.low
            }`}
        >
            {priority}
        </span>
    );
}

function NotAnalyzed() {
    return (
        <span className="whitespace-nowrap text-xs text-slate-500">
            Not analyzed
        </span>
    );
}

export default function TicketsTableClient({
    list,
    categories,
    query,
}: TicketsTableClientProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    // Controls show the new selection while the server renders it.
    const [selection, setSelection] = useOptimistic(query);

    const searchInput = useRef<HTMLInputElement>(null);
    const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const requestedSearch = useRef(query.q);

    // Follow searches that did not come from typing, such as the back button,
    // without overwriting what is being typed.
    useEffect(() => {
        if (query.q !== requestedSearch.current && searchInput.current) {
            searchInput.current.value = query.q;
            requestedSearch.current = query.q;
        }
    }, [query.q]);

    useEffect(() => () => clearTimeout(searchTimer.current), []);

    // Any change returns to the first page unless it sets the page itself.
    function select(
        changes: Partial<TicketQuery>,
        history: "push" | "replace" = "replace",
    ) {
        clearTimeout(searchTimer.current);

        const next: TicketQuery = {
            ...selection,
            q: searchInput.current?.value.trim() ?? selection.q,
            page: 1,
            ...changes,
        };

        requestedSearch.current = next.q;

        startTransition(() => {
            setSelection(next);
            router[history](`/${toQueryString(next)}`, { scroll: false });
        });
    }

    function handleSearchChange() {
        clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(() => select({}), SEARCH_DELAY_MS);
    }

    function clearFilters() {
        if (searchInput.current) {
            searchInput.current.value = "";
        }

        select({ ...DEFAULT_TICKET_QUERY, sort: selection.sort });
    }

    // Keep a category from the URL visible even if no ticket has it anymore.
    const categoryOptions =
        selection.category && !categories.includes(selection.category)
            ? [...categories, selection.category]
            : categories;

    const { items, total, total_unfiltered: totalUnfiltered } = list;
    const totalPages = list.total_pages;
    const currentPage = list.page;
    const firstTicketNumber =
        items.length === 0 ? 0 : (currentPage - 1) * list.limit + 1;
    const lastTicketNumber =
        items.length === 0 ? 0 : firstTicketNumber + items.length - 1;

    const hasTickets = totalUnfiltered > 0;

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <div className="flex-1 sm:min-w-64">
                    <label
                        htmlFor="ticket-search"
                        className="sr-only"
                    >
                        Search tickets by title
                    </label>
                    <input
                        id="ticket-search"
                        type="search"
                        ref={searchInput}
                        placeholder="Search tickets by title..."
                        defaultValue={query.q}
                        maxLength={MAX_SEARCH_LENGTH}
                        onChange={handleSearchChange}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none placeholder:text-slate-500 focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                    />
                </div>

                <div>
                    <label
                        htmlFor="ticket-status-filter"
                        className="sr-only"
                    >
                        Filter tickets by status
                    </label>
                    <select
                        id="ticket-status-filter"
                        value={selection.status}
                        onChange={(event) =>
                            select({
                                status: event.target
                                    .value as TicketQuery["status"],
                            })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 sm:min-w-44"
                    >
                        {statusOptions.map((option) => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div>
                    <label
                        htmlFor="ticket-priority-filter"
                        className="sr-only"
                    >
                        Filter tickets by priority
                    </label>
                    <select
                        id="ticket-priority-filter"
                        value={selection.priority}
                        onChange={(event) =>
                            select({
                                priority: event.target
                                    .value as TicketQuery["priority"],
                            })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 sm:min-w-44"
                    >
                        {priorityOptions.map((option) => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div>
                    <label
                        htmlFor="ticket-category-filter"
                        className="sr-only"
                    >
                        Filter tickets by category
                    </label>
                    <select
                        id="ticket-category-filter"
                        value={selection.category}
                        onChange={(event) =>
                            select({ category: event.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 sm:min-w-44"
                    >
                        <option value="">All categories</option>
                        {categoryOptions.map((category) => (
                            <option key={category} value={category}>
                                {category}
                            </option>
                        ))}
                    </select>
                </div>

                <div>
                    <label
                        htmlFor="ticket-sort"
                        className="sr-only"
                    >
                        Sort tickets
                    </label>
                    <select
                        id="ticket-sort"
                        value={selection.sort}
                        onChange={(event) =>
                            select({
                                sort: event.target.value as TicketQuery["sort"],
                            })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 sm:min-w-44"
                    >
                        {sortOptions.map((option) => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div
                aria-busy={isPending}
                className={isPending ? "opacity-60 transition-opacity" : ""}
            >
            {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
                    {/* Distinguish an empty backlog from filters that match nothing. */}
                    {hasTickets ? (
                        <>
                            <p className="text-sm font-medium text-slate-900">
                                No tickets found
                            </p>
                            <p className="mt-1 text-sm text-slate-500">
                                Try changing your search or filters.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="mt-4 text-sm font-medium text-blue-700 transition hover:text-blue-800"
                            >
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <>
                            <p className="text-sm font-medium text-slate-900">
                                No tickets yet
                            </p>
                            <p className="mt-1 text-sm text-slate-500">
                                Create a ticket to start triaging requests.
                            </p>
                        </>
                    )}
                </div>
            ) : (
                // Narrow screens stack the other columns under the title, so
                // the table never needs to scroll sideways.
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <table className="w-full table-fixed">
                        <thead className="border-b border-slate-200 bg-slate-50">
                            <tr>
                                <th scope="col" className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 lg:w-72">
                                    Ticket
                                </th>
                                <th scope="col" className="hidden px-5 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 lg:table-cell">
                                    Description
                                </th>
                                <th scope="col" className="hidden w-36 px-5 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:table-cell">
                                    Status
                                </th>
                                <th scope="col" className="hidden w-40 px-5 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:table-cell">
                                    Category
                                </th>
                                <th scope="col" className="hidden w-36 px-5 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500 md:table-cell">
                                    Priority
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {items.map((ticket) => (
                                <tr
                                    key={ticket.id}
                                    className="transition hover:bg-slate-50"
                                >
                                    <td className="px-5 py-4">
                                        <Link
                                            href={`/tickets/${ticket.id}`}
                                            className="line-clamp-3 text-sm font-medium text-slate-900 transition hover:text-blue-700"
                                        >
                                            {ticket.title}
                                        </Link>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {ticket.id}
                                        </p>
                                        <div className="mt-2 flex flex-wrap items-center gap-2 md:hidden">
                                            <StatusBadge status={ticket.status} />
                                            <PriorityBadge priority={ticket.latest_triage_priority} />
                                            {ticket.latest_triage_category && (
                                                <span className="text-xs text-slate-600">
                                                    {ticket.latest_triage_category}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="hidden px-5 py-4 text-sm text-slate-600 lg:table-cell">
                                        <p className="line-clamp-2">
                                            {ticket.description}
                                        </p>
                                    </td>
                                    <td className="hidden px-5 py-4 md:table-cell">
                                        <StatusBadge status={ticket.status} />
                                    </td>
                                    <td className="hidden px-5 py-4 text-sm text-slate-600 md:table-cell">
                                        {ticket.latest_triage_category ?? <NotAnalyzed />}
                                    </td>
                                    <td className="hidden px-5 py-4 md:table-cell">
                                        <PriorityBadge priority={ticket.latest_triage_priority} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p
                    className="text-xs text-slate-500"
                    aria-live="polite"
                >
                    Showing {firstTicketNumber}–{lastTicketNumber} of{" "}
                    {total} filtered tickets
                    {" "}({totalUnfiltered} total)
                </p>

                {totalPages > 1 && (
                    <nav
                        aria-label="Ticket pagination"
                        className="flex items-center gap-3"
                    >
                        <button
                            type="button"
                            onClick={() =>
                                select({ page: currentPage - 1 }, "push")
                            }
                            disabled={isPending || currentPage === 1}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Previous
                        </button>

                        <span className="text-sm text-slate-600">
                            Page {currentPage} of {totalPages}
                        </span>

                        <button
                            type="button"
                            onClick={() =>
                                select({ page: currentPage + 1 }, "push")
                            }
                            disabled={isPending || currentPage === totalPages}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </div>
    );
}
