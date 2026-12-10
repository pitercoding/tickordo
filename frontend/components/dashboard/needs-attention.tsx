import Link from "next/link";

import { getTicketsNeedingAttention } from "@/lib/api/tickets";
import {
    PriorityBadge,
    priorityStyle,
    StatusBadge,
} from "@/components/ui/badges";
import { TicketAge } from "@/components/ui/ticket-age";

import { ScrollToSectionLink } from "./scroll-to-section-link";

export async function NeedsAttention() {
    // The API already filters, orders and limits these tickets.
    let urgentTickets;

    try {
        urgentTickets = await getTicketsNeedingAttention();
    } catch {
        // Show an inline alert so this section doesn't take down the whole page.
        return (
            <section
                className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                role="alert"
            >
                Unable to load tickets that need attention. Please try again later.
            </section>
        );
    }

    if (urgentTickets.length === 0) {
        return (
            <section className="mt-6 flex items-center gap-3 rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-green-800">
                <span aria-hidden="true" className="font-semibold">✓</span>
                <div>
                    <h2 className="font-semibold">No urgent tickets</h2>
                    <p className="text-sm">
                        Nothing critical or high priority is waiting.
                    </p>
                </div>
            </section>
        );
    }

    return (
        <section className="mt-8">
            <div className="mb-3 flex items-center justify-between gap-4">
                <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                        Needs attention
                    </h2>
                    <p className="text-sm text-slate-600">
                        Unresolved critical and high priority tickets, most urgent first.
                    </p>
                </div>

                <ScrollToSectionLink
                    targetId="recent-tickets"
                    className="shrink-0 text-sm font-semibold text-blue-700 transition hover:text-blue-800"
                >
                    View all
                </ScrollToSectionLink>
            </div>

            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {urgentTickets.map((ticket) => (
                    <li key={ticket.id}>
                        <Link
                            href={`/tickets/${ticket.id}`}
                            className={`flex h-full flex-col gap-2 rounded-xl border border-l-4 border-slate-200 p-4 transition hover:shadow-md ${priorityStyle(ticket.latest_triage_priority).left} ${
                                ticket.latest_triage_priority === "critical"
                                    ? "bg-red-50"
                                    : "bg-white"
                            }`}
                        >
                            <span className="flex flex-wrap gap-2">
                                <PriorityBadge priority={ticket.latest_triage_priority} />
                                <StatusBadge status={ticket.status} />
                            </span>
                            <span className="line-clamp-2 font-semibold text-slate-900">
                                {ticket.title}
                            </span>
                            <span className="mt-auto text-xs text-slate-600">
                                {ticket.latest_triage_category ?? "Uncategorized"}
                                {" · created "}
                                <TicketAge createdAt={ticket.created_at} />
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function NeedsAttentionSkeleton() {
    return (
        <section
            className="mt-8 animate-pulse"
            aria-label="Loading tickets that need attention"
        >
            <div className="mb-3 h-6 w-40 rounded bg-slate-200" />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                    <div
                        key={index}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                        <div className="h-5 w-28 rounded-full bg-slate-100" />
                        <div className="mt-3 h-4 w-48 max-w-full rounded bg-slate-200" />
                        <div className="mt-3 h-3 w-32 rounded bg-slate-100" />
                    </div>
                ))}
            </div>
        </section>
    );
}
