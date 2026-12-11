// Pure functions that turn mart_device_health_daily rows into what the dashboard shows.
import type { DeviceHealthDay } from "./api";

export type HealthStatus = "healthy" | "degraded" | "critical" | "silent";

/** Completeness thresholds for a single day, in percent. */
export const HEALTHY_MIN_PCT = 99;
export const DEGRADED_MIN_PCT = 90;

/** Status of one device-day: silent if nothing arrived, otherwise by completeness. */
export function dayStatus(day: DeviceHealthDay): HealthStatus {
  if (day.receivedReadings === 0) return "silent";
  const pct = day.completenessPct ?? 0;
  if (pct >= HEALTHY_MIN_PCT) return "healthy";
  if (pct >= DEGRADED_MIN_PCT) return "degraded";
  return "critical";
}

const SEVERITY: Record<HealthStatus, number> = { healthy: 0, degraded: 1, critical: 2, silent: 3 };

export function worseStatus(a: HealthStatus, b: HealthStatus): HealthStatus {
  return SEVERITY[b] > SEVERITY[a] ? b : a;
}

export interface DeviceRollup {
  deviceId: string;
  /** Worst day in the range decides the status, so a single bad day is not averaged away. */
  status: HealthStatus;
  worstDay: DeviceHealthDay;
  receivedReadings: number;
  expectedReadings: number;
  completenessPct: number | null;
  longestGapMinutes: number | null;
  anomalyCount: number;
  flaggedReadings: number;
  days: DeviceHealthDay[];
}

function pct(received: number, expected: number): number | null {
  return expected > 0 ? Math.round((10000 * received) / expected) / 100 : null;
}

function isWorse(candidate: DeviceHealthDay, current: DeviceHealthDay): boolean {
  const a = dayStatus(candidate);
  const b = dayStatus(current);
  if (a !== b) return SEVERITY[a] > SEVERITY[b];
  return (candidate.completenessPct ?? 0) < (current.completenessPct ?? 0);
}

export function rollupByDevice(rows: DeviceHealthDay[]): DeviceRollup[] {
  const byDevice = new Map<string, DeviceHealthDay[]>();
  for (const row of rows) {
    const days = byDevice.get(row.deviceId) ?? [];
    days.push(row);
    byDevice.set(row.deviceId, days);
  }

  const rollups: DeviceRollup[] = [];
  for (const [deviceId, unsorted] of byDevice) {
    const days = [...unsorted].sort((a, b) => a.reportDate.localeCompare(b.reportDate));
    let worstDay = days[0]!;
    let received = 0;
    let expected = 0;
    let longestGap: number | null = null;
    let anomalies = 0;
    let flagged = 0;
    for (const day of days) {
      if (isWorse(day, worstDay)) worstDay = day;
      received += day.receivedReadings;
      expected += day.expectedReadings;
      anomalies += day.anomalyCount;
      flagged += day.flaggedReadings;
      if (day.longestGapMinutes !== null) {
        longestGap = Math.max(longestGap ?? 0, day.longestGapMinutes);
      }
    }
    rollups.push({
      deviceId,
      status: dayStatus(worstDay),
      worstDay,
      receivedReadings: received,
      expectedReadings: expected,
      completenessPct: pct(received, expected),
      longestGapMinutes: longestGap,
      anomalyCount: anomalies,
      flaggedReadings: flagged,
      days,
    });
  }

  // Most urgent first, then by id so the order is stable.
  return rollups.sort(
    (a, b) => SEVERITY[b.status] - SEVERITY[a.status] || a.deviceId.localeCompare(b.deviceId),
  );
}

export interface FleetSummary {
  devicesReporting: number;
  devicesTotal: number;
  completenessPct: number | null;
  anomalyCount: number;
  needAttention: number;
}

/** Headline numbers. Completeness and attention count only devices that sent anything. */
export function summarize(rollups: DeviceRollup[]): FleetSummary {
  const reporting = rollups.filter((r) => r.receivedReadings > 0);
  const received = reporting.reduce((sum, r) => sum + r.receivedReadings, 0);
  const expected = reporting.reduce((sum, r) => sum + r.expectedReadings, 0);
  return {
    devicesReporting: reporting.length,
    devicesTotal: rollups.length,
    completenessPct: pct(received, expected),
    anomalyCount: rollups.reduce((sum, r) => sum + r.anomalyCount, 0),
    needAttention: reporting.filter((r) => r.status !== "healthy").length,
  };
}

export function latestDate(rows: DeviceHealthDay[]): string | null {
  return rows.reduce<string | null>(
    (latest, r) => (latest === null || r.reportDate > latest ? r.reportDate : latest),
    null,
  );
}
