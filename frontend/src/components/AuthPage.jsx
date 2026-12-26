import { useState } from 'react';
import { authApi, saveAuthSession } from '../services/api';
import {
  AlertCircleIcon,
  CheckCircleIcon,
  DropletIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldCheckIcon,
} from './Icons';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthPage({
  onLoginSuccess,
  onForgotPassword,
  initialNotice = '',
  initialNoticeType = 'info',
}) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialNotice);
  const [noticeType, setNoticeType] = useState(initialNoticeType);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setNotice('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError('Email and password are required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const data = await authApi.login({ email: trimmedEmail, password });
      const safeUser = saveAuthSession(data.token, data.user);
      onLoginSuccess(safeUser);
    } catch (err) {
      setError(err.message || 'Unable to log in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignup(event) {
    event.preventDefault();
    setNotice('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail || !password || !confirmPassword) {
      setError('All fields are required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      await authApi.register({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });

      setMode('login');
      setPassword('');
      setConfirmPassword('');
      setEmail(trimmedEmail);
      setNoticeType('success');
      setNotice('Account created successfully. Please log in to continue.');
    } catch (err) {
      setError(err.message || 'Unable to create account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === 'login';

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
            <h1>Simple, steady glucose tracking every day.</h1>
            <p>
              Log daily blood sugar readings across key meal slots, review your
              history, and monitor daily and monthly trends in one calm space.
            </p>
          </div>

          <ul className="auth-highlights">
            <li>
              <CheckCircleIcon size={17} />
              <span>Track 4 daily meal slots in mg/dL</span>
            </li>
            <li>
              <CheckCircleIcon size={17} />
              <span>Instant daily, month-to-date &amp; monthly reports</span>
            </li>
            <li>
              <ShieldCheckIcon size={17} />
              <span>Private, authenticated account for your readings</span>
            </li>
          </ul>
        </section>

        <section className="auth-form-panel">
          <div className="auth-form-header">
            <h2>{isLogin ? 'Welcome back' : 'Create your account'}</h2>
            <p>
              {isLogin
                ? 'Log in to access your glucose dashboard.'
                : 'Start tracking your daily glucose readings with Sweety.'}
            </p>
          </div>

          <form
            className="form-stack"
            onSubmit={isLogin ? handleLogin : handleSignup}
            noValidate
          >
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertCircleIcon size={18} />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                className={`alert ${
                  noticeType === 'success' ? 'alert-success' : 'alert-info'
                }`}
                role="status"
              >
                {noticeType === 'success' ? (
                  <CheckCircleIcon size={18} />
                ) : (
                  <AlertCircleIcon size={18} />
                )}
                <span>{notice}</span>
              </div>
            )}

            {!isLogin && (
              <div className="form-group">
                <label className="form-label" htmlFor="auth-name">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  className="form-input"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className="form-input"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="auth-password">
                Password
              </label>
              <div className="password-field">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  placeholder={
                    isLogin ? 'Enter your password' : 'At least 6 characters'
                  }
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
                  {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
              {isLogin && onForgotPassword && (
                <div className="auth-link-row">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={onForgotPassword}
                  >
                    Forgot Password?
                  </button>
                </div>
              )}
            </div>

            {!isLogin && (
              <div className="form-group">
                <label className="form-label" htmlFor="auth-confirm-password">
                  Confirm Password
                </label>
                <div className="password-field">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="form-input"
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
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
            )}

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting}
            >
              {submitting
                ? isLogin
                  ? 'Logging in...'
                  : 'Creating account...'
                : isLogin
                  ? 'Log In'
                  : 'Sign Up'}
            </button>
          </form>

          <p className="auth-switch">
            {isLogin ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => switchMode('signup')}
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => switchMode('login')}
                >
                  Log in
                </button>
              </>
            )}
          </p>
        </section>
      </div>
    </main>
  );
}
