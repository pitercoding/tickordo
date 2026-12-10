"use client";

export default function Error({
    retry,
}: {
    retry: () => void;
}) {
    return (
        <main className="flex min-h-screen items-center justify-center px-6">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <h1 className="text-xl font-semibold text-slate-900">
                    Something went wrong
                </h1>

                <p className="mt-2 text-sm text-slate-600">
                    We couldn&apos;t load this page. Please try again.
                </p>

                <button
                    onClick={() => retry()}
                    className="mt-6 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
                >
                    Try again
                </button>
            </div>
        </main>
    );
}
