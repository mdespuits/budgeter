import { describe, expect, it } from "vitest";
import { SpendProgress } from "@/lib/spend-progress";

const of = (assigned: number, actual: number) =>
  SpendProgress.of(
    {
      assigned: { USD: assigned, MXN: 0 },
      actual: { USD: actual, MXN: 0 },
      available: { USD: assigned - actual, MXN: 0 },
    },
    "USD",
  );

describe("SpendProgress", () => {
  it.each([
    [10_000, 0, "on-track", 0, 0],
    [10_000, 8_999, "on-track", 90, 0.8999],
    [10_000, 9_000, "nearly-spent", 90, 0.9],
    [10_000, 10_000, "nearly-spent", 100, 1],
    [10_000, 25_000, "over", 250, 1],
    [0, 0, "unplanned", null, 0],
    [0, 500, "over", null, 1],
  ] as const)("assigned %i, spent %i is %s", (assigned, actual, status, percent, share) => {
    const progress = of(assigned, actual);
    expect([progress.status, progress.percent, progress.share]).toEqual([status, percent, share]);
  });
});
