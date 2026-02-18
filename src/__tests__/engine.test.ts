import { describe, expect, test } from "bun:test";
import { simulate } from "../sim/engine";
import type { SimConfig } from "../sim/types";

function makeConfig(overrides: Partial<SimConfig> = {}): SimConfig {
  return {
    durationMs: 10_000,
    targetPoints: 200,
    warmupRatio: 0.2,
    rps: 50,
    nodes: [
      {
        id: "server",
        kind: "service",
        concurrency: 100,
        serviceTimeMs: { kind: "fixed", ms: 20 },
      },
      {
        id: "db",
        kind: "service",
        concurrency: 100,
        serviceTimeMs: { kind: "fixed", ms: 30 },
      },
    ],
    ...overrides,
  };
}

describe("simulate", () => {
  test("no-queueing latency approximates sum of service times", () => {
    // High concurrency, low RPS → no queueing
    const result = simulate(
      makeConfig({ rps: 10, nodes: [
        { id: "server", kind: "service", concurrency: 100, serviceTimeMs: { kind: "fixed", ms: 20 } },
        { id: "db", kind: "service", concurrency: 100, serviceTimeMs: { kind: "fixed", ms: 30 } },
      ]})
    );

    const expectedMs = 20 + 30; // sum of service times
    // p50 should be close to expected (within a few ticks)
    expect(result.summary.p50).toBeGreaterThan(expectedMs * 0.5);
    expect(result.summary.p50).toBeLessThan(expectedMs * 4);
  });

  test("overload causes queue growth over time", () => {
    // Very low concurrency, high RPS → queues build
    const result = simulate(
      makeConfig({
        rps: 200,
        nodes: [
          { id: "server", kind: "service", concurrency: 2, serviceTimeMs: { kind: "fixed", ms: 50 } },
          { id: "db", kind: "service", concurrency: 2, serviceTimeMs: { kind: "fixed", ms: 50 } },
        ],
      })
    );

    const ts = result.timeseries;
    const earlyQueue = ts[Math.floor(ts.length * 0.3)].nodes["server"].queueLen;
    const lateQueue = ts[ts.length - 1].nodes["server"].queueLen;
    expect(lateQueue).toBeGreaterThan(earlyQueue);
  });

  test("utilization < 1 when under capacity, near 1 when overloaded", () => {
    // Under capacity
    const underResult = simulate(
      makeConfig({
        rps: 10,
        nodes: [
          { id: "server", kind: "service", concurrency: 10, serviceTimeMs: { kind: "fixed", ms: 20 } },
        ],
      })
    );

    const underTs = underResult.timeseries;
    const lateUnder = underTs[underTs.length - 1].nodes["server"].utilization;
    expect(lateUnder).toBeLessThan(0.5);

    // Over capacity
    const overResult = simulate(
      makeConfig({
        rps: 500,
        nodes: [
          { id: "server", kind: "service", concurrency: 2, serviceTimeMs: { kind: "fixed", ms: 50 } },
        ],
      })
    );

    const overTs = overResult.timeseries;
    const lateOver = overTs[overTs.length - 1].nodes["server"].utilization;
    expect(lateOver).toBeGreaterThanOrEqual(0.9);
  });

  test("carry method: rps=10, duration=10s produces ~100 completions", () => {
    const result = simulate(
      makeConfig({
        rps: 10,
        durationMs: 10_000,
        warmupRatio: 0,
        nodes: [
          { id: "server", kind: "service", concurrency: 100, serviceTimeMs: { kind: "fixed", ms: 10 } },
        ],
      })
    );

    const totalCompleted = result.timeseries.reduce(
      (sum, t) => sum + t.nodes["server"].completedThisTick,
      0
    );
    // Should be approximately 100 (±10%)
    expect(totalCompleted).toBeGreaterThan(85);
    expect(totalCompleted).toBeLessThan(115);
  });
});
