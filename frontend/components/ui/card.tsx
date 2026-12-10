import type { ReactNode } from "react";

// A white panel of the ticket page.
export function Card({
    className = "",
    children,
}: {
    className?: string;
    children: ReactNode;
}) {
    return (
        <section
            className={`rounded-xl border border-slate-200 bg-white p-5 ${className}`}
        >
            {children}
        </section>
    );
}

export function CardTitle({ children }: { children: ReactNode }) {
    return (
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {children}
        </h2>
    );
}
