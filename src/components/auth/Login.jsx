import { useSuccessTimeout } from '../../hooks/useSuccessTimeout';
import Form from '../ui/Form';
import '../../styles/auth.css';
import BrandLogo from '../ui/BrandLogo';
import Icon from '../ui/Icon';
// src/pages/auth/Login.jsx
import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { validateEmail} from '../../utils/validation';

function focusAndSelect(input) {
  if (!input || input.disabled) return;
  input.focus({ preventScroll: true });
  input.select();
}

export default function Login() {
  const { login, loginWithGoogle, resetPassword, authError, clearAuthError } = useAuth();
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  // Mode: 'LOGIN' or 'RESET_PASSWORD'
  const [mode, setMode] = useState('LOGIN');

  // Login Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Password Reset Form State
  const [resetEmail, setResetEmail] = useState('');

  // Notifications
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useSuccessTimeout(success, () => setSuccess(''));
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Focus Email box automatically after React finishes re-enabling inputs on a failed login
  useEffect(() => {
    if (!isSubmitting && error && mode === 'LOGIN') {
      if (error === 'Please enter your password.') {
        focusAndSelect(passwordInputRef.current);
      } else {
        focusAndSelect(emailInputRef.current);
      }
    }
  }, [isSubmitting, error, mode]);

  // 1. Handle Email Enter key -> validate email & move cursor to Password
  function handleEmailKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      setError('');
      setSuccess('');
      const emailCheck = validateEmail(email);
      if (!emailCheck.isValid) {
        setError(emailCheck.message);
        focusAndSelect(emailInputRef.current);
        return;
      }
      focusAndSelect(passwordInputRef.current);
    }
  }

  // 2. Handle Login Submission
  async function handleLogin(e) {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    clearAuthError();
    setSuccess('');

    // Step A: Email validation check
    const emailCheck = validateEmail(email);
    if (!emailCheck.isValid) {
      setError(emailCheck.message);
      focusAndSelect(emailInputRef.current);
      return;
    }

    // Step B: Password presence check
    if (!password.trim()) {
      setError('Please enter your password.');
      focusAndSelect(passwordInputRef.current);
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await login(email, password);
      if (!res.success) {
        setError(res.message);
      }
    } catch {
      setError('Unable to connect to authentication server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    if (isSubmitting) return;
    setError('');
    clearAuthError();
    setSuccess('');
    setIsSubmitting(true);
    try {
      const res = await loginWithGoogle();
      if (!res.success) setError(res.message);
    } catch {
      setError('Unable to connect to Google sign-in. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  // 2. Handle Official Password Reset Email
  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    clearAuthError();
    setSuccess('');
    const emailCheck = validateEmail(resetEmail);
    if (!emailCheck.isValid) {
      setError(emailCheck.message);
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await resetPassword(resetEmail);
      if (res.success) {
        setSuccess(res.message);
        setResetEmail('');
      } else {
        setError(res.message);
      }
    } catch {
      setError('Failed to send reset email. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-background" aria-hidden="true"><div className="login-wave login-wave-one" /><div className="login-wave login-wave-two" /><div className="login-photo login-photo-warehouse" /><div className="login-photo login-photo-scanner" /><div className="login-photo login-photo-checkout" /><div className="login-dots" /></div>
      <div className="login-workspace">
      <header className="login-brand"><BrandLogo /></header>
      <div className="login-layout">
      <section className="login-overview" aria-labelledby="workspace-title">
        <h1 id="workspace-title">One unified workspace for stock, procurement and store sales.</h1>
        <p className="login-intro">Manage product catalogues, live stock, purchase requisitions, supplier orders, goods inward verification and daily POS checkout in one connected system built for retail teams.</p>
        <div className="login-features">
          {[
            ['package', 'Product catalogue', 'Organise SKUs, barcodes, brands and categories. Keep product and pricing information in one place.'],
            ['chart', 'Stock control & ledger', 'Monitor live quantities and reorder levels. Review stock movements and record adjustments.'],
            ['clipboard', 'Procurement & approvals', 'Raise purchase requisitions, review supplier orders and manage purchasing approvals.'],
            ['truck', 'Goods inward (GRN)', 'Inspect deliveries and verify accepted quantities before they are added to available stock.'],
            ['cart', 'POS sales terminal', 'Process checkout transactions, manage register sessions and review daily sales activity.'],
            ['users', 'Staff & role access', 'Assign permissions and responsibilities so each team member can access the work they need.'],
          ].map(([icon, title, description]) => <article className="login-feature" key={title}><Icon name={icon} /><div><h2>{title}</h2><p>{description}</p></div></article>)}
        </div>
        <aside className="login-shared-record"><h2>One shared operational record</h2><p>Follow each item from supplier purchasing and verified receipts through shelf stock and checkout, keeping inventory, costs and sales aligned across your team.</p></aside>
      </section>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-heading">
          <h2 id="login-title">{mode === 'LOGIN' ? 'Sign in' : 'Reset password'}</h2>
          <p>{mode === 'LOGIN' ? 'Use your authorised staff account to access your store workspace.' : 'Enter your registered email to receive a password reset link.'}</p>
        </div>
        <div className="login-feedback-slot" aria-live="polite">
          {success && <div role="status" className="login-feedback-message login-feedback-success"><Icon name="check" /> <span>{success}</span></div>}
          {(error || authError) && <div role="alert" className="login-feedback-message login-feedback-error"><Icon name="alert" /> <span>{error || authError}</span></div>}
        </div>
        {mode === 'LOGIN' ? (
          <>
          <button type="button" disabled={isSubmitting} onClick={handleGoogleLogin} className="login-google">
            <span className="login-google-mark" aria-hidden="true">G</span>
            {isSubmitting ? 'Connecting to Google…' : 'Continue with Google'}
          </button>
          <div className="login-divider" aria-hidden="true"><span>or sign in with email</span></div>
          <Form onSubmit={handleLogin} noValidate className="login-form">
            <div>
              <label htmlFor="login-email">Email Address</label>
              <input maxLength={150} id="login-email" ref={emailInputRef} autoFocus type="text" inputMode="email" autoComplete="off" placeholder="you@company.com" value={email} disabled={isSubmitting} onKeyDown={handleEmailKeyDown} onChange={e => { setEmail(e.target.value); setError(''); }} className="login-input" />
            </div>
            <div>
              <label htmlFor="login-password">Password</label>
              <div className="relative">
                <input maxLength={64} id="login-password" ref={passwordInputRef} type={showPassword ? 'text' : 'password'} autoComplete="off" placeholder="••••••••" value={password} disabled={isSubmitting} onChange={e => { setPassword(e.target.value); setError(''); }} className="login-input login-password-input" />
                <button type="button" onClick={() => setShowPassword(prev => !prev)} title={showPassword ? 'Hide password' : 'Show password'} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="login-eye">
                  <Icon name={showPassword ? 'eye' : 'eye-off'} />
                </button>
              </div>
              <div className="login-forgot"><button type="button" disabled={isSubmitting} onClick={event => { event.preventDefault(); setMode('RESET_PASSWORD'); setError(''); setSuccess(''); }} className="login-link">Forgot password?</button></div>
            </div>
            <button type="submit" disabled={isSubmitting} className="login-submit">
              {isSubmitting ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Signing In...</span></> : 'Sign in to PulseStore'}
            </button>
          </Form>
          </>
        ) : (
          <Form onSubmit={handleResetPassword} noValidate className="login-form">
            <div>
              <label htmlFor="reset-email">Your Registered Email</label>
              <input maxLength={150} id="reset-email" type="email" autoComplete="off" placeholder="you@company.com" value={resetEmail} disabled={isSubmitting} onChange={e => { setResetEmail(e.target.value); setError(''); }} className="login-input" />
            </div>
            <button type="submit" disabled={isSubmitting} className="login-submit">
              {isSubmitting ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Sending Link...</span></> : 'Send Password Reset Link'}
            </button>
            <button type="button" disabled={isSubmitting} onClick={event => { event.preventDefault(); setMode('LOGIN'); setError(''); setSuccess(''); }} className="login-back login-link">← Back to Sign In</button>
          </Form>
        )}
        <p className="login-access-note">Your workspace access follows your assigned role and permissions.</p>
      </section>
      </div>
      <footer className="login-footer"><p><strong>PulseStore Central Mart</strong><span>Built for everyday retail &amp; warehouse operations</span></p><p>Inventory, purchasing, receiving and POS in one system.</p></footer>
      </div>
    </main>
  );
}
