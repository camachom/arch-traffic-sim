import type {
  LiveSimConfig,
  ConfigChangeMarker,
  Request,
  TickSnapshot,
  NodeConfig,
} from "./types";
import { clamp } from "./metrics";

type InFlightRequest = Request & { nodeId: string };

type NodeState = {
  config: NodeConfig;
  queue: Request[];
  inFlight: InFlightRequest[];
};

const MAX_LATENCY_SAMPLES = 10_000;
const MAX_QUEUE_SIZE = 10_000;

export type Stepper = {
  tick: () => TickSnapshot;
  updateConfig: (patch: Partial<LiveSimConfig>) => ConfigChangeMarker;
  reset: (config: LiveSimConfig) => void;
  getLatencySamples: () => number[];
  getConfig: () => LiveSimConfig;
};

export function createStepper(initialConfig: LiveSimConfig): Stepper {
  let config = { ...initialConfig };
  let nodeStates: NodeState[] = [];
  let carry = 0;
  let nextRequestId = 0;
  let currentTick = 0;
  let latencySamples: number[] = [];

  function initNodes(): void {
    nodeStates = config.nodes.map((n) => ({
      config: { ...n },
      queue: [],
      inFlight: [],
    }));
  }

  initNodes();

  function tick(): TickSnapshot {
    const tickMs = config.tickMs;
    const timeMs = currentTick * tickMs;

    // --- Arrivals ---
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
      if (nodeStates[0].queue.length < MAX_QUEUE_SIZE) {
        nodeStates[0].queue.push(req);
      }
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
          busyMs += tickMs + req.remainingMs;
          const nextNode = nodeStates[ni + 1];
          if (nextNode) {
            if (nextNode.queue.length < MAX_QUEUE_SIZE) {
              nextNode.queue.push({
                id: req.id,
                createdAtMs: req.createdAtMs,
                stageEnterMs: timeMs,
                remainingMs: 0,
              });
            }
          } else {
            // Request completed the full pipeline
            const latency = timeMs + tickMs - req.createdAtMs;
            if (latencySamples.length < MAX_LATENCY_SAMPLES) {
              latencySamples.push(latency);
            } else {
              const idx = Math.floor(Math.random() * (nextRequestId + 1));
              if (idx < MAX_LATENCY_SAMPLES) {
                latencySamples[idx] = latency;
              }
            }
          }
        } else {
          busyMs += tickMs;
          stillInFlight.push(req);
        }
      }

      ns.inFlight = stillInFlight;

      // After completing, try to fill slots again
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
        busyMs += Math.min(serviceMs, tickMs);
      }

      const utilization = clamp(
        busyMs / (ns.config.concurrency * tickMs),
        0,
        1,
      );

      snapshot.nodes[ns.config.id] = {
        utilization,
        queueLen: ns.queue.length,
        completedThisTick,
      };
    }

    currentTick++;
    return snapshot;
  }

  function updateConfig(patch: Partial<LiveSimConfig>): ConfigChangeMarker {
    const timeMs = currentTick * config.tickMs;
    const parts: string[] = [];

    if (patch.rps !== undefined && patch.rps !== config.rps) {
      parts.push(`rps: ${config.rps}\u2192${patch.rps}`);
      config.rps = patch.rps;
    }

    if (patch.tickMs !== undefined && patch.tickMs !== config.tickMs) {
      parts.push(`tick: ${config.tickMs}\u2192${patch.tickMs}ms`);
      config.tickMs = patch.tickMs;
    }

    if (patch.nodes !== undefined) {
      for (const patchNode of patch.nodes) {
        const ns = nodeStates.find((s) => s.config.id === patchNode.id);
        if (ns) {
          if (ns.config.concurrency !== patchNode.concurrency) {
            parts.push(
              `${patchNode.id} conc: ${ns.config.concurrency}\u2192${patchNode.concurrency}`,
            );
          }
          if (ns.config.serviceTimeMs.ms !== patchNode.serviceTimeMs.ms) {
            parts.push(
              `${patchNode.id} svc: ${ns.config.serviceTimeMs.ms}\u2192${patchNode.serviceTimeMs.ms}ms`,
            );
          }
          ns.config = { ...patchNode };
        }
      }
      config.nodes = patch.nodes;
    }

    return {
      timeMs,
      label: parts.length > 0 ? parts.join(", ") : "config changed",
    };
  }

  function reset(newConfig: LiveSimConfig): void {
    config = { ...newConfig };
    carry = 0;
    nextRequestId = 0;
    currentTick = 0;
    latencySamples = [];
    initNodes();
  }

  function getLatencySamples(): number[] {
    return latencySamples;
  }

  function getConfig(): LiveSimConfig {
    return config;
  }

  return { tick, updateConfig, reset, getLatencySamples, getConfig };
}
