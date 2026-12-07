import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      if (!res.ok && res.status >= 500) {
        setError("Something went wrong on our side. Try again in a few minutes.");
        return;
      }
      // Same message whether or not the email exists, so accounts can't be guessed
      setSent(true);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <div className="auth-intro">
          <h1 className="auth-title">Reset your password</h1>
          <p className="auth-subtitle">
            Enter the email you registered with and we’ll send you a link to set a new password.
          </p>
        </div>

        {sent ? (
          <div className="auth-alert auth-alert-success" role="status">
            If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way.
            Check your inbox and spam folder. The link expires in 30 minutes.
          </div>
        ) : (
          <>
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
              <button type="submit" className="auth-submit" disabled={loading}>
                {loading ? "Sending link…" : "Send reset link"}
              </button>
            </form>
          </>
        )}

        <p className="auth-footer">
          Remembered it? <Link to="/login">Back to log in</Link>
        </p>
      </section>
    </main>
  );
}