import { mean, median, quantile, stdDev } from "../src/domain/stats";
import { monthKey, seasonFromMonth, seasonKey, shiftDays, weekKey } from "../src/domain/dates";
import { resolveAnchor } from "../src/domain/forecast";

const FEATURES = ["lag_1", "cross_median", "residual_anchor"];

describe("pure domain helpers", () => {
  it("computes statistics consistently", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(stdDev([1, 2, 3])).toBeCloseTo(1, 6);
    expect(mean([])).toBeNull();
  });

  it("keeps date helpers deterministic", () => {
    expect(shiftDays("2026-11-20", 1)).toBe("2026-11-21");
    expect(shiftDays("2026-11-20", -1)).toBe("2026-11-19");
    expect(monthKey("2026-11-20")).toBe("2026-11");
    expect(weekKey("2026-11-22")).toBe("2026-11-16");
    expect(seasonKey("2026-12-01")).toBe("2027 Summer");
    expect(seasonFromMonth(11)).toBe("Summer");
  });

  it("resolves anchors by feature name in priority order", () => {
    expect(resolveAnchor(FEATURES, [10, 20, 30])).toBe(30);
    expect(resolveAnchor(FEATURES, [10, 20, null])).toBe(10);
    expect(resolveAnchor(FEATURES, [null, 20, null])).toBe(20);
    expect(resolveAnchor(FEATURES, [null, null, null])).toBe(0);
    expect(() => resolveAnchor(["lag_1"], [10])).toThrow(/anchor features/);
  });
});
