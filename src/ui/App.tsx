import type { ReactNode } from "react";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import type { SimConfig, TickSnapshot, ConfigChangeMarker, LiveSimConfig } from "../sim/types";
import { createStepper } from "../sim/stepper";
import type { Stepper } from "../sim/stepper";
import { clamp } from "../sim/metrics";
import { PRESETS } from "../sim/presets";
import { computeWindowSummary } from "../sim/windowStats";
import { ConfigPanel } from "./ConfigPanel";
import { ChartsPanel } from "./ChartsPanel";
import { TransportControls } from "./TransportControls";
import type { PlayState } from "./TransportControls";

const TICK_INTERVAL_MS = 50;
const RENDER_EVERY_N_TICKS = 5; // flush to React at ~4 Hz (every 250ms)

function toLiveConfig(config: SimConfig): LiveSimConfig {
  const tickMs = clamp(config.durationMs / config.targetPoints, 10, 200);
  return {
    tickMs,
    rps: config.rps,
    nodes: config.nodes,
  };
}

export function App(): ReactNode {
  const [config, setConfig] = useState<SimConfig>({ ...PRESETS.balanced });
  const [showJson, setShowJson] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>("balanced");
  const [playState, setPlayState] = useState<PlayState>("playing");
  const [timeseries, setTimeseries] = useState<TickSnapshot[]>([]);
  const [markers, setMarkers] = useState<ConfigChangeMarker[]>([]);

  const stepperRef = useRef<Stepper>(createStepper(toLiveConfig(PRESETS.balanced)));

  const handleConfigChange = useCallback((newConfig: SimConfig) => {
    setConfig(newConfig);
    setActivePreset(null);
    const liveConfig = toLiveConfig(newConfig);
    const marker = stepperRef.current.updateConfig(liveConfig);
    setMarkers((prev) => [...prev, marker]);
  }, []);

  const handlePresetChange = useCallback((presetKey: string) => {
    const preset = PRESETS[presetKey];
    if (preset) {
      setActivePreset(presetKey);
      setConfig({ ...preset });
      const liveConfig = toLiveConfig(preset);
      stepperRef.current.reset(liveConfig);
      setTimeseries([]);
      setMarkers([]);
    }
  }, []);

  const handleReset = useCallback(() => {
    const liveConfig = toLiveConfig(config);
    stepperRef.current.reset(liveConfig);
    setTimeseries([]);
    setMarkers([]);
    setPlayState("playing");
  }, [config]);

  // Tick loop — sim ticks at 20 Hz, React state flushes at ~4 Hz
  useEffect(() => {
    if (playState !== "playing") return;

    let tickCount = 0;
    const pendingSnapshots: TickSnapshot[] = [];

    const id = setInterval(() => {
      const snapshot = stepperRef.current.tick();
      pendingSnapshots.push(snapshot);
      tickCount++;

      if (tickCount % RENDER_EVERY_N_TICKS !== 0) return;

      const batch = pendingSnapshots.splice(0);
      setTimeseries((prev) => prev.concat(batch));
    }, TICK_INTERVAL_MS);

    return () => clearInterval(id);
  }, [playState]);

  const lastNodeId = config.nodes[config.nodes.length - 1].id;
  const tickMs = stepperRef.current.getConfig().tickMs;

  const summary = useMemo(
    () =>
      computeWindowSummary(
        timeseries,
        tickMs,
        lastNodeId,
        stepperRef.current.getLatencySamples(),
      ),
    [timeseries, tickMs, lastNodeId],
  );

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", minHeight: "100vh", background: "#fff" }}>
      <header style={{ borderBottom: "1px solid #e5e7eb", padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
          Architecture Traffic Simulator
        </h1>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <TransportControls
            playState={playState}
            onPlay={() => setPlayState("playing")}
            onPause={() => setPlayState("paused")}
            onReset={handleReset}
          />
          <button
            onClick={() => setShowJson((v) => !v)}
            style={{
              fontSize: 12,
              padding: "4px 12px",
              borderRadius: 6,
              border: "1px solid #d1d5db",
              background: showJson ? "#f3f4f6" : "#fff",
              cursor: "pointer",
            }}
          >
            {showJson ? "Hide" : "Show"} JSON Config
          </button>
        </div>
      </header>

      <div style={{ display: "flex", minHeight: "calc(100vh - 53px)" }}>
        <div style={{ borderRight: "1px solid #e5e7eb", overflowY: "auto" }}>
          <ConfigPanel config={config} onChange={handleConfigChange} activePreset={activePreset} onPresetChange={handlePresetChange} />
        </div>

        <div style={{ flex: 1, overflowY: "auto", overflow: "hidden", minWidth: 0 }}>
          {showJson && (
            <div style={{ padding: "12px 20px", borderBottom: "1px solid #e5e7eb" }}>
              <textarea
                readOnly
                value={JSON.stringify(config, null, 2)}
                style={{
                  width: "100%",
                  height: 160,
                  fontFamily: "monospace",
                  fontSize: 12,
                  border: "1px solid #d1d5db",
                  borderRadius: 6,
                  padding: 8,
                  resize: "vertical",
                  background: "#f9fafb",
                }}
              />
            </div>
          )}
          <ChartsPanel
            timeseries={timeseries}
            tickMs={tickMs}
            nodes={config.nodes}
            markers={markers}
            summary={summary}
          />
        </div>
      </div>
    </div>
  );
}
