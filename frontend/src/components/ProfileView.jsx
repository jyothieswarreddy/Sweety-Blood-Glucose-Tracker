import { formatMemberSince, getUserInitials } from '../utils/dateAndSlots';
import {
  ArrowLeftIcon,
  CalendarIcon,
  LogOutIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon,
} from './Icons';

export default function ProfileView({ user, onNavigate, onLogout }) {
  const fullName = user?.name || '—';
  const email = user?.email || '—';
  const memberSince = formatMemberSince(user?.created_at);

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Profile</h1>
          <p className="page-subtitle">
            Your authenticated Sweety account information
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate('dashboard')}
          >
            <ArrowLeftIcon size={16} />
            Back to Dashboard
          </button>
        </div>
      </header>

      <section className="card profile-card" aria-label="Account details">
        <div className="profile-header">
          <span className="profile-avatar-lg" aria-hidden="true">
            {getUserInitials(user?.name)}
          </span>
          <div className="profile-heading">
            <h2 className="profile-name">{fullName}</h2>
            <p className="profile-email">{email}</p>
          </div>
        </div>

        {/* Display only safe identity fields returned at login; never expose passwords or JWTs. */}
        <dl className="profile-details">
          <div className="profile-detail-row">
            <dt className="profile-detail-label">
              <UserIcon size={16} />
              <span>Full Name</span>
            </dt>
            <dd className="profile-detail-value">{fullName}</dd>
          </div>

          <div className="profile-detail-row">
            <dt className="profile-detail-label">
              <MailIcon size={16} />
              <span>Email Address</span>
            </dt>
            <dd className="profile-detail-value">{email}</dd>
          </div>

          {memberSince && (
            <div className="profile-detail-row">
              <dt className="profile-detail-label">
                <CalendarIcon size={16} />
                <span>Account Created</span>
              </dt>
              <dd className="profile-detail-value">{memberSince}</dd>
            </div>
          )}
        </dl>

        <div className="alert alert-info">
          <ShieldCheckIcon size={18} />
          <span>
            Only your own account details are displayed here. Passwords and
            session tokens are never shown.
          </span>
        </div>

        {onLogout && (
          <div className="profile-actions">
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onLogout('')}
            >
              <LogOutIcon size={16} />
              Log Out
            </button>
          </div>
        )}
      </section>
    </>
  );
}
