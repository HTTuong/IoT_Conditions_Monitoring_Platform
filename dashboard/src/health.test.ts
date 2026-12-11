import { describe, expect, it } from "vitest";
import type { DeviceHealthDay } from "./api";
import { dayStatus, latestDate, rollupByDevice, summarize } from "./health";

function day(overrides: Partial<DeviceHealthDay>): DeviceHealthDay {
  return {
    deviceId: "dev-1",
    reportDate: "2026-12-10",
    expectedReadings: 17280,
    receivedReadings: 17280,
    completenessPct: 100,
    flaggedReadings: 0,
    anomalyCount: 0,
    longestGapMinutes: 0.08,
    ...overrides,
  };
}

describe("dayStatus", () => {
  it.each([
    [100, 17280, "healthy"],
    [99, 17107, "healthy"],
    [98.99, 17105, "degraded"],
    [90, 15552, "degraded"],
    [87.5, 15120, "critical"],
  ] as const)("%s %% is %s", (completenessPct, receivedReadings, expected) => {
    expect(dayStatus(day({ completenessPct, receivedReadings }))).toBe(expected);
  });

  it("is silent when nothing arrived, whatever the expectation", () => {
    expect(dayStatus(day({ receivedReadings: 0, completenessPct: 0 }))).toBe("silent");
  });
});

describe("rollupByDevice", () => {
  it("takes the status from the worst day, not from the range average", () => {
    const [rollup] = rollupByDevice([
      day({ reportDate: "2026-12-09" }),
      day({ reportDate: "2026-12-10", receivedReadings: 15120, completenessPct: 87.5, longestGapMinutes: 180.08 }),
      day({ reportDate: "2026-12-11" }),
    ]);

    expect(rollup?.status).toBe("critical");
    expect(rollup?.worstDay.reportDate).toBe("2026-12-10");
    expect(rollup?.completenessPct).toBe(95.83); // 49680 / 51840
    expect(rollup?.longestGapMinutes).toBe(180.08);
  });

  it("puts the most urgent devices first", () => {
    const rollups = rollupByDevice([
      day({ deviceId: "a-ok" }),
      day({ deviceId: "b-silent", receivedReadings: 0, completenessPct: 0, longestGapMinutes: null }),
      day({ deviceId: "c-degraded", receivedReadings: 16000, completenessPct: 92.59 }),
    ]);

    expect(rollups.map((r) => r.deviceId)).toEqual(["b-silent", "c-degraded", "a-ok"]);
  });
});

describe("summarize", () => {
  it("ignores silent devices for completeness and attention", () => {
    const summary = summarize(
      rollupByDevice([
        day({ deviceId: "a", anomalyCount: 3 }),
        day({ deviceId: "b", receivedReadings: 15120, completenessPct: 87.5, anomalyCount: 2 }),
        day({ deviceId: "c", receivedReadings: 0, completenessPct: 0 }),
      ]),
    );

    expect(summary).toEqual({
      devicesReporting: 2,
      devicesTotal: 3,
      completenessPct: 93.75,
      anomalyCount: 5,
      needAttention: 1,
    });
  });
});

describe("dates", () => {
  it("finds the latest report date", () => {
    expect(latestDate([day({ reportDate: "2026-12-09" }), day({ reportDate: "2026-12-11" })])).toBe("2026-12-11");
    expect(latestDate([])).toBeNull();
  });
});
