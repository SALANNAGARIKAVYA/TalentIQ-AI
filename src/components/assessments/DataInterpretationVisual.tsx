import { useState } from 'react';
import { BarChart3, Table as TableIcon } from 'lucide-react';
import { DataInterpretationVisual as DataInterpretationVisualType } from '../../types';

interface DataInterpretationVisualProps {
  visual: DataInterpretationVisualType;
}

const CHART_COLORS = [
  '#4338ca', // indigo-700
  '#0f766e', // teal-700
  '#b45309', // amber-700
  '#be123c', // rose-700
  '#1d4ed8', // blue-700
  '#6d28d9', // violet-700
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x,
    start.y,
    'A',
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x,
    end.y,
    'Z',
  ].join(' ');
}

export function DataInterpretationVisual({ visual }: DataInterpretationVisualProps) {
  const hasChartData =
    visual.chartType !== 'table' &&
    visual.categories.length > 0 &&
    visual.series.length > 0;
  const [viewMode, setViewMode] = useState<'chart' | 'table'>(
    hasChartData ? 'chart' : 'table',
  );

  const renderBarChart = () => {
    const categories = visual.categories;
    const series = visual.series;
    const allValues = series.flatMap((s) => s.values);
    const maxVal = Math.max(1, ...allValues, 0);
    const width = 620;
    const height = 250;
    const padLeft = 52;
    const padRight = 20;
    const padTop = 22;
    const padBottom = 46;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const groupW = plotW / Math.max(1, categories.length);
    const barW = Math.max(8, Math.min(28, (groupW * 0.72) / Math.max(1, series.length)));

    return (
      <div className="space-y-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${visual.title} bar chart`}
          className="w-full max-w-2xl h-auto overflow-visible"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + plotH * (1 - ratio);
            const tickVal = Math.round(maxVal * ratio * 10) / 10;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {categories.map((cat, cIdx) => {
            const groupCenterX = padLeft + groupW * cIdx + groupW / 2;
            const totalBarsW = series.length * barW + (series.length - 1) * 3;
            const startX = groupCenterX - totalBarsW / 2;
            return (
              <g key={`${cat}-${cIdx}`}>
                {series.map((s, sIdx) => {
                  const val = Math.max(0, s.values[cIdx] ?? 0);
                  const barH = (val / maxVal) * plotH;
                  const x = startX + sIdx * (barW + 3);
                  const y = padTop + plotH - barH;
                  const color = CHART_COLORS[sIdx % CHART_COLORS.length];
                  return (
                    <g key={`${s.name}-${sIdx}`}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={Math.max(2, barH)}
                        rx={3}
                        fill={color}
                      />
                      <text
                        x={x + barW / 2}
                        y={Math.max(12, y - 4)}
                        textAnchor="middle"
                        className="fill-slate-700 text-[9px] font-mono tabular-nums"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={groupCenterX}
                  y={height - padBottom + 16}
                  textAnchor="middle"
                  className="fill-slate-700 text-[10px] font-medium"
                >
                  {cat.length > 14 ? `${cat.slice(0, 12)}..` : cat}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          {series.map((s, idx) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                aria-hidden="true"
              />
              <span>{s.name}</span>
            </span>
          ))}
        </div>
      </div>
    );
  };

  const renderLineChart = () => {
    const categories = visual.categories;
    const series = visual.series;
    const allValues = series.flatMap((s) => s.values);
    const minVal = Math.min(0, ...allValues);
    const maxVal = Math.max(1, ...allValues);
    const span = Math.max(1, maxVal - minVal);
    const width = 620;
    const height = 250;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 22;
    const padBottom = 44;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const xStep = categories.length > 1 ? plotW / (categories.length - 1) : plotW;

    return (
      <div className="space-y-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${visual.title} line chart`}
          className="w-full max-w-2xl h-auto overflow-visible"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + plotH * (1 - ratio);
            const tickVal = Math.round((minVal + span * ratio) * 10) / 10;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {tickVal}
                </text>
              </g>
            );
          })}

          {series.map((s, sIdx) => {
            const color = CHART_COLORS[sIdx % CHART_COLORS.length];
            const pts = categories.map((_cat, cIdx) => {
              const x =
                categories.length === 1
                  ? padLeft + plotW / 2
                  : padLeft + cIdx * xStep;
              const val = s.values[cIdx] ?? 0;
              const y = padTop + plotH - ((val - minVal) / span) * plotH;
              return { x, y, val };
            });
            const polylinePoints = pts.map((p) => `${p.x},${p.y}`).join(' ');
            return (
              <g key={`${s.name}-${sIdx}`}>
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth={2.5}
                  points={polylinePoints}
                />
                {pts.map((pt, pIdx) => (
                  <g key={pIdx}>
                    <circle cx={pt.x} cy={pt.y} r={4} fill="#ffffff" stroke={color} strokeWidth={2} />
                    <text
                      x={pt.x}
                      y={pt.y - 8}
                      textAnchor="middle"
                      className="fill-slate-800 text-[9px] font-mono tabular-nums"
                    >
                      {pt.val}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}

          {categories.map((cat, cIdx) => {
            const x =
              categories.length === 1
                ? padLeft + plotW / 2
                : padLeft + cIdx * xStep;
            return (
              <text
                key={`${cat}-${cIdx}`}
                x={x}
                y={height - padBottom + 18}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-medium"
              >
                {cat.length > 14 ? `${cat.slice(0, 12)}..` : cat}
              </text>
            );
          })}
        </svg>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          {series.map((s, idx) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                aria-hidden="true"
              />
              <span>{s.name}</span>
            </span>
          ))}
        </div>
      </div>
    );
  };

  const renderPieChart = () => {
    const firstSeries = visual.series[0];
    if (!firstSeries) return null;
    const total = Math.max(
      1,
      firstSeries.values.reduce((acc, v) => acc + Math.max(0, v), 0),
    );
    let currentAngle = 0;

    return (
      <div className="flex flex-col sm:flex-row sm:items-center gap-6">
        <svg
          viewBox="0 0 220 220"
          role="img"
          aria-label={`${visual.title} pie chart`}
          className="h-52 w-52 shrink-0"
        >
          {visual.categories.map((cat, idx) => {
            const val = Math.max(0, firstSeries.values[idx] ?? 0);
            const sliceDeg = (val / total) * 360;
            const safeSlice = sliceDeg >= 359.9 ? 359.5 : sliceDeg;
            const path = describePieSlice(
              110,
              110,
              92,
              currentAngle,
              currentAngle + safeSlice,
            );
            currentAngle += sliceDeg;
            return (
              <path
                key={`${cat}-${idx}`}
                d={path}
                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                stroke="#ffffff"
                strokeWidth={2}
              />
            );
          })}
        </svg>

        <ul className="space-y-2 text-xs text-slate-700">
          {visual.categories.map((cat, idx) => {
            const val = firstSeries.values[idx] ?? 0;
            const pct = Math.round((Math.max(0, val) / total) * 1000) / 10;
            return (
              <li key={`${cat}-${idx}`} className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-xs shrink-0"
                  style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                  aria-hidden="true"
                />
                <span className="font-medium text-slate-900">{cat}:</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {val}
                  {visual.unit ? ` ${visual.unit}` : ''} ({pct}%)
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">{visual.title}</p>
          {visual.unit && (
            <p className="text-xs text-slate-500">Unit: {visual.unit}</p>
          )}
        </div>

        {hasChartData && (
          <div
            className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 self-start"
            role="group"
            aria-label="Dataset visualization mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'chart'
                  ? 'bg-indigo-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chart</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-indigo-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        )}
      </div>

      {viewMode === 'chart' && hasChartData ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          {visual.chartType === 'bar' && renderBarChart()}
          {visual.chartType === 'line' && renderLineChart()}
          {visual.chartType === 'pie' && renderPieChart()}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-100 text-slate-900">
              <tr>
                {visual.columns.map((col, idx) => (
                  <th key={`${col}-${idx}`} scope="col" className="px-3 py-2 font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visual.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/70">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3 py-2 ${
                        cIdx === 0
                          ? 'font-medium text-slate-900'
                          : 'font-mono tabular-nums text-slate-700'
                      }`}
                    >
                      {String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {visual.notes && (
        <p className="text-xs text-slate-600">Note: {visual.notes}</p>
      )}
    </div>
  );
}
