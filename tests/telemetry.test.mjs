import test from "node:test";
import assert from "node:assert/strict";
import {
  computeErrorBudgetRemaining,
  computePercentiles,
  createTraceparent,
  evaluateSloBurnRate,
  parseTraceparent,
  summarizeSpansByOperation,
} from "../src/index.mjs";

test("evaluateSloBurnRate classifies 14.4x page, 6x high, and OK cleanly", () => {
  const crit = evaluateSloBurnRate({
    sloTarget: 0.999,
    longWindowErrorRate: 0.015,
    shortWindowErrorRate: 0.02,
  });
  assert.equal(crit.severity, "PAGE_CRITICAL");

  const ok = evaluateSloBurnRate({
    sloTarget: 0.999,
    longWindowErrorRate: 0.0002,
    shortWindowErrorRate: 0.0001,
  });
  assert.equal(ok.severity, "OK");
});

test("computePercentiles returns accurate p50/p95/p99", () => {
  const samples = Array.from({ length: 100 }, (_, i) => i + 1);
  const stats = computePercentiles(samples);
  assert.equal(stats.p50, 50);
  assert.equal(stats.p95, 95);
  assert.equal(stats.p99, 99);
});

test("W3C traceparent generation and validation", () => {
  const header = createTraceparent({ sampled: true });
  const parsed = parseTraceparent(header);
  assert.ok(parsed);
  assert.equal(parsed.sampled, true);
  assert.equal(parseTraceparent("00-00000000000000000000000000000000-00f067aa0ba902b7-01"), null);
  assert.equal(parseTraceparent("ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00"), null);

  const unsampled = parseTraceparent(createTraceparent({ sampled: false }));
  assert.equal(unsampled.sampled, false);
});

test("evaluateSloBurnRate covers PAGE_HIGH, TICKET, and invalid inputs", () => {
  const high = evaluateSloBurnRate({
    sloTarget: 0.999,
    longWindowErrorRate: 0.006,
    shortWindowErrorRate: 0.006,
  });
  assert.equal(high.severity, "PAGE_HIGH");

  const ticket = evaluateSloBurnRate({
    sloTarget: 0.999,
    longWindowErrorRate: 0.001,
    shortWindowErrorRate: 0.001,
  });
  assert.equal(ticket.severity, "TICKET");

  assert.throws(
    () =>
      evaluateSloBurnRate({
        sloTarget: 0.999,
        longWindowErrorRate: -0.01,
        shortWindowErrorRate: 0.001,
      }),
    RangeError
  );
  assert.throws(() => computePercentiles([12, -1]), RangeError);
});

test("computeErrorBudgetRemaining tracks remaining and exhausted budgets", () => {
  const ok = computeErrorBudgetRemaining({ sloTarget: 0.999, totalRequests: 10000, failedRequests: 4 });
  assert.equal(ok.allowedErrors, 10);
  assert.equal(ok.remainingPct, 60);
  assert.equal(ok.exhausted, false);

  const burned = computeErrorBudgetRemaining({ sloTarget: 0.999, totalRequests: 10000, failedRequests: 15 });
  assert.equal(burned.remainingPct, 0);
  assert.equal(burned.exhausted, true);
});

test("summarizeSpansByOperation groups latencies by operation", () => {
  const out = summarizeSpansByOperation([
    { operation: "db.query", durationMs: 12 },
    { operation: "db.query", durationMs: 28 },
    { operation: "http.get", durationMs: 45 },
  ]);
  assert.equal(out["db.query"].count, 2);
  assert.equal(out["db.query"].max, 28);
  assert.equal(out["http.get"].p50, 45);
});
