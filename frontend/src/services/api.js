// Base URL comes from Vite env config so local dev and deployed builds use the right backend.
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

const TOKEN_KEY = 'sweety_token';
const USER_KEY = 'sweety_user';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      id: parsed.id,
      name: parsed.name,
      email: parsed.email,
      created_at: parsed.created_at,
    };
  } catch {
    return null;
  }
}

export function saveAuthSession(token, user) {
  try {
    // Store only safe display fields; password hashes are never returned or stored client-side.
    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      created_at: user.created_at,
    };
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(safeUser));
    return safeUser;
  } catch {
    return user;
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage errors during logout cleanup.
  }
}

/**
 * Shared HTTP wrapper that attaches the JWT Bearer token on protected calls
 * and normalizes backend/network errors into ApiError instances.
 */
async function request(path, options = {}) {
  const { method = 'GET', body, auth = true } = options;
  const headers = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the server. Please make sure the backend is running.',
      0
    );
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (data && typeof data.message === 'string' && data.message) ||
      `Request failed (${response.status}).`;

    // Any 401 on a protected endpoint means the JWT is missing, invalid, or expired;
    // clear local state and notify App.jsx to return the user to the Login screen.
    if (response.status === 401 && auth && unauthorizedHandler) {
      clearAuthSession();
      unauthorizedHandler('Your session has expired. Please log in again.');
    }

    throw new ApiError(message, response.status);
  }

  return data;
}

export const authApi = {
  register(payload) {
    return request('/api/auth/register', {
      method: 'POST',
      body: payload,
      auth: false,
    });
  },
  login(payload) {
    return request('/api/auth/login', {
      method: 'POST',
      body: payload,
      auth: false,
    });
  },
  forgotPassword(email) {
    return request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
      auth: false,
    });
  },
  resetPassword(payload) {
    return request('/api/auth/reset-password', {
      method: 'POST',
      body: payload,
      auth: false,
    });
  },
};

export const readingsApi = {
  getAll(params = {}) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        search.set(key, String(value));
      }
    }
    const qs = search.toString();
    return request(qs ? `/api/readings?${qs}` : '/api/readings');
  },
  create(payload) {
    return request('/api/readings', {
      method: 'POST',
      body: payload,
    });
  },
  update(id, payload) {
    return request(`/api/readings/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: payload,
    });
  },
  remove(id) {
    return request(`/api/readings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

export const reportsApi = {
  getDaily(date) {
    return request(`/api/reports/daily?date=${encodeURIComponent(date)}`);
  },
  getMonthToDate(date) {
    return request(`/api/reports/month-to-date?date=${encodeURIComponent(date)}`);
  },
  getPreviousMonth(date) {
    return request(`/api/reports/previous-month?date=${encodeURIComponent(date)}`);
  },
};
