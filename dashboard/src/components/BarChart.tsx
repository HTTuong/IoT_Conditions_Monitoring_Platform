import { useState } from "react";

export interface Bar {
  key: string;
  label: string; // x-axis label
  value: number | null;
  detail: string; // tooltip line under the value
}

interface Props {
  title: string;
  bars: Bar[];
  formatValue: (value: number) => string;
  /** Upper end of the y-axis; defaults to a rounded-up maximum of the data. */
  yMax?: number;
  /** Optional dashed reference line, e.g. the 99 % healthy threshold. */
  reference?: { value: number; label: string };
}

const W = 640;
const H = 200;
const M = { top: 12, right: 8, bottom: 24, left: 44 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;
const MAX_BAR_W = 28;
const GAP = 2;

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

/** Bar with a 4px rounded data end and a square end on the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  const base = y + h;
  return [
    `M${x},${base}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + w - r}`,
    `Q${x + w},${y} ${x + w},${y + r}`,
    `V${base}`,
    "Z",
  ].join(" ");
}

export function BarChart({ title, bars, formatValue, yMax, reference }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const dataMax = Math.max(0, ...bars.map((b) => b.value ?? 0));
  const top = yMax !== undefined ? Math.max(yMax, dataMax) : niceMax(dataMax);
  const y = (v: number) => M.top + PLOT_H - (v / top) * PLOT_H;
  const band = PLOT_W / Math.max(bars.length, 1);
  const barW = Math.min(MAX_BAR_W, band - GAP);
  const labelEvery = Math.ceil(bars.length / 10);
  const ticks = [0, top / 2, top];
  const activeBar = active === null ? null : bars[active];

  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      <div className="chart-body">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
                {formatValue(t)}
              </text>
            </g>
          ))}
          {reference && (
            <g>
              <line
                className="reference"
                x1={M.left}
                x2={W - M.right}
                y1={y(reference.value)}
                y2={y(reference.value)}
              />
              <text className="tick" x={W - M.right} y={y(reference.value)} dy="-0.4em" textAnchor="end">
                {reference.label}
              </text>
            </g>
          )}
          {bars.map((b, i) => {
            const x = M.left + i * band + (band - barW) / 2;
            const value = b.value ?? 0;
            const h = (value / top) * PLOT_H;
            return (
              <g key={b.key}>
                {h > 0 && (
                  <path
                    className={`bar${active === i ? " bar-active" : ""}`}
                    d={barPath(x, y(value), barW, h)}
                  />
                )}
                {i % labelEvery === 0 && (
                  <text className="tick" x={x + barW / 2} y={H - 6} textAnchor="middle">
                    {b.label}
                  </text>
                )}
                {/* The hit target is the whole column, wider and taller than the bar. */}
                <rect
                  className="hit"
                  x={M.left + i * band}
                  y={M.top}
                  width={band}
                  height={PLOT_H}
                  tabIndex={0}
                  aria-label={`${b.label}: ${b.value === null ? "no data" : formatValue(b.value)}. ${b.detail}`}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
          <line className="baseline" x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} />
        </svg>
        {activeBar && active !== null && (
          <div
            className="tooltip"
            role="status"
            style={{
              left: `${((M.left + (active + 0.5) * band) / W) * 100}%`,
              top: `${(y(activeBar.value ?? 0) / H) * 100}%`,
            }}
          >
            <strong>{activeBar.value === null ? "no data" : formatValue(activeBar.value)}</strong>
            <span>{activeBar.label}</span>
            <span>{activeBar.detail}</span>
          </div>
        )}
      </div>
    </figure>
  );
}
