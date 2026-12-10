"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PriorityBadge } from "@/components/ui/badges";
import { Card, CardTitle } from "@/components/ui/card";
import { LocalDateTime } from "@/components/ui/local-date-time";
import { ApiError } from "@/lib/api/client";
import {
    analyzeTicket,
    getTicketTriages,
    type TicketTriage as TicketTriageResult,
} from "@/lib/api/triages";

type TicketTriageProps = {
    ticketId: string;
    // Server-rendered cards placed around the analysis.
    description: ReactNode;
    status: ReactNode;
    dates: ReactNode;
};

function getTriageErrorMessage(
    error: unknown,
    fallback: string,
): string {
    if (error instanceof ApiError && error.status < 500) {
        return error.message;
    }

    return fallback;
}

export default function TicketTriagePanel({
    ticketId,
    description,
    status,
    dates,
}: TicketTriageProps) {
    const router = useRouter();
    const [triages, setTriages] = useState<TicketTriageResult[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // The API returns triages newest first: the first one is the latest analysis.
    const triage = triages[0] ?? null;
    const previousTriages = triages.slice(1);

    useEffect(() => {
        let cancelled = false;

        async function loadTriages() {
            try {
                const results = await getTicketTriages(ticketId);

                if (!cancelled) {
                    setTriages(results);
                }
            } catch (err) {
                if (cancelled) {
                    return;
                }

                if (err instanceof ApiError && err.status === 404) {
                    setTriages([]);
                } else {
                    setError(
                        getTriageErrorMessage(
                            err,
                            "Failed to load the AI analysis. Please try again.",
                        ),
                    );
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        }

        void loadTriages();

        return () => {
            cancelled = true;
        };
    }, [ticketId]);

    async function handleAnalyze() {
        setIsAnalyzing(true);
        setError(null);

        try {
            const result = await analyzeTicket(ticketId);

            setTriages((currentTriages) => [
                result,
                ...currentTriages.filter((item) => item.id !== result.id),
            ]);

            // The page header shows the priority of the latest analysis.
            router.refresh();
        } catch (err) {
            setError(
                getTriageErrorMessage(
                    err,
                    "Failed to analyze the ticket. Please try again.",
                ),
            );
        } finally {
            setIsAnalyzing(false);
        }
    }

    const analyzeButton = (
        <button
            type="button"
            onClick={handleAnalyze}
            disabled={isLoading || isAnalyzing}
            className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
            {isAnalyzing
                ? "Analyzing..."
                : triage
                    ? "Analyze again"
                    : "Analyze with AI"}
        </button>
    );

    const errorAlert = error && (
        <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
            {error}
        </div>
    );

    return (
        // The analysis comes first, so on narrow screens the description is
        // read before the status and properties.
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 space-y-4">
                {description}

                <Card className={triage ? "border-blue-200 bg-blue-50/50" : ""}>
                    <CardTitle>AI triage</CardTitle>

                    {isLoading ? (
                        <p className="mt-3 text-sm text-slate-600">
                            Loading previous analysis...
                        </p>
                    ) : triage ? (
                        <>
                            <p className="mt-2 text-sm leading-7 text-slate-700">
                                {triage.summary}
                            </p>

                            <div className="mt-3 rounded-lg border-l-4 border-blue-700 bg-white px-4 py-3">
                                <h3 className="text-sm font-semibold text-slate-900">
                                    Suggested action
                                </h3>
                                <p className="mt-1 text-sm leading-6 text-slate-700">
                                    {triage.suggested_action}
                                </p>
                            </div>

                            <p className="mt-3 text-xs text-slate-600">
                                Analyzed on{" "}
                                <LocalDateTime value={triage.created_at} />
                                {" · "}
                                {triage.model}
                            </p>
                        </>
                    ) : (
                        <div className="mt-3 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/50 p-6 text-center">
                            {errorAlert}
                            {/* A failed load does not mean there is no analysis. */}
                            {!error && (
                                <div>
                                    <p className="font-semibold text-slate-900">
                                        This ticket has not been analyzed yet
                                    </p>
                                    <p className="mt-1 text-sm text-slate-600">
                                        Get a suggested category, priority and next action.
                                    </p>
                                </div>
                            )}
                            {analyzeButton}
                        </div>
                    )}
                </Card>

                {previousTriages.length > 0 && (
                    <Card>
                        <CardTitle>Previous analyses</CardTitle>

                        <div className="mt-3 space-y-3">
                            {previousTriages.map((item) => (
                                <details
                                    key={item.id}
                                    className="rounded-lg border border-slate-200 p-3"
                                >
                                    <summary className="cursor-pointer list-inside text-sm font-medium text-slate-800">
                                        <PriorityBadge priority={item.priority} />{" "}
                                        {item.category}
                                        <span className="mt-1 block text-xs font-normal text-slate-600">
                                            <LocalDateTime value={item.created_at} />
                                        </span>
                                    </summary>

                                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
                                        <div>
                                            <h3 className="font-semibold text-slate-900">
                                                Summary
                                            </h3>
                                            <p className="mt-1 leading-6 text-slate-700">
                                                {item.summary}
                                            </p>
                                        </div>

                                        <div>
                                            <h3 className="font-semibold text-slate-900">
                                                Suggested action
                                            </h3>
                                            <p className="mt-1 leading-6 text-slate-700">
                                                {item.suggested_action}
                                            </p>
                                        </div>

                                        <p className="text-xs text-slate-600">
                                            Team: {item.suggested_team} · Sentiment:{" "}
                                            {item.sentiment} · Confidence:{" "}
                                            {Math.round(item.confidence * 100)}% · {item.model}
                                        </p>
                                    </div>
                                </details>
                            ))}
                        </div>
                    </Card>
                )}
            </div>

            <div className="space-y-4">
                {status}

                {triage && (
                    <Card>
                        <CardTitle>Triage</CardTitle>

                        <dl className="mt-2 space-y-2 text-sm">
                            <div className="flex items-center justify-between gap-3">
                                <dt className="shrink-0 text-slate-600">Priority</dt>
                                <dd>
                                    <PriorityBadge priority={triage.priority} />
                                </dd>
                            </div>
                            <Property label="Category">{triage.category}</Property>
                            <Property label="Sentiment">
                                <span className="capitalize">{triage.sentiment}</span>
                            </Property>
                            <Property label="Team">{triage.suggested_team}</Property>
                            <Property label="Confidence">
                                {Math.round(triage.confidence * 100)}%
                            </Property>
                        </dl>

                        {/* Decorative: the percentage is listed above. */}
                        <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                            <div
                                className="h-full bg-blue-700"
                                style={{ width: `${Math.round(triage.confidence * 100)}%` }}
                            />
                        </div>

                        <div className="mt-4 flex flex-col gap-3">
                            {errorAlert}
                            {analyzeButton}
                        </div>
                    </Card>
                )}

                {dates}
            </div>
        </div>
    );
}

function Property({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <div className="flex justify-between gap-3">
            <dt className="shrink-0 text-slate-600">{label}</dt>
            <dd className="min-w-0 text-right font-medium text-slate-800">
                {children}
            </dd>
        </div>
    );
}
