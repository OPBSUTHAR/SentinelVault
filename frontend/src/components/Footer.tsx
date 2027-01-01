import { Link } from 'react-router-dom'

/**
 * Project-wide copyright footer crediting Omprakash Suthar as Intern at WebEnoid.
 * `variant="auth"` is used on public/authentication screens (no app shell), while
 * the default `app` variant sits at the bottom of every authenticated page.
 */
export default function Footer({ variant = 'app' }: { variant?: 'app' | 'auth' }) {
  return (
    <footer className={`site-footer ${variant}`}>
      <div className="site-footer-credit">
        © 2026 <strong>Omprakash Suthar</strong>{' '}
        <span className="site-footer-handle">(@OPBSUTHAR)</span> —{' '}
        <span className="site-footer-role">Intern at WebEnoid</span>
      </div>
      <div className="site-footer-links">
        {variant === 'app' && <Link to="/about">About</Link>}
        <a href="https://github.com/OPBSUTHAR" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://github.com/OPBSUTHAR/SentinelVault" target="_blank" rel="noreferrer">Source code</a>
      </div>
    </footer>
  )
}
