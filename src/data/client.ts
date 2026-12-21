export interface DataError {
  path: string;
  status?: number;
  message: string;
  cause?: unknown;
}

export class DataFetchError extends Error implements DataError {
  path: string;
  status?: number;
  cause?: unknown;

  constructor(path: string, message: string, status?: number, cause?: unknown) {
    super(message);
    this.name = "DataFetchError";
    this.path = path;
    this.status = status;
    this.cause = cause;
  }
}

export type FetchImplementation = (input: string, init?: RequestInit) => Promise<Response>;

export interface JsonResult<T> {
  value: T | null;
  error: DataError | null;
}

function assetPath(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${import.meta.env.BASE_URL}${path}`.replace(/\/\//g, "/");
}

export async function fetchJson<T>(
  path: string,
  fetchImpl: FetchImplementation = fetch,
  validate?: (value: unknown) => void,
): Promise<JsonResult<T>> {
  try {
    const response = await fetchImpl(assetPath(path));
    if (!response.ok) {
      return {
        value: null,
        error: new DataFetchError(path, `HTTP ${response.status}`, response.status),
      };
    }
    const payload = (await response.json()) as unknown;
    validate?.(payload);
    return { value: payload as T, error: null };
  } catch (cause) {
    if (cause instanceof DataFetchError) return { value: null, error: cause };
    return {
      value: null,
      error: new DataFetchError(path, cause instanceof Error ? cause.message : String(cause), undefined, cause),
    };
  }
}
