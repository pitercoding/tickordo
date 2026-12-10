import { describe, expect, it } from "vitest";

import {
    DEFAULT_TICKET_QUERY,
    parseTicketQuery,
    toQueryString,
} from "./ticket-query";

describe("parseTicketQuery", () => {
    it("uses the defaults for an empty URL", () => {
        expect(parseTicketQuery({})).toEqual(DEFAULT_TICKET_QUERY);
    });

    it("reads every parameter", () => {
        expect(
            parseTicketQuery({
                page: "3",
                sort: "title-asc",
                status: "in_progress",
                priority: "high",
                category: "Billing issue",
                q: " login ",
            }),
        ).toEqual({
            page: 3,
            sort: "title-asc",
            status: "in_progress",
            priority: "high",
            category: "Billing issue",
            q: "login",
        });
    });

    it.each(["0", "-1", "1.5", "abc", "1000001"])(
        "falls back to the first page for %s",
        (page) => {
            expect(parseTicketQuery({ page }).page).toBe(1);
        },
    );

    it("sorts by priority unless another order is chosen", () => {
        expect(parseTicketQuery({}).sort).toBe("priority");
        expect(toQueryString(parseTicketQuery({ sort: "newest" }))).toBe(
            "?sort=newest",
        );
    });

    it("ignores unknown options", () => {
        expect(
            parseTicketQuery({ sort: "id", status: "closed", priority: "urgent" }),
        ).toEqual(DEFAULT_TICKET_QUERY);
    });

    it("takes the first value of a repeated parameter", () => {
        expect(parseTicketQuery({ q: ["first", "second"] }).q).toBe("first");
    });

    it("cuts text the API would reject", () => {
        const query = parseTicketQuery({
            q: "a".repeat(300),
            category: "b".repeat(60),
        });

        expect(query.q).toHaveLength(255);
        expect(query.category).toHaveLength(50);
    });
});

describe("toQueryString", () => {
    it("is empty for the defaults", () => {
        expect(toQueryString(DEFAULT_TICKET_QUERY)).toBe("");
    });

    it("keeps only what differs and encodes it", () => {
        expect(
            toQueryString({
                ...DEFAULT_TICKET_QUERY,
                page: 2,
                q: "a&b c",
            }),
        ).toBe("?page=2&q=a%26b+c");
    });
});
