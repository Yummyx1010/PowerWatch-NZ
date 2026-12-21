import { fetchJson, DataFetchError } from "../src/data/client";
import { createRepository } from "../src/data/repositories";
import { validatorFor } from "../src/data/contracts";

function response(payload: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => payload } as unknown as Response;
}

describe("typed data access", () => {
  it("returns payloads and distinguishes HTTP errors", async () => {
    const ok = await fetchJson<{ value: number }>("data/v1/manifest.json", async () => response({ value: 1 }));
    expect(ok.value).toEqual({ value: 1 });
    expect(ok.error).toBeNull();

    const failed = await fetchJson<{ value: number }>("data/v1/manifest.json", async () => response({}, false, 503));
    expect(failed.value).toBeNull();
    expect(failed.error).toBeInstanceOf(DataFetchError);
    expect((failed.error as DataFetchError).status).toBe(503);
  });

  it("rejects payloads that violate the runtime contract", async () => {
    const result = await fetchJson(
      "data/v1/manifest.json",
      async () => response({ schemaVersion: "1.0" }),
      validatorFor("manifest"),
    );
    expect(result.value).toBeNull();
    expect(result.error).toBeInstanceOf(DataFetchError);
    expect(result.error?.message).toContain("missing fields");
  });

  it("deduplicates requests and resets cache independently", async () => {
    let calls = 0;
    const payload = { modelVersion: "m", featureVersion: "f", nodes: [] };
    const repository = createRepository<typeof payload>("forecasts", async () => {
      calls += 1;
      return response(payload);
    });

    const first = await repository.load();
    const second = await repository.load();
    expect(first).toEqual(payload);
    expect(second).toEqual(payload);
    expect(calls).toBe(1);

    repository.reset();
    await repository.load();
    expect(calls).toBe(2);
  });
});
