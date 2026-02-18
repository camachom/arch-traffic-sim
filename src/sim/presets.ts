import type { SimConfig } from "./types";

export const PRESETS: Record<string, SimConfig> = {
  balanced: {
    durationMs: 60_000,
    targetPoints: 400,
    warmupRatio: 0.2,
    rps: 50,
    nodes: [
      {
        id: "server",
        kind: "service",
        concurrency: 10,
        serviceTimeMs: { kind: "fixed", ms: 20 },
      },
      {
        id: "db",
        kind: "service",
        concurrency: 10,
        serviceTimeMs: { kind: "fixed", ms: 30 },
      },
    ],
  },
  serverBottleneck: {
    durationMs: 60_000,
    targetPoints: 400,
    warmupRatio: 0.2,
    rps: 100,
    nodes: [
      {
        id: "server",
        kind: "service",
        concurrency: 2,
        serviceTimeMs: { kind: "fixed", ms: 50 },
      },
      {
        id: "db",
        kind: "service",
        concurrency: 20,
        serviceTimeMs: { kind: "fixed", ms: 10 },
      },
    ],
  },
  dbBottleneck: {
    durationMs: 60_000,
    targetPoints: 400,
    warmupRatio: 0.2,
    rps: 100,
    nodes: [
      {
        id: "server",
        kind: "service",
        concurrency: 20,
        serviceTimeMs: { kind: "fixed", ms: 10 },
      },
      {
        id: "db",
        kind: "service",
        concurrency: 2,
        serviceTimeMs: { kind: "fixed", ms: 50 },
      },
    ],
  },
};
