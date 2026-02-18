import { describe, expect, test } from "bun:test";
import { createStepper } from "../sim/stepper";
import type { LiveSimConfig } from "../sim/types";

function makeConfig(overrides: Partial<LiveSimConfig> = {}): LiveSimConfig {
  return {
    tickMs: 150,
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
    ...overrides,
  };
}

describe("stepper", () => {
  test("tick produces valid snapshots with correct timeMs", () => {
    const stepper = createStepper(makeConfig());
    const s0 = stepper.tick();
    expect(s0.timeMs).toBe(0);
    expect(s0.nodes["server"]).toBeDefined();
    expect(s0.nodes["db"]).toBeDefined();

    const s1 = stepper.tick();
    expect(s1.timeMs).toBe(150);

    const s2 = stepper.tick();
    expect(s2.timeMs).toBe(300);
  });

  test("tick generates arrivals and processes requests", () => {
    const stepper = createStepper(makeConfig({ rps: 100, tickMs: 100 }));

    // Run enough ticks for requests to complete through the pipeline
    for (let i = 0; i < 20; i++) {
      stepper.tick();
    }

    const samples = stepper.getLatencySamples();
    expect(samples.length).toBeGreaterThan(0);
  });

  test("updateConfig changes behavior mid-stream", () => {
    const stepper = createStepper(
      makeConfig({
        rps: 10,
        tickMs: 50,
        nodes: [
          { id: "server", kind: "service", concurrency: 100, serviceTimeMs: { kind: "fixed", ms: 10 } },
        ],
      }),
    );

    // Run 20 ticks at low RPS
    for (let i = 0; i < 20; i++) {
      stepper.tick();
    }

    const marker = stepper.updateConfig({
      rps: 500,
      nodes: [
        { id: "server", kind: "service", concurrency: 2, serviceTimeMs: { kind: "fixed", ms: 50 } },
      ],
    });

    expect(marker.timeMs).toBe(20 * 50);
    expect(marker.label).toContain("rps");
    expect(marker.label).toContain("500");

    // Run more ticks — queue should grow with the overload
    let lastSnapshot;
    for (let i = 0; i < 40; i++) {
      lastSnapshot = stepper.tick();
    }

    expect(lastSnapshot!.nodes["server"].queueLen).toBeGreaterThan(0);
  });

  test("reset zeroes all state", () => {
    const stepper = createStepper(makeConfig({ rps: 100 }));

    for (let i = 0; i < 50; i++) {
      stepper.tick();
    }
    expect(stepper.getLatencySamples().length).toBeGreaterThan(0);

    stepper.reset(makeConfig({ rps: 10 }));
    expect(stepper.getLatencySamples().length).toBe(0);

    const s0 = stepper.tick();
    expect(s0.timeMs).toBe(0);
  });
});
