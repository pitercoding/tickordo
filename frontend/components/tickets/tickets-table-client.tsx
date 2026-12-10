"use client";

import {
    useEffect,
    useOptimistic,
    useRef,
    useTransition,
    type MouseEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TicketList } from "@/lib/api/tickets";
import {
    PriorityBadge,
    priorityStyle,
    STATUS_LABELS,
    StatusBadge,
} from "@/components/ui/badges";
import { TicketAge } from "@/components/ui/ticket-age";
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

const statusOptions: { value: TicketQuery["status"]; label: string }[] = [
    { value: "", label: "All" },
    { value: "open", label: STATUS_LABELS.open },
    { value: "in_progress", label: STATUS_LABELS.in_progress },
    { value: "resolved", label: STATUS_LABELS.resolved },
];

const priorityOptions: { value: TicketQuery["priority"]; label: string }[] = [
    { value: "", label: "All priorities" },
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "critical", label: "Critical" },
];

const sortOptions: { value: TicketQuery["sort"]; label: string }[] = [
    { value: "priority", label: "Highest priority" },
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "title-asc", label: "Title A–Z" },
    { value: "title-desc", label: "Title Z–A" },
];

const selectClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200 sm:min-w-40";

const headerClass =
    "px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-600";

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

    // The title is the real link; clicking elsewhere on its row is a shortcut.
    function openTicket(event: MouseEvent, id: string) {
        const onLink = (event.target as Element).closest("a");
        const modified = event.ctrlKey || event.metaKey || event.shiftKey;

        if (onLink || modified || window.getSelection()?.toString()) {
            return;
        }

        router.push(`/tickets/${id}`);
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
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none placeholder:text-slate-600 focus:border-blue-700 focus:ring-2 focus:ring-blue-200"
                    />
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
                        className={selectClass}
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
                        className={selectClass}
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
                        className={selectClass}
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
                role="group"
                aria-label="Filter tickets by status"
                className="flex flex-wrap gap-2"
            >
                {statusOptions.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={selection.status === option.value}
                        onClick={() => select({ status: option.value })}
                        className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                            selection.status === option.value
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                    >
                        {option.label}
                    </button>
                ))}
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
                            <p className="mt-1 text-sm text-slate-600">
                                Try changing your search or filters.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="mt-4 text-sm font-semibold text-blue-700 transition hover:text-blue-800"
                            >
                                Clear filters
                            </button>
                        </>
                    ) : (
                        <>
                            <p className="text-sm font-medium text-slate-900">
                                No tickets yet
                            </p>
                            <p className="mt-1 text-sm text-slate-600">
                                Create a ticket to start triaging requests.
                            </p>
                        </>
                    )}
                </div>
            ) : (
                // Narrow screens stack the other columns under the title, so
                // the table never needs to scroll sideways.
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                    <table className="w-full table-fixed">
                        <thead className="border-b border-slate-200 bg-slate-50">
                            <tr>
                                <th scope="col" className={headerClass}>
                                    Ticket
                                </th>
                                <th scope="col" className={`hidden w-32 md:table-cell ${headerClass}`}>
                                    Priority
                                </th>
                                <th scope="col" className={`hidden w-36 md:table-cell ${headerClass}`}>
                                    Status
                                </th>
                                <th scope="col" className={`hidden w-36 md:table-cell lg:w-56 ${headerClass}`}>
                                    Category
                                </th>
                                <th scope="col" className={`hidden w-28 md:table-cell ${headerClass}`}>
                                    Created
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                            {items.map((ticket) => (
                                <tr
                                    key={ticket.id}
                                    onClick={(event) => openTicket(event, ticket.id)}
                                    className={`cursor-pointer transition ${
                                        ticket.latest_triage_priority === "critical"
                                            ? "bg-red-50/60 hover:bg-red-50"
                                            : "hover:bg-slate-50"
                                    }`}
                                >
                                    <td className={`border-l-4 px-4 py-3 ${priorityStyle(ticket.latest_triage_priority).left}`}>
                                        <Link
                                            href={`/tickets/${ticket.id}`}
                                            className="line-clamp-3 text-sm font-semibold text-slate-900 transition hover:text-blue-700"
                                        >
                                            {ticket.title}
                                        </Link>
                                        <p className="mt-0.5 text-xs text-slate-600">
                                            #{ticket.id.slice(0, 8)}
                                        </p>
                                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 md:hidden">
                                            <PriorityBadge priority={ticket.latest_triage_priority} />
                                            <StatusBadge status={ticket.status} />
                                            {ticket.latest_triage_category && (
                                                <span>{ticket.latest_triage_category}</span>
                                            )}
                                            <TicketAge createdAt={ticket.created_at} />
                                        </div>
                                    </td>
                                    <td className="hidden px-4 py-3 md:table-cell">
                                        <PriorityBadge priority={ticket.latest_triage_priority} />
                                    </td>
                                    <td className="hidden px-4 py-3 md:table-cell">
                                        <StatusBadge status={ticket.status} />
                                    </td>
                                    <td className="hidden px-4 py-3 text-sm text-slate-700 md:table-cell">
                                        {ticket.latest_triage_category ?? "—"}
                                    </td>
                                    <td className="hidden px-4 py-3 text-sm tabular-nums text-slate-600 md:table-cell">
                                        <TicketAge createdAt={ticket.created_at} />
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
                    className="text-xs text-slate-600"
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
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </div>
    );
}
