import { expect, it } from "vitest";

import { availableRanges, resolveRange } from "./throughput-ranges.ts";

it("offers only the last hour when one hour is kept", () => {
  expect(availableRanges("ONE_HOUR")).toStrictEqual(["1h"]);
});

it("offers up to 7 days when one week is kept", () => {
  expect(availableRanges("ONE_WEEK")).toStrictEqual(["1h", "24h", "7d"]);
});

it("offers up to 14 days when two weeks are kept", () => {
  expect(availableRanges("TWO_WEEKS")).toStrictEqual([
    "1h",
    "24h",
    "7d",
    "14d",
  ]);
});

it("offers 30 days when a month is kept", () => {
  expect(availableRanges("ONE_MONTH")).toContain("30d");
});

it("uses the requested range when retention covers it", () => {
  expect(resolveRange("24h", "TWO_WEEKS")).toBe("24h");
});

it("falls back to the longest allowed range when retention doesn't cover the request", () => {
  expect(resolveRange("30d", "TWO_WEEKS")).toBe("14d");
});

it("uses the longest allowed range when no range is requested", () => {
  expect(resolveRange(null, "ONE_WEEK")).toBe("7d");
});

it("falls back to the last hour when only one hour is kept", () => {
  expect(resolveRange("24h", "ONE_HOUR")).toBe("1h");
});
