import { expect, it } from "vitest";
import { timeAgo } from "@/lib/relativeTime";

const now = Date.parse("2026-12-24T21:15:00Z");
const age = (seconds: number) => timeAgo(new Date(now - seconds * 1000).toISOString(), now);

it.each([
  [0, "just now"], [59, "just now"],
  [60, "1 minute ago"], [120, "2 minutes ago"], [3599, "59 minutes ago"],
  [3600, "1 hour ago"], [7200, "2 hours ago"], [86399, "23 hours ago"],
  [86400, "1 day ago"], [3 * 86400, "3 days ago"], [7 * 86400 - 1, "6 days ago"],
  [7 * 86400, "1 week ago"], [14 * 86400, "2 weeks ago"], [30 * 86400 - 1, "4 weeks ago"],
  [30 * 86400, "1 month ago"], [90 * 86400, "3 months ago"], [365 * 86400 - 1, "12 months ago"],
  [365 * 86400, "1 year ago"], [2 * 365 * 86400, "2 years ago"],
] as const)("formats an age of %s seconds as %s", (seconds, expected) => {
  expect(age(seconds)).toBe(expected);
});

it("handles invalid dates and clock differences without negative ages", () => {
  expect(timeAgo("invalid", now)).toBe("at an unknown time");
  expect(age(-60)).toBe("just now");
});