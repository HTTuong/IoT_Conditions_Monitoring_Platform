import { useEffect, useMemo, useState } from "react";
import { ApiError, fetchDeviceHealth, type DeviceHealthDay } from "./api";
import { latestDate, rollupByDevice, summarize } from "./health";
import { formatDay } from "./format";
import { KpiRow } from "./components/KpiRow";
import { DeviceTable } from "./components/DeviceTable";
import { DeviceDetail } from "./components/DeviceDetail";

const RANGES = [7, 14, 30] as const;
type RangeDays = (typeof RANGES)[number];

type Load =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; rows: DeviceHealthDay[] };

export function App() {
  const [rangeDays, setRangeDays] = useState<RangeDays>(7);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [hideSilent, setHideSilent] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ state: "loading" });
    fetchDeviceHealth(rangeDays, controller.signal)
      .then((rows) => setLoad({ state: "ready", rows }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : "Could not reach the API.";
        setLoad({ state: "error", message });
      });
    return () => controller.abort();
  }, [rangeDays]);

  const allRollups = useMemo(
    () => (load.state === "ready" ? rollupByDevice(load.rows) : []),
    [load],
  );
  const summary = useMemo(() => summarize(allRollups), [allRollups]);
  const visible = hideSilent ? allRollups.filter((r) => r.receivedReadings > 0) : allRollups;
  const selected = visible.find((r) => r.deviceId === selectedId) ?? visible[0] ?? null;
  const hiddenCount = allRollups.length - visible.length;
  const latest = load.state === "ready" ? latestDate(load.rows) : null;

  return (
    <main className="page">
      <header className="header">
        <div>
          <h1>Device health</h1>
          <p className="subtitle">
            Daily readings received vs expected (one every 5 s), gaps and anomalies. Source: dbt
            model <code>mart_device_health_daily</code>, UTC days
            {latest && ` up to ${formatDay(latest)}`}.
          </p>
        </div>
      </header>

      <div className="filters" role="group" aria-label="Filters">
        <div className="segmented" role="radiogroup" aria-label="Date range">
          {RANGES.map((days) => (
            <button
              key={days}
              type="button"
              role="radio"
              aria-checked={rangeDays === days}
              className={rangeDays === days ? "active" : undefined}
              onClick={() => setRangeDays(days)}
            >
              Last {days} days
            </button>
          ))}
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={hideSilent}
            onChange={(e) => setHideSilent(e.target.checked)}
          />
          Hide devices with no readings in range
          {hideSilent && hiddenCount > 0 && ` (${hiddenCount} hidden)`}
        </label>
      </div>

      {load.state === "loading" && <p className="empty">Loading…</p>}
      {load.state === "error" && (
        <p className="error" role="alert">
          {load.message}
        </p>
      )}
      {load.state === "ready" && (
        <>
          <KpiRow summary={summary} />
          <DeviceTable
            rollups={visible}
            selectedId={selected?.deviceId ?? null}
            onSelect={setSelectedId}
          />
          {selected && <DeviceDetail rollup={selected} />}
        </>
      )}
    </main>
  );
}
