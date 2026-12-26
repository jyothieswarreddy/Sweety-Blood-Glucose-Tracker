import { useState } from 'react';
import { authApi } from '../services/api';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  DropletIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldCheckIcon,
} from './Icons';

const MIN_PASSWORD_LENGTH = 6;
// bcrypt ignores bytes beyond 72 bytes, matching backend validation.
const MAX_PASSWORD_BYTES = 72;

function getUtf8ByteLength(value) {
  return new TextEncoder().encode(value).length;
}

export default function ResetPasswordPage({
  token,
  onReturnToLogin,
  onRequestNewLink,
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasToken = Boolean(token && token.trim());

  async function handleSubmit(event) {
    event.preventDefault();
    setSuccess('');

    if (!hasToken) {
      setError('This reset link is missing a token. Please request a new one.');
      return;
    }

    if (!password || !confirmPassword) {
      setError('Please enter and confirm your new password.');
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    if (getUtf8ByteLength(password) > MAX_PASSWORD_BYTES) {
      setError(`Password must be ${MAX_PASSWORD_BYTES} bytes or fewer.`);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const data = await authApi.resetPassword({
        token: token.trim(),
        password,
        confirmPassword,
      });
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setSuccess(
        data?.message ||
          'Password reset successfully. You can now log in with your new password.'
      );
    } catch (err) {
      setError(
        err.message ||
          'Unable to reset your password. Please request a new reset link.'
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
            <h1>Choose a fresh, secure password.</h1>
            <p>
              Use at least 6 characters (up to 72 bytes). Once saved, your old
              password and this reset link stop working immediately.
            </p>
          </div>

          <ul className="auth-highlights">
            <li>
              <ShieldCheckIcon size={17} />
              <span>Hashed securely with bcrypt</span>
            </li>
            <li>
              <CheckCircleIcon size={17} />
              <span>Reset link expires after 15 minutes</span>
            </li>
          </ul>
        </section>

        <section className="auth-form-panel">
          <div className="auth-form-header">
            <h2>Reset Password</h2>
            <p>Create a new password for your Sweety account.</p>
          </div>

          {!hasToken ? (
            <div className="form-stack">
              <div className="alert alert-error" role="alert">
                <AlertCircleIcon size={18} />
                <span>
                  This password reset link is invalid or missing a token. Please
                  request a new link.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={onRequestNewLink}
              >
                Request New Reset Link
              </button>
              <p className="auth-switch">
                <button
                  type="button"
                  className="link-btn link-btn-inline"
                  onClick={onReturnToLogin}
                >
                  <ArrowLeftIcon size={15} />
                  <span>Back to Login</span>
                </button>
              </p>
            </div>
          ) : success ? (
            <div className="form-stack">
              <div className="alert alert-success" role="status">
                <CheckCircleIcon size={18} />
                <span>{success}</span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={onReturnToLogin}
              >
                Return to Login
              </button>
            </div>
          ) : (
            <>
              <form className="form-stack" onSubmit={handleSubmit} noValidate>
                {error && (
                  <div className="alert alert-error" role="alert">
                    <AlertCircleIcon size={18} />
                    <span>{error}</span>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="reset-password">
                    New Password
                  </label>
                  <div className="password-field">
                    <input
                      id="reset-password"
                      type={showPassword ? 'text' : 'password'}
                      className="form-input"
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? (
                        <EyeOffIcon size={18} />
                      ) : (
                        <EyeIcon size={18} />
                      )}
                    </button>
                  </div>
                  <span className="form-hint">
                    Minimum 6 characters, maximum 72 bytes.
                  </span>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="reset-confirm-password">
                    Confirm Password
                  </label>
                  <div className="password-field">
                    <input
                      id="reset-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="form-input"
                      autoComplete="new-password"
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      aria-label={
                        showConfirmPassword
                          ? 'Hide confirm password'
                          : 'Show confirm password'
                      }
                      aria-pressed={showConfirmPassword}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                    >
                      {showConfirmPassword ? (
                        <EyeOffIcon size={18} />
                      ) : (
                        <EyeIcon size={18} />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-full"
                  disabled={submitting}
                >
                  {submitting ? 'Resetting Password...' : 'Reset Password'}
                </button>
              </form>

              <p className="auth-switch">
                <button
                  type="button"
                  className="link-btn link-btn-inline"
                  onClick={onReturnToLogin}
                >
                  <ArrowLeftIcon size={15} />
                  <span>Return to Login</span>
                </button>
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
