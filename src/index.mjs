import { randomBytes } from "node:crypto";

const TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

/**
 * Evaluates Google SRE multi-window, multi-burn-rate SLO alerting gates.
 */
export function evaluateSloBurnRate({
  sloTarget = 0.999,
  longWindowErrorRate,
  shortWindowErrorRate,
}) {
  if (!Number.isFinite(sloTarget)) {
    throw new RangeError("sloTarget must be a finite number strictly between 0 and 1");
  }
  const errorBudget = 1 - sloTarget;
  if (errorBudget <= 0 || errorBudget >= 1) {
    throw new RangeError("sloTarget must be strictly between 0 and 1");
  }
  if (
    !Number.isFinite(longWindowErrorRate) ||
    longWindowErrorRate < 0 ||
    longWindowErrorRate > 1 ||
    !Number.isFinite(shortWindowErrorRate) ||
    shortWindowErrorRate < 0 ||
    shortWindowErrorRate > 1
  ) {
    throw new RangeError("Error rates must be finite numbers between 0 and 1");
  }
  const longBurn = Number((longWindowErrorRate / errorBudget).toFixed(2));
  const shortBurn = Number((shortWindowErrorRate / errorBudget).toFixed(2));

  let severity = "OK";
  if (longBurn >= 14.4 && shortBurn >= 14.4) {
    severity = "PAGE_CRITICAL";
  } else if (longBurn >= 6.0 && shortBurn >= 6.0) {
    severity = "PAGE_HIGH";
  } else if (longBurn >= 1.0 && shortBurn >= 1.0) {
    severity = "TICKET";
  }

  return { sloTarget, errorBudget, longBurn, shortBurn, severity };
}

/**
 * Computes exact nearest-rank latency percentiles from unsorted duration samples.
 */
export function computePercentiles(samplesMs) {
  if (!Array.isArray(samplesMs) || samplesMs.length === 0) {
    throw new Error("samplesMs must be a non-empty array");
  }
  for (const sample of samplesMs) {
    if (!Number.isFinite(sample) || sample < 0) {
      throw new RangeError("samplesMs entries must be finite non-negative numbers");
    }
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return {
    count: sorted.length,
    min: sorted[0],
    p50: pick(0.5),
    p95: pick(0.95),
    p99: pick(0.99),
    max: sorted[sorted.length - 1],
  };
}

/**
 * Parses and validates W3C Trace Context `traceparent` headers.
 */
export function parseTraceparent(header) {
  const match = TRACEPARENT_RE.exec(String(header || "").trim());
  if (!match) {
    return null;
  }
  const [, version, traceId, parentId, traceFlags] = match;
  if (/^0+$/.test(traceId) || /^0+$/.test(parentId) || version === "ff") {
    return null;
  }
  return { version, traceId, parentId, sampled: (parseInt(traceFlags, 16) & 1) === 1 };
}

export function createTraceparent({ sampled = true } = {}) {
  const traceId = randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");
  return `00-${traceId}-${spanId}-${sampled ? "01" : "00"}`;
}

/**
 * Computes remaining error budget for a request window against an SLO target.
 */
export function computeErrorBudgetRemaining({ sloTarget = 0.999, totalRequests, failedRequests }) {
  if (!Number.isFinite(sloTarget) || sloTarget <= 0 || sloTarget >= 1) {
    throw new RangeError("sloTarget must be a finite number strictly between 0 and 1");
  }
  if (!Number.isInteger(totalRequests) || totalRequests <= 0) {
    throw new RangeError("totalRequests must be a positive integer");
  }
  if (!Number.isInteger(failedRequests) || failedRequests < 0 || failedRequests > totalRequests) {
    throw new RangeError("failedRequests must be an integer between 0 and totalRequests");
  }
  const allowedErrors = totalRequests * (1 - sloTarget);
  const remainingFraction = allowedErrors === 0 ? 0 : Math.max(0, (allowedErrors - failedRequests) / allowedErrors);
  return {
    allowedErrors: Number(allowedErrors.toFixed(4)),
    failedRequests,
    remainingPct: Number((remainingFraction * 100).toFixed(2)),
    exhausted: failedRequests > allowedErrors,
  };
}

/**
 * Aggregates span durations grouped by operation name using percentile stats.
 */
export function summarizeSpansByOperation(spans) {
  const groups = new Map();
  for (const span of spans) {
    const op = String(span?.operation || "unknown");
    if (!groups.has(op)) {
      groups.set(op, []);
    }
    groups.get(op).push(span.durationMs);
  }
  const summary = {};
  for (const [op, durations] of groups.entries()) {
    summary[op] = computePercentiles(durations);
  }
  return summary;
}
