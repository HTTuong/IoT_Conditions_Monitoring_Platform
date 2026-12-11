import type { DeviceRollup } from "../health";
import { formatDay, formatGap, formatInt, formatPct } from "../format";
import { StatusBadge } from "./StatusBadge";

interface Props {
  rollups: DeviceRollup[];
  selectedId: string | null;
  onSelect: (deviceId: string) => void;
}

export function DeviceTable({ rollups, selectedId, onSelect }: Props) {
  if (rollups.length === 0) {
    return <p className="empty">No devices in this range.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="device-table" aria-label="Devices">
        <thead>
          <tr>
            <th scope="col">Device</th>
            <th scope="col">Status</th>
            <th scope="col" className="num">Completeness</th>
            <th scope="col" className="num">Received / expected</th>
            <th scope="col">Worst day</th>
            <th scope="col" className="num">Longest gap</th>
            <th scope="col" className="num">Anomalies</th>
            <th scope="col" className="num">Flagged</th>
          </tr>
        </thead>
        <tbody>
          {rollups.map((r) => (
            <tr
              key={r.deviceId}
              className={r.deviceId === selectedId ? "selected" : undefined}
              aria-selected={r.deviceId === selectedId}
            >
              <th scope="row">
                <button type="button" className="link" onClick={() => onSelect(r.deviceId)}>
                  {r.deviceId}
                </button>
              </th>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td className="num">{formatPct(r.completenessPct)}</td>
              <td className="num">
                {formatInt(r.receivedReadings)} / {formatInt(r.expectedReadings)}
              </td>
              <td>
                {formatDay(r.worstDay.reportDate)} · {formatPct(r.worstDay.completenessPct)}
              </td>
              <td className="num">{formatGap(r.longestGapMinutes)}</td>
              <td className="num">{formatInt(r.anomalyCount)}</td>
              <td className="num">{formatInt(r.flaggedReadings)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
