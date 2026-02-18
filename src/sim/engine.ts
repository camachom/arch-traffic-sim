import type {
  SimConfig,
  SimResult,
  Request,
  TickSnapshot,
  NodeConfig,
} from "./types";
import { clamp, percentile } from "./metrics";

type InFlightRequest = Request & { nodeId: string };

type NodeState = {
  config: NodeConfig;
  queue: Request[];
  inFlight: InFlightRequest[];
};

const MAX_LATENCY_SAMPLES = 10_000;

export function simulate(config: SimConfig): SimResult {
  const tickMs = clamp(config.durationMs / config.targetPoints, 10, 200);
  const warmupMs = config.durationMs * config.warmupRatio;
  const totalTicks = Math.floor(config.durationMs / tickMs);

  // Initialize node states in pipeline order
  const nodeStates: NodeState[] = config.nodes.map((n) => ({
    config: n,
    queue: [],
    inFlight: [],
  }));

  const timeseries: TickSnapshot[] = [];
  const latencySamples: number[] = [];
  let carry = 0;
  let nextRequestId = 0;

  for (let tick = 0; tick < totalTicks; tick++) {
    const timeMs = tick * tickMs;

    // --- Arrivals: generate new requests into first node's queue ---
    carry += config.rps * (tickMs / 1000);
    const arrivals = Math.floor(carry);
    carry -= arrivals;

    for (let i = 0; i < arrivals; i++) {
      const req: Request = {
        id: nextRequestId++,
        createdAtMs: timeMs,
        stageEnterMs: timeMs,
        remainingMs: 0,
      };
      nodeStates[0].queue.push(req);
    }

    // --- Process each node in pipeline order ---
    const snapshot: TickSnapshot = { timeMs, nodes: {} };

    for (let ni = 0; ni < nodeStates.length; ni++) {
      const ns = nodeStates[ni];
      const serviceMs = ns.config.serviceTimeMs.ms;
      let busyMs = 0;

      // Fill inFlight from queue up to concurrency
      while (
        ns.inFlight.length < ns.config.concurrency &&
        ns.queue.length > 0
      ) {
        const req = ns.queue.shift()!;
        ns.inFlight.push({
          ...req,
          nodeId: ns.config.id,
          stageEnterMs: timeMs,
          remainingMs: serviceMs,
        });
      }

      // Advance all in-flight requests
      let completedThisTick = 0;
      const stillInFlight: InFlightRequest[] = [];

      for (const req of ns.inFlight) {
        req.remainingMs -= tickMs;
        if (req.remainingMs <= 0) {
          completedThisTick++;
          // Request was busy for tickMs + remainingMs (remainingMs is negative)
          busyMs += tickMs + req.remainingMs;
          // Pass to next node or record completion
          const nextNode = nodeStates[ni + 1];
          if (nextNode) {
            nextNode.queue.push({
              id: req.id,
              createdAtMs: req.createdAtMs,
              stageEnterMs: timeMs,
              remainingMs: 0,
            });
          } else {
            // Request completed the full pipeline
            const latency = timeMs + tickMs - req.createdAtMs;
            if (timeMs >= warmupMs) {
              if (latencySamples.length < MAX_LATENCY_SAMPLES) {
                latencySamples.push(latency);
              } else {
                // Reservoir sampling to keep bounded
                const idx = Math.floor(
                  Math.random() * (nextRequestId + 1)
                );
                if (idx < MAX_LATENCY_SAMPLES) {
                  latencySamples[idx] = latency;
                }
              }
            }
          }
        } else {
          // Request continues — busy for full tick
          busyMs += tickMs;
          stillInFlight.push(req);
        }
      }

      ns.inFlight = stillInFlight;

      // After completing requests, try to fill slots again from queue
      while (
        ns.inFlight.length < ns.config.concurrency &&
        ns.queue.length > 0
      ) {
        const req = ns.queue.shift()!;
        ns.inFlight.push({
          ...req,
          nodeId: ns.config.id,
          stageEnterMs: timeMs,
          remainingMs: serviceMs,
        });
        // Newly-admitted request is busy for min(serviceMs, tickMs)
        busyMs += Math.min(serviceMs, tickMs);
      }

      const utilization = clamp(busyMs / (ns.config.concurrency * tickMs), 0, 1);

      snapshot.nodes[ns.config.id] = {
        utilization,
        queueLen: ns.queue.length,
        completedThisTick,
      };
    }

    timeseries.push(snapshot);
  }

  // Compute summary stats from post-warmup latency samples
  const postWarmupTicks = timeseries.filter((t) => t.timeMs >= warmupMs);
  const totalCompleted = postWarmupTicks.reduce((sum, t) => {
    const lastNode = config.nodes[config.nodes.length - 1];
    return sum + (t.nodes[lastNode.id]?.completedThisTick ?? 0);
  }, 0);

  const postWarmupDurationMs = config.durationMs - warmupMs;
  const avgThroughput =
    postWarmupDurationMs > 0
      ? (totalCompleted / postWarmupDurationMs) * 1000
      : 0;

  return {
    timeseries,
    latencySamples,
    summary: {
      p50: percentile(latencySamples, 50),
      p95: percentile(latencySamples, 95),
      avgThroughput,
    },
    config,
    tickMs,
    warmupMs,
  };
}
