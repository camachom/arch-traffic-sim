import type { ReactNode } from "react";
import { useCallback } from "react";
import type { SimConfig } from "../sim/types";

type Props = {
  config: SimConfig;
  onChange: (config: SimConfig) => void;
  activePreset: string | null;
  onPresetChange: (presetKey: string) => void;
};

function SliderInput({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}): ReactNode {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13, fontWeight: 500 }}>
        <span>{label}</span>
        <span style={{ fontFamily: "monospace", color: "#6366f1" }}>{value}</span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%" }}
      />
    </div>
  );
}

export function ConfigPanel({ config, onChange, activePreset, onPresetChange }: Props): ReactNode {
  const updateNode = useCallback(
    (nodeId: string, field: "concurrency" | "serviceTimeMs", value: number) => {
      onChange({
        ...config,
        nodes: config.nodes.map((n) =>
          n.id === nodeId
            ? field === "concurrency"
              ? { ...n, concurrency: value }
              : { ...n, serviceTimeMs: { kind: "fixed" as const, ms: value } }
            : n
        ),
      });
    },
    [config, onChange]
  );

  const server = config.nodes.find((n) => n.id === "server");
  const db = config.nodes.find((n) => n.id === "db");

  return (
    <div style={{ padding: 20, minWidth: 280, maxWidth: 320 }}>
      <h2 style={{ margin: "0 0 16px", fontSize: 18 }}>Configuration</h2>

      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 500 }}>Preset</label>
        <select
          value={activePreset ?? ""}
          onChange={(e) => {
            onPresetChange(e.target.value);
          }}
          style={{
            width: "100%",
            padding: "6px 8px",
            marginTop: 4,
            borderRadius: 6,
            border: "1px solid #d1d5db",
            fontSize: 13,
          }}
        >
          <option value="" disabled>
            Load preset…
          </option>
          <option value="balanced">Balanced</option>
          <option value="serverBottleneck">Server Bottleneck</option>
          <option value="dbBottleneck">DB Bottleneck</option>
        </select>
      </div>

      <SliderInput
        label="Requests per second"
        value={config.rps}
        min={1}
        max={500}
        step={1}
        onChange={(v) => onChange({ ...config, rps: v })}
      />

      {server && (
        <>
          <h3 style={{ fontSize: 14, margin: "16px 0 8px", color: "#2563eb" }}>
            Server
          </h3>
          <SliderInput
            label="Concurrency"
            value={server.concurrency}
            min={1}
            max={100}
            step={1}
            onChange={(v) => updateNode("server", "concurrency", v)}
          />
          <SliderInput
            label="Service time (ms)"
            value={server.serviceTimeMs.ms}
            min={1}
            max={500}
            step={1}
            onChange={(v) => updateNode("server", "serviceTimeMs", v)}
          />
        </>
      )}

      {db && (
        <>
          <h3 style={{ fontSize: 14, margin: "16px 0 8px", color: "#16a34a" }}>
            Database
          </h3>
          <SliderInput
            label="Concurrency"
            value={db.concurrency}
            min={1}
            max={100}
            step={1}
            onChange={(v) => updateNode("db", "concurrency", v)}
          />
          <SliderInput
            label="Service time (ms)"
            value={db.serviceTimeMs.ms}
            min={1}
            max={500}
            step={1}
            onChange={(v) => updateNode("db", "serviceTimeMs", v)}
          />
        </>
      )}
    </div>
  );
}
