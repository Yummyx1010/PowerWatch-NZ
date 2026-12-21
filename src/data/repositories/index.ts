import type { ForecastPayload } from "../../lib/forecast";
import type { RiskPayload } from "../../lib/risk";
import type { ClusterPayload } from "../../lib/clusters";
import type { LstmPayload } from "../../lib/lstm";
import type { HistoryV1 } from "../../lib/history";
import { fetchJson, type FetchImplementation, type JsonResult } from "../client";
import { DATA_PATHS, type DataPathKey } from "../paths";
import { validatorFor } from "../contracts";

export interface Repository<T> {
  load(): Promise<T | null>;
  loadResult(): Promise<JsonResult<T>>;
  reset(): void;
}

export function createRepository<T>(key: DataPathKey, fetchImpl?: FetchImplementation): Repository<T> {
  let promise: Promise<JsonResult<T>> | null = null;

  const loadResult = () => {
    if (!promise) {
      promise = fetchJson<T>(DATA_PATHS[key], fetchImpl, validatorFor(key)).catch((error) => ({
        value: null,
        error: {
          path: DATA_PATHS[key],
          message: error instanceof Error ? error.message : String(error),
          cause: error,
        },
      }));
    }
    return promise;
  };

  return {
    load: async () => (await loadResult()).value,
    loadResult,
    reset: () => { promise = null; },
  };
}

export const forecastRepository = createRepository<ForecastPayload>("forecasts");
export const riskRepository = createRepository<RiskPayload>("risk");
export const clusterRepository = createRepository<ClusterPayload>("clusters");
export const lstmRepository = createRepository<LstmPayload>("lstm");
export const historyRepository = createRepository<HistoryV1>("history");

const repositories: Repository<unknown>[] = [
  forecastRepository,
  riskRepository,
  clusterRepository,
  lstmRepository,
  historyRepository,
];

export function resetAllRepositories(): void {
  repositories.forEach((repository) => repository.reset());
}
