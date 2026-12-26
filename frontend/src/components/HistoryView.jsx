import { useEffect, useState } from 'react';
import { readingsApi } from '../services/api';
import {
  TIME_SLOTS,
  formatDisplayDate,
  getTodayDateString,
} from '../utils/dateAndSlots';
import {
  AlertCircleIcon,
  CheckCircleIcon,
  CloseIcon,
  DropletIcon,
  EditIcon,
  PlusCircleIcon,
  RefreshIcon,
  TrashIcon,
} from './Icons';
import ReadingForm from './ReadingForm';

const PAGE_SIZE = 10;

export default function HistoryView({
  dataVersion,
  onDataChange,
  onNavigate,
}) {
  const today = getTodayDateString();
  const [readings, setReadings] = useState([]);
  const [filterDate, setFilterDate] = useState('');
  const [filterSlot, setFilterSlot] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [editingReading, setEditingReading] = useState(null);
  const [deletingReading, setDeletingReading] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const hasFilters = Boolean(filterDate || filterSlot);

  // Close open Edit/Delete dialogs when the user presses Escape (unless a delete request is in flight).
  useEffect(() => {
    if (!editingReading && !deletingReading) return undefined;

    function handleKeyDown(event) {
      if (event.key !== 'Escape') return;
      if (editingReading) {
        setEditingReading(null);
      } else if (deletingReading && !deleteLoading) {
        setDeletingReading(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [editingReading, deletingReading, deleteLoading]);

  useEffect(() => {
    let active = true;

    async function fetchReadings() {
      setLoading(true);
      setError('');

      try {
        const data = await readingsApi.getAll({
          date: filterDate || undefined,
          time_slot: filterSlot || undefined,
          page,
          limit: PAGE_SIZE,
        });
        if (!active) return;

        const items = Array.isArray(data?.readings) ? data.readings : [];
        const serverTotal =
          typeof data?.total === 'number' ? data.total : items.length;
        const serverTotalPages =
          typeof data?.totalPages === 'number'
            ? data.totalPages
            : Math.max(1, Math.ceil(serverTotal / PAGE_SIZE));

        // If deleting the last item on a later page leaves it empty, jump back a page cleanly.
        if (items.length === 0 && page > 1 && page > serverTotalPages) {
          setPage(serverTotalPages);
          return;
        }

        setReadings(items);
        setTotal(serverTotal);
        setTotalPages(serverTotalPages);
      } catch (err) {
        if (!active) return;
        setReadings([]);
        setTotal(0);
        setTotalPages(1);
        setError(err.message || 'Failed to load reading history.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchReadings();
    return () => {
      active = false;
    };
  }, [dataVersion, filterDate, filterSlot, page, retryCount]);

  function handleClearFilters() {
    setFilterDate('');
    setFilterSlot('');
    setPage(1);
  }

  async function handleUpdate(payload) {
    // PUT errors propagate to ReadingForm so validation/409 messages render inside the modal.
    await readingsApi.update(editingReading.id, payload);
    setEditingReading(null);
    setFeedback('Reading updated successfully.');
    onDataChange();
  }

  async function handleConfirmDelete() {
    if (!deletingReading) return;
    setDeleteLoading(true);
    setDeleteError('');

    try {
      await readingsApi.remove(deletingReading.id);
      setDeletingReading(null);
      setFeedback('Reading deleted successfully.');
      onDataChange();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete reading.');
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Reading History</h1>
          <p className="page-subtitle">
            Review, filter, edit, or delete your logged blood glucose readings
          </p>
        </div>
        <div className="header-actions">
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

      {feedback && (
        <div className="alert alert-success alert-dismissible" role="status">
          <div className="alert-content">
            <CheckCircleIcon size={18} />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            className="alert-dismiss-btn"
            aria-label="Dismiss message"
            onClick={() => setFeedback('')}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      <section className="card">
        <div className="history-filters" aria-label="Filter readings">
          <div className="form-group">
            <label className="form-label" htmlFor="history-filter-date">
              Filter by Date
            </label>
            <input
              id="history-filter-date"
              type="date"
              className="form-input"
              max={today}
              value={filterDate}
              onChange={(e) => {
                setFilterDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="history-filter-slot">
              Filter by Time Slot
            </label>
            <select
              id="history-filter-slot"
              className="form-select"
              value={filterSlot}
              onChange={(e) => {
                setFilterSlot(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Time Slots</option>
              {TIME_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <button
              type="button"
              className="btn btn-ghost btn-sm history-clear-btn"
              onClick={handleClearFilters}
            >
              Clear Filters
            </button>
          )}
        </div>

        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>Loading reading history...</span>
          </div>
        ) : error ? (
          <div className="error-state-card" role="alert">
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
          </div>
        ) : readings.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon">
              <DropletIcon size={22} />
            </span>
            <h3>
              {hasFilters
                ? 'No readings match your filters'
                : 'No readings recorded yet'}
            </h3>
            <p>
              {hasFilters
                ? 'Try selecting a different date or time slot, or clear the filters to see all readings.'
                : 'Once you add blood glucose readings, they will appear here so you can review, edit, or remove them anytime.'}
            </p>
            {hasFilters ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClearFilters}
              >
                Clear Filters
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('add')}
              >
                <PlusCircleIcon size={16} />
                Add Your First Reading
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="table-wrap history-desktop-table">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Time Slot</th>
                    <th>Glucose Value</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {readings.map((reading) => (
                    <tr key={reading.id}>
                      <td>{formatDisplayDate(reading.reading_date)}</td>
                      <td>
                        <span className="slot-badge">{reading.time_slot}</span>
                      </td>
                      <td>
                        <span className="glucose-pill">
                          {reading.glucose_value} <span>mg/dL</span>
                        </span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={`Edit ${reading.time_slot} reading on ${formatDisplayDate(reading.reading_date)}`}
                            onClick={() => {
                              setFeedback('');
                              setEditingReading(reading);
                            }}
                          >
                            <EditIcon size={15} />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-icon-danger btn-sm"
                            aria-label={`Delete ${reading.time_slot} reading on ${formatDisplayDate(reading.reading_date)}`}
                            onClick={() => {
                              setFeedback('');
                              setDeleteError('');
                              setDeletingReading(reading);
                            }}
                          >
                            <TrashIcon size={15} />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="history-mobile-list">
              {readings.map((reading) => (
                <article key={reading.id} className="history-mobile-card">
                  <div className="history-mobile-top">
                    <div>
                      <div className="reading-row-slot">{reading.time_slot}</div>
                      <div className="reading-row-date">
                        {formatDisplayDate(reading.reading_date)}
                      </div>
                    </div>
                    <span className="glucose-pill">
                      {reading.glucose_value} <span>mg/dL</span>
                    </span>
                  </div>
                  <div className="history-mobile-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-full"
                      onClick={() => {
                        setFeedback('');
                        setEditingReading(reading);
                      }}
                    >
                      <EditIcon size={15} />
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon-danger btn-sm btn-full"
                      onClick={() => {
                        setFeedback('');
                        setDeleteError('');
                        setDeletingReading(reading);
                      }}
                    >
                      <TrashIcon size={15} />
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <nav className="pagination-bar" aria-label="Reading history pagination">
              <span className="pagination-summary">
                Showing {readings.length} of {total} reading{total === 1 ? '' : 's'}
                {totalPages > 1 ? ` (Page ${page} of ${totalPages})` : ''}
              </span>

              {totalPages > 1 && (
                <div className="pagination-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </nav>
          </>
        )}
      </section>

      {editingReading && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingReading(null);
            }
          }}
        >
          <div className="modal-dialog">
            <div className="modal-header">
              <h2 id="edit-modal-title" className="modal-title">
                Edit Reading
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Close edit modal"
                onClick={() => setEditingReading(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>
            <ReadingForm
              key={editingReading.id}
              initialValues={editingReading}
              submitLabel="Save Changes"
              onSubmit={handleUpdate}
              onCancel={() => setEditingReading(null)}
            />
          </div>
        </div>
      )}

      {deletingReading && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteLoading) {
              setDeletingReading(null);
            }
          }}
        >
          <div className="modal-dialog">
            <div className="modal-header">
              <h2 id="delete-modal-title" className="modal-title">
                Delete Reading
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Close delete confirmation"
                onClick={() => setDeletingReading(null)}
                disabled={deleteLoading}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            {deleteError && (
              <div className="alert alert-error" role="alert">
                <AlertCircleIcon size={18} />
                <span>{deleteError}</span>
              </div>
            )}

            <p className="card-subtitle">
              Are you sure you want to permanently delete this reading? This
              action cannot be undone.
            </p>

            <div className="delete-summary">
              <strong>{deletingReading.time_slot}</strong> on{' '}
              {formatDisplayDate(deletingReading.reading_date)} —{' '}
              <strong>{deletingReading.glucose_value} mg/dL</strong>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeletingReading(null)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDelete}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Deleting...' : 'Delete Reading'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
