import React, { useState } from "react";
import { Shield, Lock, Mail, ArrowLeft, CheckCircle2, Eye, EyeOff } from "lucide-react";
import { ConsentCheckbox, Field } from "../../ui/primitives.jsx";
import { SafetyDisclaimer } from "../safety/SafetyDisclaimer.jsx";
import {
  register, login, requestPasswordReset, resetPassword, verifyEmail, resendVerification,
  validateRegistration,
} from "../../services/authService.js";

/* Destinations for the two phrases in the consent checkbox.
 *
 * This build deliberately does not create Privacy Policy or Terms &
 * Conditions documents, and the site has none today — the "privacy" view is
 * account settings, not a policy — so linking there would misrepresent what
 * the user is agreeing to. The phrases render as plain emphasised text until
 * real destinations exist. To turn them into links later, set a view key here
 * and nothing else needs to change. */
const POLICY_LINKS = {
  privacy: null, // e.g. "privacy-policy"
  terms: null,   // e.g. "terms"
};

function AuthShell({ icon: Icon = Shield, title, subtitle, children, footer, width = 460 }) {
  return (
    <div className="u-container" style={{ paddingTop: 60, paddingBottom: 90, display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: width }}>
        <div className="u-card u-fadein" style={{ padding: 34 }}>
          <div style={{ width: 52, height: 52, borderRadius: 17, background: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
            <Icon size={24} color="var(--primary)" />
          </div>
          <h1 className="u-display" style={{ fontSize: 24, fontWeight: 650, marginBottom: 9, lineHeight: 1.25 }}>{title}</h1>
          <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.6, marginBottom: 24 }}>{subtitle}</p>
          {children}
        </div>
        {footer && <div style={{ textAlign: "center", marginTop: 18, fontSize: 13.5, color: "var(--ink-soft)" }}>{footer}</div>}
      </div>
    </div>
  );
}

function PasswordInput({ value, onChange, placeholder = "Enter your password", autoComplete = "current-password", id }) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        id={id}
        className="u-input"
        type={visible ? "text" : "password"}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        style={{ paddingRight: 44 }}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="u-focus"
        aria-label={visible ? "Hide password" : "Show password"}
        style={{ position: "absolute", right: 10, top: 10, background: "none", border: "none", cursor: "pointer", color: "var(--ink-faint)", padding: 4 }}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

function FormError({ children }) {
  if (!children) return null;
  return (
    <div style={{ background: "#FBEEEC", border: "1px solid #F1D9D6", color: "#8E322B", borderRadius: 12, padding: "11px 14px", fontSize: 13.5, lineHeight: 1.55 }}>
      {children}
    </div>
  );
}

/* The two phrases the user is consenting to. Rendered as buttons only when a
 * destination actually exists. */
function PolicyPhrase({ label, view, onNav }) {
  if (view && onNav) {
    return (
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onNav(view); }}
        style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "var(--primary-deep)", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}
      >
        {label}
      </button>
    );
  }
  return <strong style={{ fontWeight: 600 }}>{label}</strong>;
}

/* ================================================================ *
 * Sign up
 * ================================================================ */

export function SignUpPage({ onAuthenticated, onNav }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Consent state always starts false. Never pre-selected, never defaultChecked.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // Both confirmations are required before the button becomes usable. The same
  // rule is enforced again in authService.register().
  const canSubmit = ageConfirmed && consentAccepted && !busy;

  async function submit(e) {
    e.preventDefault();
    if (!canSubmit) return;

    const clientErrors = validateRegistration({ email, password, ageConfirmed, consentAccepted });
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      return;
    }

    setBusy(true);
    const result = await register({ email, password, ageConfirmed, consentAccepted });
    setBusy(false);

    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPassword(""); // don't keep it in memory after use
    onAuthenticated(result.user, { isNew: true });
  }

  return (
    <AuthShell
      title="Create your anonymous account"
      subtitle="We use your email only to sign you in and keep your account recoverable. It is never shown to anyone on Unspoken — other people see an anonymous name like “Anonymous User #4821”, and nothing else."
      footer={<>Already have an account? <button onClick={() => onNav("login")} className="u-btn u-btn-ghost u-btn-sm u-focus">Sign in</button></>}
    >
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 18 }} noValidate>
        <FormError>{errors.form}</FormError>

        <Field label="Email" error={errors.email}>
          <input
            id="signup-email"
            className="u-input"
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </Field>

        <Field label="Password" hint="At least 8 characters, including a letter and a number." error={errors.password}>
          <PasswordInput id="signup-password" value={password} onChange={setPassword} placeholder="Enter your password" autoComplete="new-password" />
        </Field>

        <div>
          <p className="u-label" style={{ marginBottom: 9 }}>Required confirmations</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <ConsentCheckbox id="confirm-age" checked={ageConfirmed} onChange={setAgeConfirmed}>
              I confirm that I am 18 years of age or older.
            </ConsentCheckbox>
            <ConsentCheckbox id="confirm-consent" checked={consentAccepted} onChange={setConsentAccepted}>
              I agree to the <PolicyPhrase label="Privacy Policy" view={POLICY_LINKS.privacy} onNav={onNav} /> and{" "}
              <PolicyPhrase label="Terms &amp; Conditions" view={POLICY_LINKS.terms} onNav={onNav} />.
            </ConsentCheckbox>
          </div>
          {(errors.ageConfirmed || errors.consentAccepted) && (
            <p style={{ color: "#B4483F", fontSize: 12.5, marginTop: 8 }}>{errors.ageConfirmed || errors.consentAccepted}</p>
          )}
        </div>

        <button type="submit" className="u-btn u-btn-primary u-focus" style={{ padding: "13px 0" }} disabled={!canSubmit}>
          {busy ? "Creating your account…" : "Create Account"}
        </button>

        {!canSubmit && !busy && (
          <p style={{ fontSize: 12, color: "var(--ink-faint)", textAlign: "center", marginTop: -8 }}>
            Please confirm both statements above to continue.
          </p>
        )}

        <div style={{ display: "flex", gap: 9, alignItems: "flex-start", background: "var(--surface-alt)", borderRadius: 13, padding: 14 }}>
          <Lock size={15} color="var(--primary)" style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
            Your email address is never displayed publicly, never attached to your stories, and never shown to other members or to professionals.
          </p>
        </div>
      </form>

      <SafetyDisclaimer variant="compact" style={{ marginTop: 20 }} />
    </AuthShell>
  );
}

/* ================================================================ *
 * Sign in
 * ================================================================ */

export function LoginPage({ onAuthenticated, onNav }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const result = await login({ email, password });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPassword("");
    onAuthenticated(result.user, { isNew: false });
  }

  return (
    <AuthShell
      icon={Lock}
      title="Welcome back"
      subtitle="Sign in to your anonymous account. Your email stays private — only your anonymous name is ever visible to others."
      footer={<>New here? <button onClick={() => onNav("signup")} className="u-btn u-btn-ghost u-btn-sm u-focus">Create an account</button></>}
    >
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 18 }} noValidate>
        <FormError>{errors.form}</FormError>

        <Field label="Email">
          <input className="u-input" type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>

        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} />
        </Field>

        <button type="submit" className="u-btn u-btn-primary u-focus" style={{ padding: "13px 0" }} disabled={busy}>
          {busy ? "Signing in…" : "Sign In"}
        </button>

        <button type="button" onClick={() => onNav("forgot")} className="u-btn u-btn-ghost u-btn-sm u-focus">
          Forgot your password?
        </button>
      </form>
    </AuthShell>
  );
}

/* ================================================================ *
 * Forgot / reset
 * ================================================================ */

export function ForgotPasswordPage({ onNav }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const result = await requestPasswordReset(email);
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  }

  if (sent) {
    return (
      <AuthShell
        icon={Mail}
        title="Check your email"
        subtitle="If an account exists for that address, we've sent a link to reset your password. The link expires in 30 minutes."
        footer={<button onClick={() => onNav("login")} className="u-btn u-btn-ghost u-btn-sm u-focus"><ArrowLeft size={14} /> Back to sign in</button>}
      >
        <div style={{ background: "var(--surface-alt)", borderRadius: 13, padding: 15, fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.6 }}>
          In this prototype no real email is sent. Open the <strong>Dev inbox</strong> panel in the bottom-left corner to pick up the reset link.
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      icon={Mail}
      title="Reset your password"
      subtitle="Enter the email address you signed up with and we'll send you a link to set a new password."
      footer={<button onClick={() => onNav("login")} className="u-btn u-btn-ghost u-btn-sm u-focus"><ArrowLeft size={14} /> Back to sign in</button>}
    >
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <FormError>{error}</FormError>
        <Field label="Email">
          <input className="u-input" type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <button type="submit" className="u-btn u-btn-primary u-focus" style={{ padding: "13px 0" }} disabled={busy || !email.trim()}>
          Send reset link
        </button>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage({ token, onNav, onDone }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (password !== confirm) {
      setErrors({ confirm: "Those two passwords don't match." });
      return;
    }
    setBusy(true);
    const result = await resetPassword({ token, password });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPassword("");
    setConfirm("");
    onDone();
  }

  return (
    <AuthShell
      icon={Lock}
      title="Choose a new password"
      subtitle="Once you've set it, you'll be signed out everywhere and can sign in again with the new password."
      footer={<button onClick={() => onNav("login")} className="u-btn u-btn-ghost u-btn-sm u-focus"><ArrowLeft size={14} /> Back to sign in</button>}
    >
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 18 }} noValidate>
        <FormError>{errors.form}</FormError>
        <Field label="New password" hint="At least 8 characters, including a letter and a number." error={errors.password}>
          <PasswordInput value={password} onChange={setPassword} placeholder="Enter a new password" autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          <PasswordInput value={confirm} onChange={setConfirm} placeholder="Repeat your new password" autoComplete="new-password" />
        </Field>
        <button type="submit" className="u-btn u-btn-primary u-focus" style={{ padding: "13px 0" }} disabled={busy || !password}>
          {busy ? "Updating…" : "Set new password"}
        </button>
      </form>
    </AuthShell>
  );
}

/* ================================================================ *
 * Email verification
 * ================================================================ */

export function VerifyEmailPage({ token, user, onVerified, onNav }) {
  const [state, setState] = useState(() => (token ? "checking" : "waiting"));
  const [error, setError] = useState(null);
  const startedToken = React.useRef(null);

  React.useEffect(() => {
    if (!token) return;
    if (startedToken.current === token) return;
    startedToken.current = token;
    verifyEmail(token).then((result) => {
    if (result.ok) {
      setState("done");
      onVerified(result.user);
    } else {
      setState("error");
      setError(result.error);
    }
    });
    // Run once per token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (state === "done") {
    return (
      <AuthShell
        icon={CheckCircle2}
        title="Your email is verified"
        subtitle="Thank you. Your account is fully set up, and your email address stays private."
      >
        <button onClick={() => onNav("dashboard")} className="u-btn u-btn-primary u-focus" style={{ width: "100%" }}>Go to my dashboard</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      icon={Mail}
      title={state === "error" ? "That link didn't work" : "Verify your email address"}
      subtitle={
        state === "error"
          ? error
          : "We've sent a verification link to the address you signed up with. You can keep using Unspoken in the meantime."
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {user && !user.emailVerified && (
          <button onClick={async () => { const result = await resendVerification(user.id); if (!result.ok) { setState('error'); setError(result.error); } }} className="u-btn u-btn-secondary u-focus" style={{ width: "100%" }}>
            Send the link again
          </button>
        )}
        <button onClick={() => onNav("dashboard")} className="u-btn u-btn-primary u-focus" style={{ width: "100%" }}>Continue</button>
        <div style={{ background: "var(--surface-alt)", borderRadius: 13, padding: 15, fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.6 }}>
          In this prototype no real email is sent. Open the <strong>Dev inbox</strong> panel in the bottom-left corner to pick up the verification link.
        </div>
      </div>
    </AuthShell>
  );
}
