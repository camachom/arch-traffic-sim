import type { ReactNode } from "react";

export type PlayState = "playing" | "paused";

type Props = {
  playState: PlayState;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
};

const btnStyle = {
  fontSize: 12,
  padding: "4px 12px",
  borderRadius: 6,
  border: "1px solid #d1d5db",
  cursor: "pointer",
  background: "#fff",
} as const;

export function TransportControls({ playState, onPlay, onPause, onReset }: Props): ReactNode {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {playState === "paused" ? (
        <button onClick={onPlay} style={{ ...btnStyle, background: "#ecfdf5" }}>Play</button>
      ) : (
        <button onClick={onPause} style={{ ...btnStyle, background: "#fef3c7" }}>Pause</button>
      )}
      <button onClick={onReset} style={btnStyle}>Reset</button>
    </div>
  );
}
