/**
 * Small storage helper for the access token and the global 401 handler.
 * Keeping this in one module avoids circular imports between the Axios client
 * and the auth context.
 */

const TOKEN_KEY = 'task_team_access_token';

let unauthorizedHandler = null;

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Storage can be blocked by the browser. The session stays in memory only.
  }
}

export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/** Registers the callback that runs when a protected request gets 401. */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

/** Clears the stored token and tells the auth context that the session ended. */
export function notifyUnauthorized() {
  clearToken();
  if (unauthorizedHandler) {
    unauthorizedHandler();
  }
}
