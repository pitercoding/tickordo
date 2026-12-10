import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";

import {
  TicketsTable,
  TicketsTableSkeleton,
} from "@/components/tickets/tickets-table";

import {
  DashboardStatsCards,
  DashboardStatsSkeleton,
} from "@/components/dashboard/dashboard-stats";

import {
  NeedsAttention,
  NeedsAttentionSkeleton,
} from "@/components/dashboard/needs-attention";

import { Greeting } from "@/components/dashboard/greeting";
import type { SearchParams } from "@/lib/ticket-query";

// Filtered and paginated URLs are views of the same page.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

type HomeProps = {
  searchParams: Promise<SearchParams>;
};

export default function Home({ searchParams }: HomeProps) {
  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Tickordo
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              AI-powered ticket triage
            </p>
          </div>

          <Link
            href="/tickets/new"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
          >
            <span aria-hidden="true">+</span>
            New ticket
          </Link>
        </header>

        <section className="py-6">
          <Greeting />
          <p className="mt-1 text-slate-600">
            Monitor and prioritize your support tickets.
          </p>
        </section>

        <Suspense fallback={<DashboardStatsSkeleton />}>
          <DashboardStatsCards />
        </Suspense>

        <Suspense fallback={<NeedsAttentionSkeleton />}>
          <NeedsAttention />
        </Suspense>

        <section
          id="recent-tickets"
          tabIndex={-1}
          aria-labelledby="recent-tickets-heading"
          className="mt-8 scroll-mt-6 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-4"
        >
          <div className="mb-4">
            <h2
              id="recent-tickets-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Recent tickets
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Latest support requests and their current triage status.
            </p>
          </div>

          <Suspense fallback={<TicketsTableSkeleton />}>
            <TicketsTable searchParams={searchParams} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
