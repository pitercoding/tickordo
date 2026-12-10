import { toQueryString, type TicketQuery } from "../ticket-query";
import { apiClient } from "./client";

export type TicketStatus = "open" | "in_progress" | "resolved";

export type Ticket = {
    id: string;
    title: string;
    description: string;
    status: TicketStatus;
    latest_triage_category: string | null;
    latest_triage_priority: string | null;
    created_at: string;
    updated_at: string;
};

export type CreateTicketRequest = {
    title: string;
    description: string;
};

export type TicketList = {
    items: Ticket[];
    page: number;
    limit: number;
    // Tickets matching the filters, across all pages.
    total: number;
    total_pages: number;
    total_unfiltered: number;
};

export async function getTickets(query: TicketQuery): Promise<TicketList> {
    return apiClient<TicketList>(`/tickets${toQueryString(query)}`);
}

export async function getTicketCategories(): Promise<string[]> {
    return apiClient<string[]>("/tickets/categories");
}

export async function getTicketsNeedingAttention(): Promise<Ticket[]> {
    return apiClient<Ticket[]>("/dashboard/needs-attention");
}

export async function createTicket(
    data: CreateTicketRequest,
): Promise<Ticket> {
    return apiClient<Ticket>("/tickets", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function getTicket(id: string): Promise<Ticket> {
    return apiClient<Ticket>(`/tickets/${encodeURIComponent(id)}`);
}

export async function updateTicketStatus(
    id: string,
    status: TicketStatus,
): Promise<void> {
    return apiClient<void>(`/tickets/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
    });
}
