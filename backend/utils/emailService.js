const nodemailer = require('nodemailer');

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.FRONTEND_URL
  );
}

/**
 * Builds a reset URL strictly from FRONTEND_URL's validated http(s) origin
 * and a fixed /reset-password path so arbitrary redirect targets are impossible.
 */
function buildResetUrl(rawToken) {
  const configuredUrl = (process.env.FRONTEND_URL || '').trim();
  if (!configuredUrl) {
    const err = new Error('FRONTEND_URL is not configured.');
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  let parsed;
  try {
    parsed = new URL(configuredUrl);
  } catch {
    const err = new Error('FRONTEND_URL must be a valid URL.');
    err.code = 'INVALID_FRONTEND_URL';
    throw err;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error('FRONTEND_URL must use http or https.');
    err.code = 'INVALID_FRONTEND_URL';
    throw err;
  }

  return `${parsed.origin}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendPasswordResetEmail({ to, name, token }) {
  if (!isSmtpConfigured()) {
    const err = new Error('Email service is not configured.');
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  const resetUrl = buildResetUrl(token);
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);

  const transporter = createTransporter();

  await transporter.sendMail({
    from,
    to,
    subject: 'Reset your Sweety password',
    text: [
      `Hi ${name || 'there'},`,
      '',
      'We received a request to reset your Sweety – Blood Glucose Tracker password.',
      'Use the link below within 15 minutes to set a new password:',
      '',
      resetUrl,
      '',
      'This link can only be used once. If you did not request a password reset, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f1830; max-width: 520px; margin: 0 auto; padding: 24px;">
        <div style="background: #ffffff; border: 1px solid #e8e1f5; border-radius: 16px; padding: 28px;">
          <h2 style="margin: 0 0 12px; color: #5b21b6;">Sweety – Password Reset</h2>
          <p style="margin: 0 0 14px; line-height: 1.55;">Hi ${safeName},</p>
          <p style="margin: 0 0 20px; line-height: 1.55; color: #5e5573;">
            We received a request to reset your password. Click the button below within <strong>15 minutes</strong> to choose a new password.
          </p>
          <p style="margin: 0 0 22px;">
            <a href="${safeUrl}" style="display: inline-block; background: #7c3aed; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 22px; border-radius: 10px;">
              Reset Password
            </a>
          </p>
          <p style="margin: 0 0 8px; font-size: 13px; color: #5e5573;">
            Or copy and paste this link into your browser:
          </p>
          <p style="margin: 0 0 20px; font-size: 12px; color: #6d28d9; word-break: break-all;">
            ${safeUrl}
          </p>
          <p style="margin: 0; font-size: 12px; color: #847a99; line-height: 1.5;">
            This link can only be used once. If you did not request this, you can safely ignore this email.
          </p>
        </div>
      </div>
    `,
  });
}

module.exports = {
  isSmtpConfigured,
  buildResetUrl,
  sendPasswordResetEmail,
};
