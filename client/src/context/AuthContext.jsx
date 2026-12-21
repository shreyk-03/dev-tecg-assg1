import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getCurrentUser, loginRequest, registerRequest } from '../api/auth.js';
import {
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
} from '../lib/authStorage.js';

const AuthContext = createContext(null);

/**
 * Holds the signed-in user and auth actions.
 * The token lives in localStorage. On page refresh the token is checked with
 * GET /api/auth/me before protected pages render.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() =>
    getToken() ? 'loading' : 'unauthenticated',
  );
  const [notice, setNotice] = useState('');
  const bootstrappedRef = useRef(false);

  const clearNotice = useCallback(() => setNotice(''), []);

  // A 401 from a protected request clears the session and shows a notice.
  useEffect(() => {
    return setUnauthorizedHandler(() => {
      setUser(null);
      setStatus('unauthenticated');
      setNotice('Your session has expired. Please sign in again.');
    });
  }, []);

  // Restore the session once on mount. The ref stops duplicate /me requests
  // in React StrictMode.
  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    if (!getToken()) {
      setStatus('unauthenticated');
      return;
    }

    (async () => {
      try {
        const current = await getCurrentUser();
        setUser(current);
        setStatus('authenticated');
      } catch {
        clearToken();
        setUser(null);
        setStatus('unauthenticated');
      }
    })();
  }, []);

  const login = useCallback(async (credentials) => {
    const result = await loginRequest(credentials);
    setToken(result.token);
    setUser(result.user);
    setStatus('authenticated');
    setNotice('');
    return result.user;
  }, []);

  const register = useCallback(async (data) => {
    // Only these fields are sent. The role is never chosen by the client.
    return registerRequest(data);
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
    setStatus('unauthenticated');
    setNotice('');
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      isInitializing: status === 'loading',
      notice,
      clearNotice,
      login,
      register,
      logout,
    }),
    [user, status, notice, clearNotice, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return context;
}
