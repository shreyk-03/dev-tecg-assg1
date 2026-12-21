import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import SessionLoader from './SessionLoader.jsx';

/**
 * Route guard for login and registration pages.
 * Signed-in users go back to the page they asked for, or to the dashboard
 * instead of seeing these forms again.
 */
export default function GuestRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <SessionLoader />;
  }

  if (isAuthenticated) {
    const from = location.state?.from?.pathname;
    const target =
      typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')
        ? from
        : '/dashboard';
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
