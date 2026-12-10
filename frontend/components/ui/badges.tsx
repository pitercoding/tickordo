import type { TicketStatus } from "@/lib/api/tickets";

// Priority and status colors shared by the list, the cards and the ticket
// page. The color always comes with its label.

export const STATUS_LABELS: Record<TicketStatus, string> = {
    open: "Open",
    in_progress: "In progress",
    resolved: "Resolved",
};

const statusStyles: Record<TicketStatus, string> = {
    open: "bg-blue-100 text-blue-800",
    in_progress: "bg-violet-100 text-violet-800",
    resolved: "bg-green-100 text-green-800",
};

type PriorityStyle = {
    badge: string;
    // Colored edge of rows and cards (left) and of the ticket header (top).
    left: string;
    top: string;
};

const priorityStyles: Record<string, PriorityStyle> = {
    critical: { badge: "bg-red-100 text-red-800", left: "border-l-red-700", top: "border-t-red-700" },
    high: { badge: "bg-orange-100 text-orange-800", left: "border-l-orange-500", top: "border-t-orange-500" },
    medium: { badge: "bg-yellow-100 text-yellow-800", left: "border-l-yellow-500", top: "border-t-yellow-500" },
    low: { badge: "bg-slate-100 text-slate-700", left: "border-l-slate-400", top: "border-t-slate-400" },
};

const notAnalyzed: PriorityStyle = {
    badge: "bg-slate-100 text-slate-600",
    left: "border-l-slate-200",
    top: "border-t-slate-300",
};

export function priorityStyle(priority: string | null): PriorityStyle {
    return priorityStyles[priority ?? ""] ?? notAnalyzed;
}

const pill = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";

export function StatusBadge({ status }: { status: TicketStatus }) {
    return (
        <span className={`${pill} ${statusStyles[status]}`}>
            {STATUS_LABELS[status]}
        </span>
    );
}

export function PriorityBadge({ priority }: { priority: string | null }) {
    return (
        <span className={`${pill} ${priorityStyle(priority).badge} ${priority ? "capitalize" : ""}`}>
            {priority ?? "Not analyzed"}
        </span>
    );
}
