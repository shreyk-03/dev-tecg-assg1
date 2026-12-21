import axios from 'axios';
import { getToken, notifyUnauthorized } from './authStorage.js';

/**
 * Error thrown for every failed API call.
 * It keeps the HTTP status and the backend `errors` array so callers can show
 * field errors and branch on 401 or 403.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, errors = [], cause } = {}) {
    super(message, { cause });
    this.name = 'ApiError';
    this.status = status;
    this.errors = Array.isArray(errors) ? errors : [];
  }
}

const FALLBACK_API_URL = 'http://localhost:5000/api';

function getBaseUrl() {
  const configured = import.meta.env.VITE_API_URL?.trim();
  return configured ? configured.replace(/\/+$/, '') : FALLBACK_API_URL;
}

/**
 * Shared Axios instance. Every request uses the same base URL, timeout and headers.
 */
export const apiClient = axios.create({
  baseURL: getBaseUrl(),
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Public auth calls do not use a session. A 401 from them means bad input,
// not an expired session.
function isPublicAuthRequest(url = '') {
  return url.startsWith('/auth/login') || url.startsWith('/auth/register');
}

// Attach the Bearer token to protected requests.
apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status ?? 0;
    const data = error.response?.data;
    let message = data?.message;

    if (!message && error.code === 'ECONNABORTED') {
      message = 'The request timed out. Please try again.';
    }
    if (!message && !error.response) {
      message = 'Cannot reach the server. Make sure the backend is running.';
    }
    if (!message) {
      message = error.message || 'Unexpected error. Please try again.';
    }

    // A 401 on a protected request means the session is invalid or expired.
    if (status === 401 && !isPublicAuthRequest(error.config?.url)) {
      notifyUnauthorized();
    }

    return Promise.reject(
      new ApiError(message, { status, errors: data?.errors, cause: error }),
    );
  },
);
