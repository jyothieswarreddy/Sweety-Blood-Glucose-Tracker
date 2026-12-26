import { useState } from 'react';
import { authApi } from '../services/api';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  DropletIcon,
  ShieldCheckIcon,
} from './Icons';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage({ onBackToLogin }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSuccess('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const data = await authApi.forgotPassword(trimmedEmail);
      // Display the backend's generic message so unregistered emails are never revealed.
      setSuccess(
        data?.message ||
          'If an account with that email exists, a password reset link has been sent.'
      );
      setEmail('');
    } catch (err) {
      setError(
        err.message ||
          'Unable to send a password reset link right now. Please try again later.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-shell">
        <section className="auth-brand-panel" aria-label="About Sweety">
          <div className="brand-mark">
            <span className="brand-icon brand-icon-light">
              <DropletIcon size={22} />
            </span>
            <div>
              <div className="brand-name">Sweety</div>
              <div className="brand-tagline">Blood Glucose Tracker</div>
            </div>
          </div>

          <div className="auth-hero">
            <h1>Reset access to your account securely.</h1>
            <p>
              Enter the email linked to your Sweety account and we will send a
              single-use reset link valid for 15 minutes.
            </p>
          </div>

          <ul className="auth-highlights">
            <li>
              <ShieldCheckIcon size={17} />
              <span>One-time, time-limited reset links</span>
            </li>
            <li>
              <CheckCircleIcon size={17} />
              <span>Only encrypted token hashes are stored</span>
            </li>
          </ul>
        </section>

        <section className="auth-form-panel">
          <div className="auth-form-header">
            <h2>Forgot Password</h2>
            <p>
              Enter your email address and we&apos;ll send instructions to reset
              your password.
            </p>
          </div>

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
              <label className="form-label" htmlFor="forgot-email">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                className="form-input"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting}
            >
              {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
            </button>
          </form>

          <p className="auth-switch">
            <button
              type="button"
              className="link-btn link-btn-inline"
              onClick={onBackToLogin}
            >
              <ArrowLeftIcon size={15} />
              <span>Back to Login</span>
            </button>
          </p>
        </section>
      </div>
    </main>
  );
}
