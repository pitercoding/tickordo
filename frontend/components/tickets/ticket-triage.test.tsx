// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import TicketTriagePanel from "./ticket-triage";

const { router, analyzeTicket, getTicketTriages } = vi.hoisted(() => ({
    router: { refresh: vi.fn() },
    analyzeTicket: vi.fn(),
    getTicketTriages: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api/triages", () => ({ analyzeTicket, getTicketTriages }));

beforeEach(() => {
    vi.resetAllMocks();
});

afterEach(cleanup);

function renderPanel() {
    render(
        <TicketTriagePanel
            ticketId="ticket-1"
            description={<p>Description</p>}
            status={<p>Status</p>}
            dates={<p>Dates</p>}
        />,
    );
}

describe("TicketTriagePanel", () => {
    it("shows the new analysis and refreshes the page header", async () => {
        getTicketTriages.mockResolvedValue([]);
        analyzeTicket.mockResolvedValue({
            id: "triage-1",
            category: "Billing",
            priority: "critical",
            sentiment: "negative",
            suggested_team: "Payments",
            summary: "Checkout fails.",
            suggested_action: "Check the logs.",
            confidence: 0.92,
            model: "test-model",
            created_at: "2026-01-01T00:00:00Z",
        });
        renderPanel();

        fireEvent.click(
            await screen.findByRole("button", { name: "Analyze with AI" }),
        );

        expect(await screen.findByText("Check the logs.")).toBeDefined();
        expect(screen.getByText("Payments")).toBeDefined();
        expect(screen.getByText("92%")).toBeDefined();
        expect(screen.getByRole("button", { name: "Analyze again" })).toBeDefined();
        expect(router.refresh).toHaveBeenCalled();
    });

    it("does not call a ticket unanalyzed when loading fails", async () => {
        getTicketTriages.mockRejectedValue(new ApiError("database is down", 500));
        renderPanel();

        const alert = await screen.findByRole("alert");

        expect(alert.textContent).toBe(
            "Failed to load the AI analysis. Please try again.",
        );
        expect(screen.queryByText("This ticket has not been analyzed yet")).toBeNull();
    });
});
