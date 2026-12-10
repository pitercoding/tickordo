// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Ticket, TicketList } from "@/lib/api/tickets";
import { DEFAULT_TICKET_QUERY, type TicketQuery } from "@/lib/ticket-query";
import TicketsTableClient from "./tickets-table-client";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
    vi.resetAllMocks();
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

const ticket: Ticket = {
    id: "11111111-1111-1111-1111-111111111111",
    title: "Login fails",
    description: "Cannot sign in.",
    status: "in_progress",
    latest_triage_category: null,
    latest_triage_priority: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
};

function renderTable(
    list: Partial<TicketList> = {},
    query: Partial<TicketQuery> = {},
) {
    render(
        <TicketsTableClient
            list={{
                items: [ticket],
                page: 1,
                limit: 10,
                total: 1,
                total_pages: 1,
                total_unfiltered: 1,
                ...list,
            }}
            categories={["Bug"]}
            query={{ ...DEFAULT_TICKET_QUERY, ...query }}
        />,
    );
}

// Navigation keeps the scroll position.
const keepScroll = { scroll: false };

describe("TicketsTableClient", () => {
    it("lists each ticket with a link to its details", () => {
        renderTable();

        const link = screen.getByRole("link", { name: "Login fails" });
        expect(link.getAttribute("href")).toBe(`/tickets/${ticket.id}`);

        // Status and priority appear twice: CSS shows one per screen size.
        const row = link.closest("tr")!;
        expect(within(row).getAllByText("In progress")).toHaveLength(2);
        expect(within(row).getAllByText("Not analyzed")).toHaveLength(2);
    });

    it("opens a ticket from anywhere on its row", () => {
        renderTable();
        const link = screen.getByRole("link", { name: "Login fails" });

        // The link navigates on its own, so the row must not navigate too.
        // jsdom cannot follow it, hence the preventDefault.
        link.addEventListener("click", (event) => event.preventDefault());
        fireEvent.click(link);
        expect(router.push).not.toHaveBeenCalled();

        fireEvent.click(within(link.closest("tr")!).getAllByText("In progress")[0]);
        expect(router.push).toHaveBeenCalledExactlyOnceWith(`/tickets/${ticket.id}`);
    });

    it("tells an empty backlog apart from filters with no match", () => {
        renderTable({ items: [], total: 0, total_unfiltered: 0 });
        expect(screen.getByText("No tickets yet")).toBeDefined();
        cleanup();

        renderTable(
            { items: [], total: 0 },
            { status: "resolved", sort: "oldest" },
        );
        expect(screen.getByText("No tickets found")).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

        // Clearing the filters keeps the sort order.
        expect(router.replace).toHaveBeenCalledWith("/?sort=oldest", keepScroll);
    });

    it("returns to the first page when a filter changes", () => {
        renderTable({ page: 3, total_pages: 3 }, { page: 3 });

        const filters = screen.getByRole("group", {
            name: "Filter tickets by status",
        });
        fireEvent.click(within(filters).getByRole("button", { name: "Open" }));

        expect(router.replace).toHaveBeenCalledWith("/?status=open", keepScroll);
    });

    it("searches once typing pauses", () => {
        vi.useFakeTimers();
        renderTable();
        const search = screen.getByLabelText("Search tickets by title");

        fireEvent.change(search, { target: { value: "log" } });
        act(() => vi.advanceTimersByTime(200));
        fireEvent.change(search, { target: { value: "login" } });
        act(() => vi.advanceTimersByTime(200));

        expect(router.replace).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(100));

        expect(router.replace).toHaveBeenCalledTimes(1);
        expect(router.replace).toHaveBeenCalledWith("/?q=login", keepScroll);
    });

    it("adds a history entry when the page changes", () => {
        renderTable({ total: 25, total_pages: 3, total_unfiltered: 25 });

        const previous = screen.getByRole<HTMLButtonElement>("button", { name: "Previous" });
        expect(previous.disabled).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "Next" }));

        expect(router.push).toHaveBeenCalledWith("/?page=2", keepScroll);
    });

    it("keeps a category from the URL that no ticket has anymore", () => {
        renderTable({ items: [], total: 0 }, { category: "Billing" });

        const select = screen.getByLabelText<HTMLSelectElement>(
            "Filter tickets by category",
        );
        expect(select.value).toBe("Billing");
    });
});
