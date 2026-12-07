import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5050";

type FormFields = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
};

type FieldErrors = Partial<Record<keyof FormFields, string>>;

const emptyForm: FormFields = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
};

// Same rules as the User schema on the backend
function validate(form: FormFields): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.firstName.trim()) errors.firstName = "Enter your first name.";
  if (!form.lastName.trim()) errors.lastName = "Enter your last name.";
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = "Enter a valid email address.";
  if (!/^(?:\+254|0)[17]\d{8}$/.test(form.phone.trim()))
    errors.phone = "Use a Kenyan number, e.g. 0712345678 or +254712345678.";
  if (form.password.length < 8) errors.password = "Use at least 8 characters.";
  if (form.confirmPassword !== form.password) errors.confirmPassword = "Passwords don’t match.";
  return errors;
}

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormFields>(emptyForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((errs) => ({ ...errs, [name]: undefined }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError("");

    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error("Please fix the highlighted fields.", { id: "register" });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        const message = data.message ?? "Registration failed. Try again.";
        setServerError(message);
        toast.error(message, { id: "register" });
        return;
      }

      toast.success("Account created. You can now log in.", { id: "register" });
      navigate("/login", { state: { registered: true } });
    } catch {
      const message = "Could not reach the server. Check your connection and try again.";
      setServerError(message);
      toast.error(message, { id: "register" });
    } finally {
      setLoading(false);
    }
  };

  const field = (
    name: keyof FormFields,
    label: string,
    type = "text",
    autoComplete?: string,
    placeholder?: string
  ) => (
    <div className="auth-field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={form[name]}
        onChange={handleChange}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
      />
      {errors[name] && (
        <span id={`${name}-error`} className="auth-field-error">
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <main className="auth-page">
      <section className="auth-panel auth-panel-wide">
        <div className="auth-intro">
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">Get match predictions with win, draw and loss probabilities.</p>
        </div>

        {serverError && (
          <p className="auth-alert auth-alert-error" role="alert">
            {serverError}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-row">
            {field("firstName", "First name", "text", "given-name")}
            {field("lastName", "Last name", "text", "family-name")}
          </div>
          {field("email", "Email", "email", "email", "you@example.com")}
          {field("phone", "Phone number", "tel", "tel", "0712345678")}

          <div className="auth-row">
            {field("password", "Password", showPassword ? "text" : "password", "new-password")}
            {field("confirmPassword", "Confirm password", showPassword ? "text" : "password", "new-password")}
          </div>

          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
            />
            Show passwords
          </label>

          <button type="submit" className="auth-submit" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </section>
    </main>
  );
}