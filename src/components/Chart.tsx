import { useState } from 'react';

export interface Point {
  x: string; // label (e.g. date)
  y: number;
  note?: string;
}

/** Single-series line chart with tap/hover tooltip. Title outside names the series. */
export function LineChart({ points, unit = '', height = 150, ariaLabel }: { points: Point[]; unit?: string; height?: number; ariaLabel: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return null;
  const W = 320;
  const H = height;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  // "Nice" tick step (1, 2, 2.5 or 5 × 10^n) giving about 3 gridlines.
  const raw = (max - min) / 2;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 1000; t += step) ticks.push(Math.round(t * 1000) / 1000);
  const span = hi - lo;
  min = lo - span * 0.06;
  max = hi + span * 0.06;
  const x = (i: number) => (points.length === 1 ? (padL + W - padR) / 2 : padL + (i / (points.length - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ');
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString());
  const a = active ?? points.length - 1;

  const onMove = (clientX: number, rect: DOMRect) => {
    const rel = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 0; i < points.length; i++) if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i;
    setActive(best);
  };

  return (
    <div className="chart">
      <div className="chart-tip">
        <b>{fmt(points[a].y)}{unit}</b> <span>{points[a].x}</span>
        {points[a].note && <em>{points[a].note}</em>}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="chart-axis">{fmt(t)}</text>
          </g>
        ))}
        <text x={padL} y={H - 6} className="chart-axis">{points[0].x}</text>
        {points.length > 1 && <text x={W - padR} y={H - 6} textAnchor="end" className="chart-axis">{points[points.length - 1].x}</text>}
        <path d={d} className="chart-line" />
        {active !== null && <line x1={x(a)} x2={x(a)} y1={padT} y2={H - padB} className="chart-cross" />}
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.y)} r={i === a ? 5 : 4} className={`chart-dot ${i === a ? 'on' : ''}`} />
        ))}
      </svg>
    </div>
  );
}

/** Vertical bars with rounded tops anchored to the baseline, tap for value. */
export function BarChart({ bars, max, target, unit = '', ariaLabel }: { bars: { label: string; value: number }[]; max?: number; target?: number; unit?: string; ariaLabel: string }) {
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(max ?? 0, target ?? 0, ...bars.map((b) => b.value), 1);
  const a = active ?? bars.length - 1;
  return (
    <div className="chart">
      <div className="chart-tip">
        <b>{bars[a]?.value}{unit}</b> <span>{bars[a]?.label}</span>
      </div>
      <div className="bars" role="img" aria-label={ariaLabel}>
        {target !== undefined && <div className="bars-target" style={{ bottom: `calc(${(target / top) * 100}% * 0.82 + 18px)` }} />}
        {bars.map((b, i) => (
          <button key={i} className={`bars-col ${i === a ? 'on' : ''}`} onClick={() => setActive(i)} aria-label={`${b.label}: ${b.value}${unit}`}>
            <div className="bars-track">
              <div className="bars-fill" style={{ height: `${(b.value / top) * 100}%` }} />
            </div>
            <small>{bars.length > 6 && i % 2 === 1 && i !== bars.length - 1 ? '\u00a0' : b.label}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
