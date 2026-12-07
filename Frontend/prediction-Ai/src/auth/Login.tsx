import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, type Location } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { API_URL } from "../Pages/match";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const state = location.state as { from?: Location; registered?: boolean } | null;
  const justRegistered = state?.registered === true;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Show an error both on the form and as a toast
  const fail = (message: string) => {
    setError(message);
    toast.error(message, { id: "login" });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      fail("Enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();

      if (!res.ok) {
        fail(data.message ?? "Incorrect email or password.");
        return;
      }

      login(data.user, data.token);
      toast.success(
        data.user.firstName ? `Welcome back, ${data.user.firstName}!` : "Logged in successfully.",
        { id: "login" }
      );

      // Go back to the page they tried to open, or to their start page
      const from = state?.from?.pathname;
      const isAdmin = data.user.role === "admin";
      const canReturn = from && from !== "/login" && (isAdmin || !from.startsWith("/admin"));
      navigate(canReturn ? from : isAdmin ? "/admin" : "/", { replace: true });
    } catch {
      fail("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-intro">
          <h1 className="auth-title">Log in</h1>
          <p className="auth-subtitle">See today’s match predictions and past results.</p>
        </div>

        {justRegistered && !error && (
          <p className="auth-alert auth-alert-success" role="status">
            Your account is ready. Log in to continue.
          </p>
        )}

        {error && (
          <p className="auth-alert auth-alert-error" role="alert">
            {error}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="auth-field">
            <div className="auth-label-row">
              <label htmlFor="password">Password</label>
              <Link to="/forgot-password" className="auth-link-small">
                Forgot password?
              </Link>
            </div>
            <div className="auth-password">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-toggle"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? "Logging in…" : "Log in"}
          </button>
        </form>

        <p className="auth-footer">
          New to Prediction AI? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  );
}