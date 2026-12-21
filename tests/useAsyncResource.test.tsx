import { act, renderHook, waitFor } from "@testing-library/react";
import { useAsyncResource } from "../src/app/useAsyncResource";

describe("useAsyncResource", () => {
  it("loads data and retries without a page reload", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { version: calls };
    };
    const reset = () => { calls = 0; };

    const { result } = renderHook(() => useAsyncResource(loader, [], reset));
    await waitFor(() => expect(result.current.data).toEqual({ version: 1 }));
    expect(result.current.loading).toBe(false);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.data).toEqual({ version: 1 }));
    expect(calls).toBe(1);
  });

  it("exposes load failures", async () => {
    const loader = async () => { throw new Error("offline"); };
    const { result } = renderHook(() => useAsyncResource(loader));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.data).toBeNull();
  });
});
