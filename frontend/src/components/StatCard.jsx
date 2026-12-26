import { formatMetric } from '../utils/dateAndSlots';

export default function StatCard({ label, value, unit, note, icon }) {
  const displayValue = formatMetric(value);
  const showUnit = unit && displayValue !== '—';

  return (
    <div className="stat-card">
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
      <div className="stat-value-row">
        <span className="stat-value">{displayValue}</span>
        {showUnit && <span className="stat-unit">{unit}</span>}
      </div>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}
