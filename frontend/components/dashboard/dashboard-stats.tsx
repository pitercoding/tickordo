import { getDashboardStats } from "@/lib/api/dashboard";

const gridClass = "grid grid-cols-2 gap-3 lg:grid-cols-4";
const tileClass = "rounded-xl border border-slate-200 border-t-4 bg-white px-4 py-3 shadow-sm";

export async function DashboardStatsCards() {
    let stats;

    try {
        stats = await getDashboardStats();
    } catch {
        // Show an inline alert so a stats failure doesn't take down the whole page.
        return (
            <section
                className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                role="alert"
            >
                Unable to load dashboard statistics. Please try again later.
            </section>
        );
    }

    const cards = [
        { label: "Open tickets", value: stats.open_tickets, accent: "border-t-blue-700" },
        { label: "In progress", value: stats.in_progress_tickets, accent: "border-t-violet-700" },
        { label: "High priority", value: stats.high_priority, accent: "border-t-red-700" },
        { label: "AI analyzed", value: stats.ai_analyzed, accent: "border-t-slate-500" },
    ];

    return (
        <section className={gridClass}>
            {cards.map((card) => (
                <div key={card.label} className={`${tileClass} ${card.accent}`}>
                    <p className="text-sm font-medium text-slate-600">
                        {card.label}
                    </p>

                    <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">
                        {card.value}
                    </p>
                </div>
            ))}
        </section>
    );
}

export function DashboardStatsSkeleton() {
    return (
        <section className={gridClass} aria-label="Loading dashboard statistics">
            {["open", "progress", "priority", "analyzed"].map((item) => (
                <div key={item} className={`${tileClass} animate-pulse`}>
                    <div className="h-4 w-24 rounded bg-slate-200" />
                    <div className="mt-2 h-9 w-12 rounded bg-slate-200" />
                </div>
            ))}
        </section>
    );
}
