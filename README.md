# Chronos SLO Telemetry

<p align="left">
  <img src="https://img.shields.io/badge/Domain-SRE_%26_Observability-38BDF8?style=flat-square" alt="SRE"/>
  <img src="https://img.shields.io/badge/Node.js-20%2B_ESM-339933?style=flat-square" alt="Node.js"/>
  <img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT"/>
</p>

**Chronos** implements **multi-window SLO error-budget burn-rate alerting** (`14.4x` critical page, `6x` high page, `1x` ticket), deterministic latency percentiles (`p50`, `p95`, `p99`), and **W3C `traceparent`** validation.

```mermaid
flowchart LR
  Traces["W3C traceparent + Latency Samples"] --> Pct["Percentile Aggregator (p50/p95/p99)"]
  Errors["Short & Long Window Error Rates"] --> Burn["Multi-Window Burn-Rate Evaluator"]
  Burn --> Alert["PAGE_CRITICAL | PAGE_HIGH | TICKET | OK"]
```

## Quickstart

```bash
npm test
```
