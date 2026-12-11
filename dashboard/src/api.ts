// Types and fetchers for the backend's /analytics endpoints (services/backend/app/routers/analytics.py).

/** As the API sends it: Pydantic serialises Decimal columns as strings. */
interface DeviceHealthDayJson {
  device_id: string;
  report_date: string;
  expected_readings: number;
  received_readings: number;
  completeness_pct: string | null;
  flagged_readings: number;
  anomaly_count: number;
  longest_gap_minutes: string | null;
}

/** One row of the dbt model mart_device_health_daily. */
export interface DeviceHealthDay {
  deviceId: string;
  reportDate: string; // YYYY-MM-DD, UTC day
  expectedReadings: number;
  receivedReadings: number;
  completenessPct: number | null;
  flaggedReadings: number;
  anomalyCount: number;
  longestGapMinutes: number | null;
}

const toNumber = (value: string | null): number | null => (value === null ? null : Number(value));

export function parseHealthDay(row: DeviceHealthDayJson): DeviceHealthDay {
  return {
    deviceId: row.device_id,
    reportDate: row.report_date,
    expectedReadings: row.expected_readings,
    receivedReadings: row.received_readings,
    completenessPct: toNumber(row.completeness_pct),
    flaggedReadings: row.flagged_readings,
    anomalyCount: row.anomaly_count,
    longestGapMinutes: toNumber(row.longest_gap_minutes),
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The last `days` UTC days up to the latest day in the data. */
export async function fetchDeviceHealth(days: number, signal?: AbortSignal): Promise<DeviceHealthDay[]> {
  const params = new URLSearchParams({ days: String(days) });
  const response = await fetch(`/analytics/device-health?${params.toString()}`, { signal });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // keep the status text
    }
    throw new ApiError(detail, response.status);
  }
  const rows = (await response.json()) as DeviceHealthDayJson[];
  return rows.map(parseHealthDay);
}
