import { useEffect, useState } from 'react';
import { readingsApi, reportsApi } from '../services/api';
import {
  formatDisplayDate,
  formatLongDate,
  getTodayDateString,
} from '../utils/dateAndSlots';
import {
  ActivityIcon,
  AlertCircleIcon,
  CalendarIcon,
  DropletIcon,
  HashIcon,
  PlusCircleIcon,
  RefreshIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from './Icons';
import StatCard from './StatCard';

export default function DashboardView({ user, dataVersion, onNavigate }) {
  const today = getTodayDateString();
  const [selectedDate, setSelectedDate] = useState(today);
  const [dailyReport, setDailyReport] = useState(null);
  const [recentReadings, setRecentReadings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    // Track mount/effect lifetime so stale responses cannot overwrite newer state.
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      try {
        // Fetch selected-day summary and recent entries in parallel for faster loading.
        const [reportData, readingsData] = await Promise.all([
          reportsApi.getDaily(selectedDate),
          readingsApi.getAll(),
        ]);

        if (!active) return;
        setDailyReport(reportData);
        const list = Array.isArray(readingsData?.readings)
          ? readingsData.readings
          : [];
        setRecentReadings(list.slice(0, 6));
      } catch (err) {
        if (!active) return;
        setDailyReport(null);
        setRecentReadings([]);
        setError(err.message || 'Failed to load dashboard data.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [selectedDate, dataVersion, retryCount]);

  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : 'there';
  const dayReadings = Array.isArray(dailyReport?.readings)
    ? dailyReport.readings
    : [];
  const isViewingToday = selectedDate === today;

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Welcome back, {firstName}</h1>
          <p className="page-subtitle">Today is {formatLongDate(today)}</p>
        </div>

        <div className="header-actions">
          <label className="date-control" aria-label="Select dashboard date">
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
          {!isViewingToday && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedDate(today)}
            >
              Back to Today
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('add')}
          >
            <PlusCircleIcon size={18} />
            Add Reading
          </button>
        </div>
      </header>

      {loading ? (
        <div className="card loading-state">
          <span className="spinner" />
          <span>Loading your glucose summary...</span>
        </div>
      ) : error ? (
        // Do not render empty metric cards on failure so users never mistake an error for zero readings.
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
        <>
          <section className="stats-grid" aria-label="Daily glucose summary">
            <StatCard
              label="Total Readings"
              value={dailyReport?.count ?? 0}
              note={formatDisplayDate(selectedDate)}
              icon={<HashIcon size={17} />}
            />
            <StatCard
              label="Highest Glucose"
              value={dailyReport?.highest ?? null}
              unit="mg/dL"
              note={isViewingToday ? 'Today' : formatDisplayDate(selectedDate)}
              icon={<TrendingUpIcon size={17} />}
            />
            <StatCard
              label="Lowest Glucose"
              value={dailyReport?.lowest ?? null}
              unit="mg/dL"
              note={isViewingToday ? 'Today' : formatDisplayDate(selectedDate)}
              icon={<TrendingDownIcon size={17} />}
            />
            <StatCard
              label="Average Glucose"
              value={dailyReport?.average ?? null}
              unit="mg/dL"
              note="Rounded to 1 decimal"
              icon={<ActivityIcon size={17} />}
            />
          </section>

          <section className="dashboard-grid">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">
                    Readings for {formatDisplayDate(selectedDate)}
                  </h2>
                  <p className="card-subtitle">
                    {dayReadings.length} of 4 daily slots logged
                  </p>
                </div>
              </div>

              {dayReadings.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon">
                    <DropletIcon size={22} />
                  </span>
                  <h3>No readings for this date</h3>
                  <p>
                    You haven&apos;t logged any blood glucose readings on{' '}
                    {formatDisplayDate(selectedDate)} yet.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate('add')}
                  >
                    <PlusCircleIcon size={16} />
                    Add a Reading
                  </button>
                </div>
              ) : (
                <div className="reading-list">
                  {dayReadings.map((reading) => (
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
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Recent Readings</h2>
                  <p className="card-subtitle">
                    Your latest logged entries across all dates
                  </p>
                </div>
                {recentReadings.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate('history')}
                  >
                    View All
                  </button>
                )}
              </div>

              {recentReadings.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon">
                    <ActivityIcon size={22} />
                  </span>
                  <h3>No readings yet</h3>
                  <p>
                    Add your first blood glucose reading to start tracking your
                    daily levels and monthly reports.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigate('add')}
                  >
                    Log First Reading
                  </button>
                </div>
              ) : (
                <div className="reading-list">
                  {recentReadings.map((reading) => (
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
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
