export type ServiceTime = { kind: "fixed"; ms: number };

export type NodeConfig = {
  id: string;
  kind: "service";
  concurrency: number;
  serviceTimeMs: ServiceTime;
  queueLimit?: number;
};

export type SimConfig = {
  durationMs: number;
  targetPoints: number;
  warmupRatio: number;
  rps: number;
  nodes: NodeConfig[];
};

export type Request = {
  id: number;
  createdAtMs: number;
  stageEnterMs: number;
  remainingMs: number;
};

export type NodeSnapshot = {
  utilization: number;
  queueLen: number;
  completedThisTick: number;
};

export type TickSnapshot = {
  timeMs: number;
  nodes: Record<string, NodeSnapshot>;
};

export type LiveSimConfig = {
  tickMs: number;
  rps: number;
  nodes: NodeConfig[];
};

export type ConfigChangeMarker = {
  timeMs: number;
  label: string;
};

export type SimResult = {
  timeseries: TickSnapshot[];
  latencySamples: number[];
  summary: {
    p50: number;
    p95: number;
    avgThroughput: number;
  };
  config: SimConfig;
  tickMs: number;
  warmupMs: number;
};
