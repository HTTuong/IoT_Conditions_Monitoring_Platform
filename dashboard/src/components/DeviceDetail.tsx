import type { DeviceRollup } from "../health";
import { dayStatus, HEALTHY_MIN_PCT } from "../health";
import { formatDay, formatGap, formatInt, formatPct } from "../format";
import { BarChart } from "./BarChart";
import { StatusBadge } from "./StatusBadge";

export function DeviceDetail({ rollup }: { rollup: DeviceRollup }) {
  const { days } = rollup;
  return (
    <section className="detail" aria-labelledby="detail-title">
      <h2 id="detail-title">
        {rollup.deviceId} <StatusBadge status={rollup.status} />
      </h2>
      {/* Two measures on different scales: two charts, never a second y-axis. */}
      <div className="charts">
        <BarChart
          title="Daily completeness (%)"
          yMax={100}
          reference={{ value: HEALTHY_MIN_PCT, label: `${HEALTHY_MIN_PCT} % healthy` }}
          formatValue={(v) => `${Number.isInteger(v) ? v : v.toFixed(2)} %`}
          bars={days.map((d) => ({
            key: d.reportDate,
            label: formatDay(d.reportDate),
            value: d.completenessPct,
            detail: `${formatInt(d.receivedReadings)} of ${formatInt(d.expectedReadings)} readings · longest gap ${formatGap(d.longestGapMinutes)}`,
          }))}
        />
        <BarChart
          title="Daily anomalies (readings above threshold)"
          formatValue={(v) => formatInt(Math.round(v))}
          bars={days.map((d) => ({
            key: d.reportDate,
            label: formatDay(d.reportDate),
            value: d.anomalyCount,
            detail: `${formatInt(d.flaggedReadings)} flagged readings`,
          }))}
        />
      </div>
      <details>
        <summary>Show as table</summary>
        <table className="device-table compact" aria-label={`Daily health of ${rollup.deviceId}`}>
          <thead>
            <tr>
              <th scope="col">Day (UTC)</th>
              <th scope="col">Status</th>
              <th scope="col" className="num">Completeness</th>
              <th scope="col" className="num">Received / expected</th>
              <th scope="col" className="num">Longest gap</th>
              <th scope="col" className="num">Anomalies</th>
              <th scope="col" className="num">Flagged</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.reportDate}>
                <th scope="row">{d.reportDate}</th>
                <td>
                  <StatusBadge status={dayStatus(d)} />
                </td>
                <td className="num">{formatPct(d.completenessPct)}</td>
                <td className="num">
                  {formatInt(d.receivedReadings)} / {formatInt(d.expectedReadings)}
                </td>
                <td className="num">{formatGap(d.longestGapMinutes)}</td>
                <td className="num">{formatInt(d.anomalyCount)}</td>
                <td className="num">{formatInt(d.flaggedReadings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
