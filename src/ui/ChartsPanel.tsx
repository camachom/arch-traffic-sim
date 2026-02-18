import { memo, useMemo } from "react";
import type { ReactNode } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import type { TickSnapshot, NodeConfig, ConfigChangeMarker } from "../sim/types";
import type { WindowSummary } from "../sim/windowStats";

type Props = {
  timeseries: TickSnapshot[];
  tickMs: number;
  nodes: NodeConfig[];
  markers: ConfigChangeMarker[];
  summary: WindowSummary;
};

type ChartRow = {
  timeSec: number;
  serverUtil: number;
  dbUtil: number;
  serverQueue: number;
  dbQueue: number;
  throughputRps: number;
};

function buildChartData(timeseries: TickSnapshot[], tickMs: number): ChartRow[] {
  return timeseries.map((snap) => {
    const server = snap.nodes["server"];
    const db = snap.nodes["db"];
    // Use last node for throughput
    const nodeIds = Object.keys(snap.nodes);
    const lastNode = snap.nodes[nodeIds[nodeIds.length - 1]];
    return {
      timeSec: Math.round((snap.timeMs / 1000) * 10) / 10,
      serverUtil: server ? Math.round(server.utilization * 1000) / 10 : 0,
      dbUtil: db ? Math.round(db.utilization * 1000) / 10 : 0,
      serverQueue: server?.queueLen ?? 0,
      dbQueue: db?.queueLen ?? 0,
      throughputRps: lastNode
        ? Math.round((lastNode.completedThisTick / (tickMs / 1000)) * 10) / 10
        : 0,
    };
  });
}

const CHART_HEIGHT = 200;
const SERVER_COLOR = "#2563eb";
const DB_COLOR = "#16a34a";
const MARKER_COLOR = "#8b5cf6";

const ChartWrapper = memo(function ChartWrapper({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): ReactNode {
  return (
    <div style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 14, margin: "0 0 8px", fontWeight: 600 }}>
        {title}
      </h3>
      {children}
    </div>
  );
});

const MarkerLines = memo(function MarkerLines({ markers }: { markers: ConfigChangeMarker[] }): ReactNode {
  return (
    <>
      {markers.map((m, i) => (
        <ReferenceLine
          key={`marker-${i}`}
          x={Math.round((m.timeMs / 1000) * 10) / 10}
          stroke={MARKER_COLOR}
          strokeDasharray="4 4"
          label={{ value: m.label, position: "top", fontSize: 10, fill: MARKER_COLOR }}
        />
      ))}
    </>
  );
});

function downsample(rows: ChartRow[], maxPoints: number): ChartRow[] {
  if (rows.length <= maxPoints) return rows;
  const stride = Math.ceil(rows.length / maxPoints);
  const result: ChartRow[] = [];
  for (let i = 0; i < rows.length; i += stride) {
    result.push(rows[i]);
  }
  if ((rows.length - 1) % stride !== 0) {
    result.push(rows[rows.length - 1]);
  }
  return result;
}

function snapCeil(t: number): number {
  if (t <= 10) return 10;
  if (t <= 60) return Math.ceil(t / 10) * 10;
  if (t <= 300) return Math.ceil(t / 30) * 30;
  return Math.ceil(t / 60) * 60;
}

function formatTime(secs: number, useMinutes: boolean): string {
  if (!useMinutes) return `${Math.round(secs)}s`;
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ChartsPanel({ timeseries, tickMs, nodes, markers, summary }: Props): ReactNode {
  const data = useMemo(() => buildChartData(timeseries, tickMs), [timeseries, tickMs]);
  const hasDb = nodes.some((n) => n.id === "db");

  const latestTimeSec = data.length > 0 ? data[data.length - 1].timeSec : 0;
  const useMinutes = latestTimeSec >= 60;
  const xDomain: [number, number] = [0, snapCeil(latestTimeSec)];

  const chartData = downsample(data, 300);

  const maxQueue = Math.max(10, ...data.map((d) => Math.max(d.serverQueue, d.dbQueue)));
  const queueCeil = Math.ceil(maxQueue / 5) * 5;

  const maxThroughput = Math.max(10, ...data.map((d) => d.throughputRps));
  const throughputCeil = Math.ceil(maxThroughput / 10) * 10;

  return (
    <div style={{ padding: 20, flex: 1, minWidth: 0 }}>
      {/* Summary stats */}
      <div
        style={{
          display: "flex",
          gap: 24,
          marginBottom: 24,
          flexWrap: "wrap",
        }}
      >
        <StatCard label="p50 Latency" value={`${Math.round(summary.p50)} ms`} />
        <StatCard label="p95 Latency" value={`${Math.round(summary.p95)} ms`} />
        <StatCard
          label="Avg Throughput"
          value={`${summary.avgThroughput.toFixed(1)} rps`}
        />
        <StatCard label="Tick Size" value={`${tickMs.toFixed(0)} ms`} />
      </div>

      <ChartWrapper title="Utilization (%)">
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="timeSec" type="number" domain={xDomain} tick={{ fontSize: 11 }} interval="preserveStartEnd" tickFormatter={(v: number) => formatTime(v, useMinutes)} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <MarkerLines markers={markers} />
            <Line type="monotone" dataKey="serverUtil" name="Server" stroke={SERVER_COLOR} dot={false} strokeWidth={1.5} isAnimationActive={false} />
            {hasDb && <Line type="monotone" dataKey="dbUtil" name="DB" stroke={DB_COLOR} dot={false} strokeWidth={1.5} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </ChartWrapper>

      <ChartWrapper title="Queue Length">
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="timeSec" type="number" domain={xDomain} tick={{ fontSize: 11 }} interval="preserveStartEnd" tickFormatter={(v: number) => formatTime(v, useMinutes)} />
            <YAxis domain={[0, queueCeil]} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <MarkerLines markers={markers} />
            <Line type="monotone" dataKey="serverQueue" name="Server" stroke={SERVER_COLOR} dot={false} strokeWidth={1.5} isAnimationActive={false} />
            {hasDb && <Line type="monotone" dataKey="dbQueue" name="DB" stroke={DB_COLOR} dot={false} strokeWidth={1.5} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </ChartWrapper>

      <ChartWrapper title="Throughput (rps)">
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="timeSec" type="number" domain={xDomain} tick={{ fontSize: 11 }} interval="preserveStartEnd" tickFormatter={(v: number) => formatTime(v, useMinutes)} />
            <YAxis domain={[0, throughputCeil]} tick={{ fontSize: 11 }} />
            <Tooltip />
            <MarkerLines markers={markers} />
            <Line type="monotone" dataKey="throughputRps" name="Throughput" stroke="#dc2626" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartWrapper>

      <ChartWrapper title="Latency Distribution">
        <div style={{ fontSize: 13, color: "#6b7280", padding: "12px 0" }}>
          <div>p50: <strong>{Math.round(summary.p50)} ms</strong></div>
          <div>p95: <strong>{Math.round(summary.p95)} ms</strong></div>
        </div>
      </ChartWrapper>
    </div>
  );
}

const StatCard = memo(function StatCard({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <div
      style={{
        background: "#f9fafb",
        border: "1px solid #e5e7eb",
        borderRadius: 8,
        padding: "10px 16px",
        minWidth: 120,
      }}
    >
      <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, fontFamily: "monospace" }}>{value}</div>
    </div>
  );
});
