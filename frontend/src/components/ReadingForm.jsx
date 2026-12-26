import { useId, useState } from 'react';
import {
  MAX_GLUCOSE_VALUE,
  MIN_GLUCOSE_VALUE,
  TIME_SLOTS,
  getTodayDateString,
} from '../utils/dateAndSlots';
import { AlertCircleIcon, CheckCircleIcon } from './Icons';

// Only plain digits are allowed (rejects decimals like "100.0" and scientific notation like "1e2").
const WHOLE_NUMBER_REGEX = /^\d+$/;

export default function ReadingForm({
  initialValues,
  submitLabel = 'Save Reading',
  onSubmit,
  onCancel,
  resetOnSuccess = false,
}) {
  const formId = useId();
  const dateInputId = `${formId}-date`;
  const slotInputId = `${formId}-slot`;
  const glucoseInputId = `${formId}-glucose`;
  const today = getTodayDateString();

  const [readingDate, setReadingDate] = useState(
    initialValues?.reading_date || today
  );
  const [timeSlot, setTimeSlot] = useState(
    initialValues?.time_slot || TIME_SLOTS[0]
  );
  const [glucoseValue, setGlucoseValue] = useState(
    initialValues?.glucose_value !== undefined
      ? String(initialValues.glucose_value)
      : ''
  );
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /**
   * Client-side validation mirrors backend rules for instant feedback.
   * The backend still re-validates every request before writing to PostgreSQL.
   */
  function validate() {
    if (!readingDate) {
      return 'Please select a reading date.';
    }
    if (readingDate > getTodayDateString()) {
      return 'Reading date cannot be in the future.';
    }
    if (!TIME_SLOTS.includes(timeSlot)) {
      return 'Please select a valid time slot.';
    }

    const trimmedGlucose = glucoseValue.trim();
    if (trimmedGlucose === '') {
      return 'Please enter a glucose value.';
    }
    if (!WHOLE_NUMBER_REGEX.test(trimmedGlucose)) {
      return 'Glucose value must contain whole-number digits only (no decimals or letters).';
    }

    const numericValue = Number(trimmedGlucose);
    if (
      numericValue < MIN_GLUCOSE_VALUE ||
      numericValue > MAX_GLUCOSE_VALUE
    ) {
      return `Glucose value must be between ${MIN_GLUCOSE_VALUE} and ${MAX_GLUCOSE_VALUE} mg/dL.`;
    }

    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSuccess('');

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      await onSubmit({
        reading_date: readingDate,
        time_slot: timeSlot,
        glucose_value: Number(glucoseValue.trim()),
      });

      if (resetOnSuccess) {
        setGlucoseValue('');
        setReadingDate(getTodayDateString());
        setTimeSlot(TIME_SLOTS[0]);
        setSuccess('Reading added successfully.');
      }
    } catch (err) {
      setError(err.message || 'Could not save reading. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={handleSubmit} noValidate>
      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircleIcon size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="alert alert-success" role="status">
          <CheckCircleIcon size={18} />
          <span>{success}</span>
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor={dateInputId}>
          Reading Date
        </label>
        <input
          id={dateInputId}
          type="date"
          className="form-input"
          value={readingDate}
          max={today}
          onChange={(e) => {
            setReadingDate(e.target.value);
            if (success) setSuccess('');
          }}
          required
        />
        <span className="form-hint">Future dates are not allowed.</span>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={slotInputId}>
          Time Slot
        </label>
        <select
          id={slotInputId}
          className="form-select"
          value={timeSlot}
          onChange={(e) => {
            setTimeSlot(e.target.value);
            if (success) setSuccess('');
          }}
          required
        >
          {TIME_SLOTS.map((slot) => (
            <option key={slot} value={slot}>
              {slot}
            </option>
          ))}
        </select>
        <span className="form-hint">
          One reading per time slot per day (maximum 4 per day).
        </span>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={glucoseInputId}>
          Glucose Value
        </label>
        <div className="input-with-unit">
          {/* Use text + numeric keypad so invalid inputs (like 100.5 or 1e2) reach our validator instead of being silently cleared. */}
          <input
            id={glucoseInputId}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className="form-input"
            placeholder="e.g. 110"
            value={glucoseValue}
            onChange={(e) => {
              setGlucoseValue(e.target.value);
              if (success) setSuccess('');
            }}
            required
          />
          <span className="input-unit-suffix">mg/dL</span>
        </div>
        <span className="form-hint">
          Enter a whole number between {MIN_GLUCOSE_VALUE} and{' '}
          {MAX_GLUCOSE_VALUE} mg/dL.
        </span>
      </div>

      <div className="form-actions">
        {onCancel && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
