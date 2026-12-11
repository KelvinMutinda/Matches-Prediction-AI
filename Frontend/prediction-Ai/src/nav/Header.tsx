import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Header() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const handleLogout = () => {
    closeMenu();
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to={user ? "/" : "/login"} className="brand" onClick={closeMenu}>
          <Logo />
          <span className="brand-title">Prediction AI</span>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className={`menu-icon ${menuOpen ? "is-open" : ""}`} />
        </button>

        <div id="main-nav" className={`header-menu ${menuOpen ? "is-open" : ""}`}>
          {/* Page links only show once logged in, since every page is protected */}
          <nav className="main-nav" aria-label="Main">
            {user && (
              <>
                <NavLink to="/" end className="nav-link" onClick={closeMenu}>
                  Home
                </NavLink>
                <NavLink to="/results" className="nav-link" onClick={closeMenu}>
                  Results
                </NavLink>
                {isAdmin && (
                  <>
                    <NavLink to="/admin" className="nav-link" onClick={closeMenu}>
                      Admin dashboard
                    </NavLink>
                    <NavLink to="/oracle" className="nav-link" onClick={closeMenu}>
                      Oracle
                    </NavLink>
                  </>
                )}
              </>
            )}
          </nav>

          <div className="header-actions">
            {user ? (
              <>
                <span className="user-greeting">Hi, {user.firstName}</span>
                <button type="button" className="btn btn-outline" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline" onClick={closeMenu}>
                  Log in
                </Link>
                <Link to="/register" className="btn btn-solid" onClick={closeMenu}>
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

/* Logo: half a pitch's centre circle with a rising probability line */
function Logo() {
  return (
    <svg className="brand-logo" viewBox="0 0 40 40" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="9" className="logo-bg" />
      <line x1="20" y1="6" x2="20" y2="34" className="logo-chalk" />
      <circle cx="20" cy="20" r="8" className="logo-chalk" fill="none" />
      <circle cx="20" cy="20" r="1.6" className="logo-dot" />
      <polyline points="7,30 14,25 20,27 27,17 33,11" className="logo-trend" fill="none" />
      <circle cx="33" cy="11" r="2.4" className="logo-dot" />
    </svg>
  );
}