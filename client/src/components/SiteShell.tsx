import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, BookOpen, Menu, X } from "lucide-react";

export function BookletLogo({ small = false }: { small?: boolean }) {
  return (
    <Link href="/" className={`brand-lockup${small ? " brand-lockup--small" : ""}`} aria-label="Booklet home">
      <span className="brand-mark" aria-hidden="true">
        <BookOpen size={small ? 20 : 23} strokeWidth={2.3} />
        <i />
      </span>
      <span className="brand-word">booklet<span className="brand-period">.</span></span>
    </Link>
  );
}

export default function SiteShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="site-frame">
      <div className="announcement"><span className="announce-dot" /> A book’s next chapter starts here <span className="announcement-extra">· Honest prices, always</span></div>
      <header className="site-header">
        <div className="header-inner">
          <BookletLogo />
          <button className="mobile-menu-toggle" onClick={() => setMenuOpen(value => !value)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen}>
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
          <nav className={`main-nav${menuOpen ? " main-nav--open" : ""}`} aria-label="Main navigation">
            <a href="/#books" onClick={closeMenu}>Find a book</a>
            <a href="/sell" onClick={closeMenu}>Sell a book</a>
            <a href="/plans" onClick={closeMenu}>Memberships</a>
            <Link href="/account" onClick={closeMenu}>My account</Link>
            <a href="/admin" className="nav-owner" onClick={closeMenu}>Owner desk</a>
            <Link href="/sell" className="nav-sell" onClick={closeMenu}>Pass it on <ArrowRight size={15} /></Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand"><BookletLogo small /><p>Good books deserve a next chapter.<br />Fair prices make it easier to begin.</p></div>
          <div className="footer-links"><a href="/#books">Browse books</a><a href="/sell">Sell a book</a><a href="/plans">Memberships</a><a href="/account">My account</a><a href="/admin">Owner desk</a></div>
          <div className="footer-note"><span>Book price = seller’s agreed price.</span><small>₹15 platform fee · Delivery from ₹10</small></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Booklet</span><span>Made for books finding new shelves.</span></div>
      </footer>
    </div>
  );
}
