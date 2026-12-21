import React, { useState } from "react";
import { Mail, X, Trash2 } from "lucide-react";
import { devOutbox, clearDevOutbox, refreshDevOutbox, DEMO_ACCOUNTS } from "../../services/authService.js";

/* Stands in for an email service while this is a frontend-only prototype.
 *
 * Verification and password-reset tokens would normally arrive by email. Here
 * they are surfaced in this panel, which renders only under `import.meta.env.DEV`
 * and is stripped from a production build. Applying a token is a button press
 * rather than a link, so no token is ever placed in the address bar or in
 * browser history. */

export function DevInbox({ onApplyToken }) {
  const [open, setOpen] = useState(false);
  const [, forceRender] = useState(0);

  if (!import.meta.env?.DEV) return null;

  const items = devOutbox();

  async function refresh() {
    await refreshDevOutbox();
    forceRender((n) => n + 1);
  }

  if (!open) {
    return (
      <button
        onClick={() => { setOpen(true); refresh(); }}
        className="u-focus"
        style={{
          position: "fixed", bottom: 20, left: 20, zIndex: 150, background: "#fff",
          border: "1px dashed var(--lavender)", borderRadius: 999, padding: "9px 15px",
          display: "flex", alignItems: "center", gap: 8, cursor: "pointer",
          fontSize: 12.5, fontWeight: 600, color: "var(--ink-soft)",
          boxShadow: "0 10px 24px -14px rgba(38,42,59,.3)",
        }}
      >
        <Mail size={15} color="var(--primary)" />
        Dev inbox
        {items.length > 0 && (
          <span style={{ background: "var(--primary)", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: 999, padding: "1px 6px" }}>
            {items.length}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      className="u-card"
      style={{
        position: "fixed", bottom: 20, left: 20, zIndex: 150, width: "min(92vw, 330px)",
        padding: 18, border: "1px dashed var(--lavender)", maxHeight: "70vh", overflowY: "auto",
        boxShadow: "0 18px 44px -20px rgba(38,42,59,.4)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <p style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 7 }}>
          <Mail size={15} color="var(--primary)" /> Dev inbox
        </p>
        <button onClick={() => setOpen(false)} className="u-focus" style={{ background: "var(--surface-alt)", border: "none", borderRadius: 999, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <X size={14} />
        </button>
      </div>
      <p style={{ fontSize: 11.5, color: "var(--ink-faint)", lineHeight: 1.55, marginBottom: 14 }}>
        Development only. Emails aren't sent in this prototype, so verification and reset links appear here instead.
      </p>

      {items.length === 0 ? (
        <p style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "14px 0" }}>Nothing yet. Sign up or request a password reset.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          {items.map((item) => (
            <div key={item.id} style={{ background: "var(--surface-alt)", borderRadius: 11, padding: 11 }}>
              <p style={{ fontSize: 12, fontWeight: 700, marginBottom: 3 }}>
                {item.kind === "verify" ? "Verify your email" : "Reset your password"}
              </p>
              <p style={{ fontSize: 11, color: "var(--ink-faint)", marginBottom: 8 }}>
                {new Date(item.at).toLocaleTimeString()}
              </p>
              <button
                onClick={() => { onApplyToken(item.kind, item.token); setOpen(false); }}
                className="u-btn u-btn-primary u-btn-sm u-focus"
                style={{ width: "100%" }}
              >
                Open link
              </button>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <button onClick={() => { clearDevOutbox(); refresh(); }} className="u-btn u-btn-secondary u-btn-sm u-focus" style={{ width: "100%", marginBottom: 14 }}>
          <Trash2 size={13} /> Clear
        </button>
      )}

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
        <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8 }}>
          Demo accounts
        </p>
        {DEMO_ACCOUNTS.map((a) => (
          <div key={a.email} style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 7, lineHeight: 1.5 }}>
            <strong style={{ color: "var(--ink)" }}>{a.label}</strong><br />
            {a.email}<br />
            {a.password}
          </div>
        ))}
      </div>
    </div>
  );
}

export default DevInbox;
