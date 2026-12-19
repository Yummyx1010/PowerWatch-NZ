import bundleJson from "../public/data/v1/forecast-model.json";
import fixturesJson from "./fixtures/browser_forecast_vectors.json";
import { predictWithBundle, type BrowserForecastBundle } from "../src/lib/browserForecast";

const bundle = bundleJson as unknown as BrowserForecastBundle;

interface Fixture {
  name: string;
  row: Array<number | null>;
  expected: { p10: number; p50: number; p90: number; anchor: number };
}

const fixtures = fixturesJson as Fixture[];

describe("browser LightGBM inference", () => {
  it.each(fixtures)("$name matches Python predictions", ({ row, expected }) => {
    const result = predictWithBundle(bundle, row);
    expect(result.p10).toBeCloseTo(expected.p10, 6);
    expect(result.p50).toBeCloseTo(expected.p50, 6);
    expect(result.p90).toBeCloseTo(expected.p90, 6);
    expect(result.anchor).toBeCloseTo(expected.anchor, 6);
  });

  it("rejects malformed feature vectors", () => {
    expect(() => predictWithBundle(bundle, [1, 2, 3])).toThrow(/Expected 44 features/);
  });
});
