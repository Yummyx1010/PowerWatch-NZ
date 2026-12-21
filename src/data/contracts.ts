export class ContractError extends Error {
  path?: string;

  constructor(message: string, path?: string) {
    super(message);
    this.name = "ContractError";
    this.path = path;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ContractError(`${label} must be an object`);
  return value;
}

function requireFields(value: Record<string, unknown>, fields: string[], label: string): void {
  const missing = fields.filter((field) => !(field in value));
  if (missing.length) throw new ContractError(`${label} missing fields: ${missing.join(", ")}`);
}

function requireArray(value: Record<string, unknown>, field: string, label: string): void {
  if (!Array.isArray(value[field])) throw new ContractError(`${label}.${field} must be an array`);
}

export type PayloadValidator = (value: unknown) => void;

export const validators: Record<string, PayloadValidator> = {
  sample: (value) => {
    const record = requireRecord(value, "sample-summary");
    requireFields(record, ["sampleDate", "rows", "nodes"], "sample-summary");
  },
  manifest: (value) => {
    const record = requireRecord(value, "manifest");
    requireFields(record, ["schemaVersion", "dataVersion", "sourceCount", "coverage"], "manifest");
  },
  coverage: (value) => {
    const record = requireRecord(value, "coverage");
    requireArray(record, "months", "coverage");
    requireArray(record, "gaps", "coverage");
  },
  quality: (value) => {
    const record = requireRecord(value, "quality");
    requireFields(record, ["sourceCount", "totals", "priceStatusCounts"], "quality");
  },
  priceSummary: (value) => {
    const record = requireRecord(value, "price-summary");
    requireArray(record, "nodes", "price-summary");
    requireArray(record, "points", "price-summary");
  },
  overview: (value) => {
    const record = requireRecord(value, "overview");
    requireFields(record, ["schemaVersion", "generatedFor", "nodes", "recent", "daily", "metrics", "definitions"], "overview");
    requireArray(record, "nodes", "overview");
    requireArray(record, "recent", "overview");
    requireArray(record, "daily", "overview");
  },
  regional: (value) => {
    const record = requireRecord(value, "regional");
    requireArray(record, "nodes", "regional");
    requireArray(record, "dates", "regional");
  },
  coastline: (value) => {
    requireRecord(value, "coastline");
  },
  anomalies: (value) => {
    const record = requireRecord(value, "anomalies");
    requireFields(record, ["summary", "events", "patterns", "clusters"], "anomalies");
    requireArray(record, "events", "anomalies");
  },
  history: (value) => {
    const record = requireRecord(value, "history");
    requireFields(record, ["dateCount", "marketByDate", "nodes"], "history");
    requireArray(record, "marketByDate", "history");
    requireArray(record, "nodes", "history");
  },
  forecasts: (value) => {
    const record = requireRecord(value, "forecasts");
    requireFields(record, ["modelVersion", "featureVersion", "nodes"], "forecasts");
    requireArray(record, "nodes", "forecasts");
  },
  forecastModel: (value) => {
    const record = requireRecord(value, "forecast-model");
    requireFields(record, ["modelVersion", "featureVersion", "featureNames", "models"], "forecast-model");
    requireArray(record, "featureNames", "forecast-model");
  },
  risk: (value) => {
    const record = requireRecord(value, "risk");
    requireFields(record, ["modelVersion", "records", "modelSelection"], "risk");
    requireArray(record, "records", "risk");
  },
  clusters: (value) => {
    const record = requireRecord(value, "node-clusters");
    requireFields(record, ["modelVersion", "nodes", "clusters"], "node-clusters");
    requireArray(record, "nodes", "node-clusters");
  },
  lstm: (value) => {
    const record = requireRecord(value, "lstm-benchmark");
    requireFields(record, ["modelVersion", "records", "evaluation"], "lstm-benchmark");
    requireArray(record, "records", "lstm-benchmark");
  },
};

export function validatorFor(key: string): PayloadValidator | undefined {
  return validators[key];
}
