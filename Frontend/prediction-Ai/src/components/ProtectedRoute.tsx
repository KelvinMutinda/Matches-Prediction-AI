import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/**
 * Guards pages that need a logged-in user.
 *  - Not logged in      → sent to /login, then brought back after logging in
 *  - adminOnly + not admin → sent to the Home page
 */
export function ProtectedRoute({ adminOnly = false }: { adminOnly?: boolean }) {
  const { user, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p className="hp-state">Checking your session…</p>;

  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;

  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;

  return <Outlet />;
}

/**
 * For Login, Register and Forgot password:
 * a user who is already logged in is sent to their start page.
 */
export function GuestRoute() {
  const { user, isAdmin, loading } = useAuth();

  if (loading) return <p className="hp-state">Checking your session…</p>;

  if (user) return <Navigate to={isAdmin ? "/admin" : "/"} replace />;

  return <Outlet />;
}