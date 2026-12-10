const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Short age of an instant, such as "5m ago" or "3d ago". Instants slightly in
// the future, from a clock that runs behind, count as "just now".
export function formatAge(value: string, now: number): string {
    const elapsed = now - new Date(value).getTime();

    if (elapsed < MINUTE_MS) {
        return "just now";
    }

    if (elapsed < HOUR_MS) {
        return `${Math.floor(elapsed / MINUTE_MS)}m ago`;
    }

    if (elapsed < DAY_MS) {
        return `${Math.floor(elapsed / HOUR_MS)}h ago`;
    }

    return `${Math.floor(elapsed / DAY_MS)}d ago`;
}
