import { useEffect, useState } from 'react';
import { readingsApi, reportsApi } from '../services/api';
import {
  formatDateRange,
  formatDisplayDate,
  formatMonthLabel,
  getMonthBounds,
  getTodayDateString,
} from '../utils/dateAndSlots';
import {
  ActivityIcon,
  AlertCircleIcon,
  CalendarIcon,
  DropletIcon,
  HashIcon,
  RefreshIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from './Icons';
import MonthlyTrendChart from './MonthlyTrendChart';
import StatCard from './StatCard';

function ReportMetricsGrid({ report }) {
  return (
    <div className="stats-grid">
      <StatCard
        label="Highest"
        value={report?.highest ?? null}
        unit="mg/dL"
        icon={<TrendingUpIcon size={17} />}
      />
      <StatCard
        label="Lowest"
        value={report?.lowest ?? null}
        unit="mg/dL"
        icon={<TrendingDownIcon size={17} />}
      />
      <StatCard
        label="Average"
        value={report?.average ?? null}
        unit="mg/dL"
        icon={<ActivityIcon size={17} />}
      />
      <StatCard
        label="Reading Count"
        value={report?.count ?? 0}
        icon={<HashIcon size={17} />}
      />
    </div>
  );
}

function EmptyReportMessage({ message }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <DropletIcon size={22} />
      </span>
      <h3>No readings recorded</h3>
      <p>{message}</p>
    </div>
  );
}

export default function ReportsView({ dataVersion }) {
  const today = getTodayDateString();
  const [selectedDate, setSelectedDate] = useState(today);
  const [dailyReport, setDailyReport] = useState(null);
  const [mtdReport, setMtdReport] = useState(null);
  const [prevMonthReport, setPrevMonthReport] = useState(null);
  const [monthReadings, setMonthReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadReports() {
      setLoading(true);
      setError('');

      const { startDate, endDate } = getMonthBounds(selectedDate);

      try {
        // Request all three report windows and the selected month's readings in parallel.
        const [daily, mtd, previous, monthData] = await Promise.all([
          reportsApi.getDaily(selectedDate),
          reportsApi.getMonthToDate(selectedDate),
          reportsApi.getPreviousMonth(selectedDate),
          readingsApi.getAll({ startDate, endDate }),
        ]);

        if (!active) return;
        setDailyReport(daily);
        setMtdReport(mtd);
        setPrevMonthReport(previous);
        setMonthReadings(Array.isArray(monthData?.readings) ? monthData.readings : []);
      } catch (err) {
        if (!active) return;
        setDailyReport(null);
        setMtdReport(null);
        setPrevMonthReport(null);
        setMonthReadings([]);
        setError(err.message || 'Failed to load reports.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadReports();
    return () => {
      active = false;
    };
  }, [selectedDate, dataVersion, retryCount]);

  const dailyReadings = Array.isArray(dailyReport?.readings)
    ? dailyReport.readings
    : [];

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Reports</h1>
          <p className="page-subtitle">
            Daily, month-to-date, and previous full month glucose summaries
          </p>
        </div>

        <div className="header-actions">
          <label className="date-control" aria-label="Select report date">
            <CalendarIcon size={16} />
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDate(e.target.value);
                }
              }}
            />
          </label>
        </div>
      </header>

      {loading ? (
        <div className="card loading-state">
          <span className="spinner" />
          <span>Generating your reports...</span>
        </div>
      ) : error ? (
        // Hide report cards on API errors; friendly empty states only appear after a successful 0-count response.
        <section className="card error-state-card" role="alert">
          <div className="alert alert-error">
            <AlertCircleIcon size={18} />
            <span>{error}</span>
          </div>
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              <RefreshIcon size={15} />
              Retry
            </button>
          </div>
        </section>
      ) : (
        <div className="reports-stack">
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Monthly Glucose Trend</h2>
                <p className="card-subtitle">
                  Your logged readings across {formatMonthLabel(selectedDate)}
                </p>
              </div>
              <span className="range-pill">
                <ActivityIcon size={14} />
                {monthReadings.length} reading{monthReadings.length === 1 ? '' : 's'}
              </span>
            </div>
            <MonthlyTrendChart
              readings={monthReadings}
              selectedDate={selectedDate}
            />
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Daily Report</h2>
                <p className="card-subtitle">
                  Summary and readings for the selected date
                </p>
              </div>
              <span className="range-pill">
                <CalendarIcon size={14} />
                {formatDisplayDate(dailyReport?.date || selectedDate)}
              </span>
            </div>

            {dailyReport?.count === 0 ? (
              <EmptyReportMessage
                message={`There are no glucose readings logged for ${formatDisplayDate(
                  selectedDate
                )}. Choose another date or add a reading to view daily stats.`}
              />
            ) : (
              <>
                <ReportMetricsGrid report={dailyReport} />

                <div className="report-readings-block">
                  <h3 className="report-readings-title">
                    Readings on {formatDisplayDate(dailyReport?.date || selectedDate)}
                  </h3>
                  <div className="reading-list">
                    {dailyReadings.map((reading) => (
                      <div key={reading.id} className="reading-row">
                        <div className="reading-row-meta">
                          <span className="reading-row-slot">
                            {reading.time_slot}
                          </span>
                          <span className="reading-row-date">
                            {formatDisplayDate(reading.reading_date)}
                          </span>
                        </div>
                        <span className="glucose-pill">
                          {reading.glucose_value} <span>mg/dL</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Month-to-Date Report</h2>
                <p className="card-subtitle">
                  First day of the selected month through the selected date
                </p>
              </div>
              <span className="range-pill">
                <CalendarIcon size={14} />
                {formatDateRange(mtdReport?.start_date, mtdReport?.end_date)}
              </span>
            </div>

            {mtdReport?.count === 0 ? (
              <EmptyReportMessage
                message={`No readings were logged between ${formatDateRange(
                  mtdReport?.start_date,
                  mtdReport?.end_date
                )}.`}
              />
            ) : (
              <ReportMetricsGrid report={mtdReport} />
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Previous Month Report</h2>
                <p className="card-subtitle">
                  Complete calendar month before the selected date
                </p>
              </div>
              <span className="range-pill">
                <CalendarIcon size={14} />
                {formatDateRange(
                  prevMonthReport?.start_date,
                  prevMonthReport?.end_date
                )}
              </span>
            </div>

            {prevMonthReport?.count === 0 ? (
              <EmptyReportMessage
                message={`No readings were logged during ${formatDateRange(
                  prevMonthReport?.start_date,
                  prevMonthReport?.end_date
                )}.`}
              />
            ) : (
              <ReportMetricsGrid report={prevMonthReport} />
            )}
          </section>
        </div>
      )}
    </>
  );
}
