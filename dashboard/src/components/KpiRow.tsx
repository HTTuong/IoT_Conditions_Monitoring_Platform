import type { FleetSummary } from "../health";
import { formatInt, formatPct } from "../format";

export function KpiRow({ summary }: { summary: FleetSummary }) {
  const tiles = [
    {
      label: "Devices reporting",
      value: formatInt(summary.devicesReporting),
      note: `of ${formatInt(summary.devicesTotal)} with history`,
    },
    {
      label: "Completeness",
      value: formatPct(summary.completenessPct),
      note: "received / expected, reporting devices",
    },
    { label: "Need attention", value: formatInt(summary.needAttention), note: "a day below 99 %" },
    { label: "Anomalies", value: formatInt(summary.anomalyCount), note: "readings above threshold" },
  ];
  return (
    <section className="kpi-row" aria-label="Summary">
      {tiles.map((t) => (
        <div className="kpi" key={t.label}>
          <div className="kpi-label">{t.label}</div>
          <div className="kpi-value">{t.value}</div>
          <div className="kpi-note">{t.note}</div>
        </div>
      ))}
    </section>
  );
}
