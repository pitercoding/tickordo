import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTicket } from "@/lib/api/tickets";
import { ApiError } from "@/lib/api/client";
import TicketTriagePanel from "@/components/tickets/ticket-triage";
import TicketStatusSelector from "@/components/tickets/ticket-status-selector";
import { LocalDateTime } from "@/components/ui/local-date-time";
import {
    PriorityBadge,
    priorityStyle,
    StatusBadge,
} from "@/components/ui/badges";
import { Card, CardTitle } from "@/components/ui/card";
import { TicketAge } from "@/components/ui/ticket-age";

export const metadata: Metadata = {
    title: "Ticket details",
    // Anyone can create tickets in this public demo, so keep them out of search.
    robots: { index: false, follow: true },
};

type TicketDetailsPageProps = {
    params: Promise<{ id: string }>;
};

export default function TicketDetailsPage({
    params,
}: TicketDetailsPageProps) {
    return (
        <Suspense fallback={<TicketDetailsSkeleton />}>
            <TicketDetails params={params} />
        </Suspense>
    );
}

async function TicketDetails({
    params,
}: TicketDetailsPageProps) {
    const { id } = await params;

    let ticket;

    try {
        ticket = await getTicket(id);
    } catch (error) {
        if (
            error instanceof ApiError &&
            (error.status === 400 || error.status === 404)
        ) {
            notFound();
        }

        throw error;
    }

    return (
        <main className="min-h-screen px-4 py-8 sm:px-8">
            <div className="mx-auto max-w-5xl">
                <Link
                    href="/"
                    className="text-sm font-medium text-slate-600 transition hover:text-slate-900"
                >
                    ← Back to dashboard
                </Link>

                <header
                    className={`mt-4 rounded-xl border border-t-4 border-slate-200 bg-white px-5 py-4 shadow-sm ${priorityStyle(ticket.latest_triage_priority).top}`}
                >
                    <div className="flex flex-wrap gap-2">
                        <PriorityBadge priority={ticket.latest_triage_priority} />
                        <StatusBadge status={ticket.status} />
                    </div>

                    <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                        {ticket.title}
                    </h1>

                    <p className="mt-1 text-sm text-slate-600">
                        Ticket {ticket.id} · created{" "}
                        <TicketAge createdAt={ticket.created_at} />
                    </p>
                </header>

                <TicketTriagePanel
                    ticketId={ticket.id}
                    description={
                        <Card>
                            <CardTitle>Description</CardTitle>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                                {ticket.description}
                            </p>
                        </Card>
                    }
                    status={
                        <Card>
                            <TicketStatusSelector
                                ticketId={ticket.id}
                                initialStatus={ticket.status}
                            />
                        </Card>
                    }
                    dates={
                        <Card>
                            <CardTitle>Dates</CardTitle>
                            <dl className="mt-2 space-y-2 text-sm">
                                <div className="flex flex-wrap justify-between gap-2">
                                    <dt className="shrink-0 text-slate-600">Created</dt>
                                    <dd className="font-medium text-slate-800">
                                        <LocalDateTime value={ticket.created_at} />
                                    </dd>
                                </div>
                                <div className="flex flex-wrap justify-between gap-2">
                                    <dt className="shrink-0 text-slate-600">Last updated</dt>
                                    <dd className="font-medium text-slate-800">
                                        <LocalDateTime value={ticket.updated_at} />
                                    </dd>
                                </div>
                            </dl>
                        </Card>
                    }
                />
            </div>
        </main>
    );
}

function TicketDetailsSkeleton() {
    return (
        <main className="min-h-screen px-4 py-8 sm:px-8">
            <div className="mx-auto max-w-5xl animate-pulse">
                <div className="h-4 w-36 rounded bg-slate-200" />

                <div className="mt-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
                    <div className="h-5 w-40 rounded-full bg-slate-100" />
                    <div className="mt-3 h-7 w-3/4 rounded bg-slate-200" />
                    <div className="mt-3 h-4 w-64 max-w-full rounded bg-slate-100" />
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                    <div className="h-40 rounded-xl border border-slate-200 bg-white lg:order-2" />
                    <div className="h-64 rounded-xl border border-slate-200 bg-white" />
                </div>
            </div>
        </main>
    );
}
