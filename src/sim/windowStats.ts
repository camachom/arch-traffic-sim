import type { TickSnapshot } from "./types";
import { percentile } from "./metrics";

export type WindowSummary = {
  p50: number;
  p95: number;
  avgThroughput: number;
};

export function computeWindowSummary(
  timeseries: TickSnapshot[],
  tickMs: number,
  lastNodeId: string,
  latencySamples: number[],
): WindowSummary {
  const totalCompleted = timeseries.reduce((sum, t) => {
    return sum + (t.nodes[lastNodeId]?.completedThisTick ?? 0);
  }, 0);

  const windowDurationMs = timeseries.length * tickMs;
  const avgThroughput =
    windowDurationMs > 0 ? (totalCompleted / windowDurationMs) * 1000 : 0;

  return {
    p50: percentile(latencySamples, 50),
    p95: percentile(latencySamples, 95),
    avgThroughput,
  };
}
