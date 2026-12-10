import { describe, expect, it } from "vitest";

import { formatAge } from "./age";

describe("formatAge", () => {
    const created = "2026-01-10T12:00:00Z";
    const after = (ms: number) => new Date(created).getTime() + ms;

    it.each([
        [-5_000, "just now"],
        [59_000, "just now"],
        [60_000, "1m ago"],
        [59 * 60_000, "59m ago"],
        [60 * 60_000, "1h ago"],
        [23 * 3_600_000, "23h ago"],
        [24 * 3_600_000, "1d ago"],
        [10 * 86_400_000, "10d ago"],
    ])("formats %i ms later as %s", (elapsed, expected) => {
        expect(formatAge(created, after(elapsed))).toBe(expected);
    });
});
