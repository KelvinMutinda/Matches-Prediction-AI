import { useState } from "react";
import { Link, NavLink } from "react-router-dom";



export default function Header({ user = null, onLogout = () => {} }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const handleLogout = () => {
    closeMenu();
    onLogout();
  };

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="brand" onClick={closeMenu}>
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
          <nav className="main-nav" aria-label="Main">
            <NavLink to="/" end className="nav-link" onClick={closeMenu}>
              Home
            </NavLink>
            <NavLink to="/results" className="nav-link" onClick={closeMenu}>
              Results
            </NavLink>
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