import { useCallback, useEffect, useState } from "react";

export interface AsyncResource<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  retry: () => void;
}

export function useAsyncResource<T>(
  loader: () => Promise<T | null>,
  deps: unknown[] = [],
  reset?: () => void,
): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loader()
      .then((value) => {
        if (!active) return;
        setData(value);
        setError(value === null ? new Error("Payload unavailable") : null);
      })
      .catch((caught) => {
        if (!active) return;
        setData(null);
        setError(caught);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
    // loader is intentionally excluded; callers pass a stable loader or list deps explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const retry = useCallback(() => {
    reset?.();
    setAttempt((value) => value + 1);
  }, [reset]);

  return { data, error, loading, retry };
}
