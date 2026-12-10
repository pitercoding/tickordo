"use client";

import { useSyncExternalStore } from "react";

import { formatAge } from "@/lib/age";

// The age is computed when the component renders and does not tick.
function subscribe() {
    return () => {};
}

// The age depends on the current time, so the server renders nothing and the
// browser fills it in after hydration.
function getServerSnapshot() {
    return null;
}

export function TicketAge({ createdAt }: { createdAt: string }) {
    const age = useSyncExternalStore(
        subscribe,
        () => formatAge(createdAt, Date.now()),
        getServerSnapshot,
    );

    return <time dateTime={createdAt}>{age ?? " "}</time>;
}
