import { useMemo, useState } from 'react';
import {
  TIME_SLOTS,
  formatDisplayDate,
  formatMonthLabel,
  getMonthBounds,
} from '../utils/dateAndSlots';
import { ActivityIcon } from './Icons';

const SLOT_ORDER = new Map(TIME_SLOTS.map((slot, index) => [slot, index]));

const VIEW_WIDTH = 760;
const VIEW_HEIGHT = 290;
const PADDING = { top: 24, right: 24, bottom: 44, left: 52 };
const PLOT_WIDTH = VIEW_WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = VIEW_HEIGHT - PADDING.top - PADDING.bottom;

function sortChronologically(readings) {
  return [...readings].sort((a, b) => {
    if (a.reading_date !== b.reading_date) {
      return a.reading_date.localeCompare(b.reading_date);
    }
    return (SLOT_ORDER.get(a.time_slot) ?? 99) - (SLOT_ORDER.get(b.time_slot) ?? 99);
  });
}

function getDayNumber(dateStr) {
  return Number(dateStr.split('-')[2]);
}

function computeYScale(values) {
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const pad = Math.max(15, Math.round((maxVal - minVal) * 0.15));
  const yMin = Math.max(40, Math.floor((minVal - pad) / 10) * 10);
  const yMax = Math.min(600, Math.ceil((maxVal + pad) / 10) * 10);
  const safeMax = yMax <= yMin ? Math.min(600, yMin + 40) : yMax;
  const ticks = [];
  const steps = 4;
  for (let i = 0; i <= steps; i += 1) {
    ticks.push(Math.round(yMin + ((safeMax - yMin) * i) / steps));
  }
  return { yMin, yMax: safeMax, ticks };
}

/**
 * Lightweight, zero-dependency responsive SVG line chart plotting only the
 * authenticated user's actual readings for the selected calendar month.
 */
export default function MonthlyTrendChart({ readings, selectedDate }) {
  const [activePointId, setActivePointId] = useState(null);
  const monthBounds = useMemo(() => getMonthBounds(selectedDate), [selectedDate]);

  const chartData = useMemo(() => {
    const safeList = Array.isArray(readings) ? readings : [];
    if (safeList.length === 0) return null;

    const sorted = sortChronologically(safeList);
    const values = sorted.map((item) => Number(item.glucose_value));
    const { yMin, yMax, ticks } = computeYScale(values);
    const maxDay = Math.max(monthBounds.daysInMonth, 2);

    const toX = (dayFloat) =>
      PADDING.left + ((dayFloat - 1) / (maxDay - 1)) * PLOT_WIDTH;
    const toY = (val) =>
      PADDING.top + (1 - (val - yMin) / (yMax - yMin)) * PLOT_HEIGHT;

    const points = sorted.map((item) => {
      const day = getDayNumber(item.reading_date);
      // Slightly separate multiple meal slots on the same date so each dot remains selectable.
      const slotOffset = ((SLOT_ORDER.get(item.time_slot) ?? 0) - 1.5) * 0.12;
      const clampedDay = Math.max(1, Math.min(maxDay, day + slotOffset));
      return {
        ...item,
        x: toX(clampedDay),
        y: toY(Number(item.glucose_value)),
      };
    });

    const linePath = points
      .map((pt, index) => `${index === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
            PADDING.top + PLOT_HEIGHT
          ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(
            PADDING.top + PLOT_HEIGHT
          ).toFixed(1)} Z`
        : '';

    const rawDayTicks = [1, 8, 15, 22, monthBounds.daysInMonth];
    const xTicks = [...new Set(rawDayTicks)].map((day) => ({
      day,
      x: toX(day),
      label: `${day}`,
    }));

    return {
      points,
      linePath,
      areaPath,
      yTicks: ticks.map((value) => ({ value, y: toY(value) })),
      xTicks,
    };
  }, [readings, monthBounds.daysInMonth]);

  const activePoint =
    chartData?.points.find((pt) => pt.id === activePointId) || null;

  const monthLabel = formatMonthLabel(selectedDate);

  if (!chartData) {
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <ActivityIcon size={22} />
        </span>
        <h3>No readings for {monthLabel}</h3>
        <p>
          Log readings in {monthLabel} to visualize your monthly blood glucose
          trend. No placeholder values are generated.
        </p>
      </div>
    );
  }

  return (
    <div className="trend-chart-wrap">
      <div
        className="trend-tooltip-bar"
        aria-live="polite"
        aria-atomic="true"
      >
        {activePoint ? (
          <>
            <span className="trend-tooltip-value">
              {activePoint.glucose_value} mg/dL
            </span>
            <span className="trend-tooltip-meta">
              {activePoint.time_slot} &middot;{' '}
              {formatDisplayDate(activePoint.reading_date)}
            </span>
          </>
        ) : (
          <span className="trend-tooltip-hint">
            Hover, focus, or click any point to inspect its date, value, and
            time slot.
          </span>
        )}
      </div>

      <svg
        className="trend-chart-svg"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={`Monthly glucose trend line chart for ${monthLabel} showing ${chartData.points.length} reading(s).`}
        onMouseLeave={() => setActivePointId(null)}
      >
        <defs>
          <linearGradient id="sweetyAreaGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Y-axis gridlines and mg/dL labels */}
        {chartData.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={PADDING.left}
              y1={tick.y}
              x2={VIEW_WIDTH - PADDING.right}
              y2={tick.y}
              stroke="#e8e1f5"
              strokeDasharray="4 4"
            />
            <text
              x={PADDING.left - 10}
              y={tick.y + 4}
              textAnchor="end"
              className="chart-axis-label"
            >
              {tick.value}
            </text>
          </g>
        ))}

        {/* X-axis baseline and day ticks */}
        <line
          x1={PADDING.left}
          y1={PADDING.top + PLOT_HEIGHT}
          x2={VIEW_WIDTH - PADDING.right}
          y2={PADDING.top + PLOT_HEIGHT}
          stroke="#d4c8ec"
        />

        {chartData.xTicks.map((tick) => (
          <g key={tick.day}>
            <line
              x1={tick.x}
              y1={PADDING.top + PLOT_HEIGHT}
              x2={tick.x}
              y2={PADDING.top + PLOT_HEIGHT + 5}
              stroke="#d4c8ec"
            />
            <text
              x={tick.x}
              y={PADDING.top + PLOT_HEIGHT + 20}
              textAnchor="middle"
              className="chart-axis-label"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Axis captions */}
        <text
          x={PADDING.left + PLOT_WIDTH / 2}
          y={VIEW_HEIGHT - 6}
          textAnchor="middle"
          className="chart-axis-title"
        >
          Day of {monthLabel}
        </text>
        <text
          x={14}
          y={PADDING.top + PLOT_HEIGHT / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${PADDING.top + PLOT_HEIGHT / 2})`}
          className="chart-axis-title"
        >
          mg/dL
        </text>

        {/* Area fill and trend line */}
        {chartData.areaPath && (
          <path d={chartData.areaPath} fill="url(#sweetyAreaGradient)" />
        )}
        {chartData.points.length > 1 && (
          <path
            d={chartData.linePath}
            fill="none"
            stroke="#7c3aed"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Interactive data points with hover/focus/click tooltips */}
        {chartData.points.map((pt) => {
          const isActive = pt.id === activePointId;
          return (
            <circle
              key={pt.id}
              cx={pt.x}
              cy={pt.y}
              r={isActive ? 6.5 : 4.5}
              fill={isActive ? '#5b21b6' : '#ffffff'}
              stroke="#7c3aed"
              strokeWidth="2.5"
              className="chart-point"
              tabIndex={0}
              role="button"
              aria-label={`${formatDisplayDate(pt.reading_date)}, ${pt.time_slot}, ${pt.glucose_value} mg/dL`}
              onMouseEnter={() => setActivePointId(pt.id)}
              onFocus={() => setActivePointId(pt.id)}
              onBlur={() => setActivePointId(null)}
              onClick={() =>
                setActivePointId((prev) => (prev === pt.id ? null : pt.id))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActivePointId(pt.id);
                }
              }}
            >
              <title>{`${formatDisplayDate(pt.reading_date)} — ${pt.time_slot}: ${pt.glucose_value} mg/dL`}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}
