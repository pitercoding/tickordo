// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import { TicketForm } from "./ticket-form";

const { router, createTicket } = vi.hoisted(() => ({
    router: { push: vi.fn(), refresh: vi.fn() },
    createTicket: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api/tickets", () => ({ createTicket }));

beforeEach(() => {
    vi.resetAllMocks();
});

afterEach(cleanup);

async function fillAndSubmit(title: string, description: string) {
    const user = userEvent.setup();
    render(<TicketForm />);

    await user.type(screen.getByLabelText("Title"), title);
    await user.type(screen.getByLabelText("Description"), description);
    await user.click(screen.getByRole("button", { name: "Create ticket" }));
}

describe("TicketForm", () => {
    it("rejects blank fields and links the error to them", async () => {
        await fillAndSubmit("   ", "   ");

        const error = screen.getByRole("alert");
        expect(error.textContent).toBe("Title and description are required.");

        for (const label of ["Title", "Description"]) {
            const field = screen.getByLabelText(label);
            expect(field.getAttribute("aria-invalid")).toBe("true");
            expect(field.getAttribute("aria-describedby")).toBe(error.id);
        }

        expect(createTicket).not.toHaveBeenCalled();
    });

    it("sends trimmed values and returns to the dashboard", async () => {
        createTicket.mockResolvedValue({});

        await fillAndSubmit("  Login fails  ", "  Cannot sign in.  ");

        expect(createTicket).toHaveBeenCalledWith({
            title: "Login fails",
            description: "Cannot sign in.",
        });
        expect(router.push).toHaveBeenCalledWith("/");
        expect(router.refresh).toHaveBeenCalled();

        // Stays disabled while navigating, so the ticket is not sent twice.
        const button = screen.getByRole<HTMLButtonElement>("button", {
            name: "Creating...",
        });
        expect(button.disabled).toBe(true);
    });

    it.each([
        [
            "shows the API message for a rejected request",
            new ApiError("title is too long", 400),
            "title is too long",
        ],
        [
            "hides the details of a server failure",
            new ApiError("database is down", 500),
            "We couldn't create the ticket. Please check your connection and try again.",
        ],
    ])("%s and allows a retry", async (_, failure, message) => {
        createTicket.mockRejectedValue(failure);

        await fillAndSubmit("Login fails", "Cannot sign in.");

        expect(screen.getByRole("alert").textContent).toBe(message);
        expect(router.push).not.toHaveBeenCalled();

        const button = screen.getByRole<HTMLButtonElement>("button", {
            name: "Create ticket",
        });
        expect(button.disabled).toBe(false);
    });
});
