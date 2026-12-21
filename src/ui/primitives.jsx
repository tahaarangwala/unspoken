import React from "react";
import { X } from "lucide-react";

/* Shared UI primitives.
   These were previously declared inside App.jsx and are unchanged apart from
   being exported, so that feature modules can reuse the same look and feel.
   All styling still comes from the global <style> block rendered by App.jsx.
   `avatarColor` lives in ./avatar.js so this file exports components only. */

export function CategoryChip({ label, active, onClick }) {
  return (
    <button onClick={onClick} className={`u-chip u-focus ${active ? "u-chip-active" : "u-chip-outline"}`} style={{ cursor: "pointer" }}>
      {label}
    </button>
  );
}

export function EmptyState({ icon: Icon, title, body, action }) {
  return (
    <div className="u-fadein" style={{ textAlign: "center", padding: "64px 24px", border: "1px dashed var(--border)", borderRadius: 22, background: "var(--surface-alt)" }}>
      <div style={{ width: 52, height: 52, borderRadius: 16, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", border: "1px solid var(--border)" }}>
        <Icon size={22} color="var(--primary)" />
      </div>
      <p className="u-display" style={{ fontSize: 19, fontWeight: 600, marginBottom: 6 }}>{title}</p>
      <p style={{ color: "var(--ink-soft)", fontSize: 14.5, maxWidth: 380, margin: "0 auto 18px" }}>{body}</p>
      {action}
    </div>
  );
}

export function ModalShell({ onClose, children, width = 440 }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(38,42,59,0.45)", backdropFilter: "blur(2px)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
      <div onClick={(e) => e.stopPropagation()} className="u-modalin u-card" style={{ width: "100%", maxWidth: width, padding: 26, position: "relative", maxHeight: "88vh", overflowY: "auto" }}>
        <button onClick={onClose} className="u-focus" style={{ position: "absolute", top: 16, right: 16, background: "var(--surface-alt)", border: "none", borderRadius: 999, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <X size={16} />
        </button>
        {children}
      </div>
    </div>
  );
}

export function ConfirmModal({ title, body, confirmLabel, onCancel, onConfirm, danger }) {
  return (
    <ModalShell onClose={onCancel}>
      <p className="u-display" style={{ fontSize: 19, fontWeight: 650, marginBottom: 8 }}>{title}</p>
      <p style={{ color: "var(--ink-soft)", fontSize: 14, marginBottom: 20, lineHeight: 1.6 }}>{body}</p>
      <div style={{ display: "flex", gap: 10 }}>
        <button className="u-btn u-btn-secondary u-focus" style={{ flex: 1 }} onClick={onCancel}>Cancel</button>
        <button className={`u-btn u-focus ${danger ? "u-btn-danger" : "u-btn-primary"}`} style={{ flex: 1 }} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </ModalShell>
  );
}

export function Toggle({ checked, onChange }) {
  return (
    <button onClick={onChange} className="u-focus" style={{ width: 42, height: 24, borderRadius: 999, background: checked ? "var(--primary)" : "var(--border)", border: "none", cursor: "pointer", position: "relative", transition: "background .15s ease", flexShrink: 0 }}>
      <span style={{ position: "absolute", top: 3, left: checked ? 21 : 3, width: 18, height: 18, borderRadius: "50%", background: "#fff", transition: "left .15s ease", boxShadow: "0 1px 3px rgba(0,0,0,.25)" }} />
    </button>
  );
}

/* ---------- additions used by the new feature modules ---------- */

/* A checkbox that is never pre-selected: `checked` is always driven by caller state. */
export function ConsentCheckbox({ id, checked, onChange, children }) {
  return (
    <label
      htmlFor={id}
      style={{
        display: "flex", alignItems: "flex-start", gap: 11, padding: "12px 14px", borderRadius: 13, cursor: "pointer",
        border: `1px solid ${checked ? "var(--primary)" : "var(--border)"}`,
        background: checked ? "var(--primary-light)" : "#fff",
        transition: "border-color .15s ease, background .15s ease",
      }}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: "var(--primary)", width: 17, height: 17, marginTop: 1, flexShrink: 0, cursor: "pointer" }}
      />
      <span style={{ fontSize: 13.5, lineHeight: 1.55, color: "var(--ink)" }}>{children}</span>
    </label>
  );
}

const STATUS_TONES = {
  Safe: { bg: "var(--green-soft)", fg: "var(--green-deep)" },
  "Needs Review": { bg: "#FDF3E2", fg: "#8A6224" },
  Restricted: { bg: "#FBEEEC", fg: "#B4483F" },
  Banned: { bg: "#F4E4E2", fg: "#8E322B" },
  Blocked: { bg: "#FBEEEC", fg: "#B4483F" },
  Scheduled: { bg: "var(--primary-light)", fg: "var(--primary-deep)" },
  "Waiting for professional": { bg: "#FDF3E2", fg: "#8A6224" },
  "Session Active": { bg: "var(--green-soft)", fg: "var(--green-deep)" },
  "Session Completed": { bg: "var(--surface-alt)", fg: "var(--ink-soft)" },
};

export function StatusPill({ status, icon: Icon }) {
  const tone = STATUS_TONES[status] || { bg: "var(--surface-alt)", fg: "var(--ink-soft)" };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 700, background: tone.bg, color: tone.fg, whiteSpace: "nowrap" }}>
      {Icon && <Icon size={12} />} {status}
    </span>
  );
}

export function Field({ label, hint, error, children, optional }) {
  return (
    <div>
      <label className="u-label">
        {label}
        {optional && <span style={{ fontWeight: 500, color: "var(--ink-faint)" }}> · optional</span>}
      </label>
      {hint && <p style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: -2, marginBottom: 7, lineHeight: 1.5 }}>{hint}</p>}
      {children}
      {error && <p style={{ color: "#B4483F", fontSize: 12.5, marginTop: 6 }}>{error}</p>}
    </div>
  );
}

export function RadioGroup({ name, value, options, onChange, columns }) {
  return (
    <div style={{ display: columns ? "grid" : "flex", gridTemplateColumns: columns ? `repeat(${columns}, 1fr)` : undefined, flexDirection: columns ? undefined : "column", gap: 8 }}>
      {options.map((o) => {
        const val = typeof o === "string" ? o : o.value;
        const label = typeof o === "string" ? o : o.label;
        const desc = typeof o === "string" ? null : o.description;
        const Icon = typeof o === "string" ? null : o.icon;
        return (
          <label
            key={val}
            style={{
              display: "flex", alignItems: desc ? "flex-start" : "center", gap: 10, padding: "10px 12px", borderRadius: 12,
              border: `1px solid ${value === val ? "var(--primary)" : "var(--border)"}`,
              background: value === val ? "var(--primary-light)" : "#fff", cursor: "pointer", fontSize: 14,
            }}
          >
            <input type="radio" name={name} checked={value === val} onChange={() => onChange(val)} style={{ accentColor: "var(--primary)", marginTop: desc ? 3 : 0, flexShrink: 0 }} />
            <span>
              <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: desc ? 600 : 400 }}>
                {Icon && <Icon size={15} color="var(--primary)" />}
                {label}
              </span>
              {desc && <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-soft)", marginTop: 3, lineHeight: 1.5 }}>{desc}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function CheckboxGroup({ values, options, onToggle }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => {
        const on = values.includes(o);
        return (
          <button
            key={o}
            type="button"
            onClick={() => onToggle(o)}
            className={`u-chip u-focus ${on ? "u-chip-active" : "u-chip-outline"}`}
            style={{ cursor: "pointer" }}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function StepBar({ step, labels }) {
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 24 }}>
      {labels.map((l, i) => (
        <div key={l} style={{ flex: 1 }}>
          <div style={{ height: 4, borderRadius: 999, background: i <= step ? "var(--primary)" : "var(--border)", transition: "background .25s ease" }} />
          <p style={{ fontSize: 11.5, marginTop: 7, color: i === step ? "var(--primary-deep)" : "var(--ink-faint)", fontWeight: i === step ? 700 : 500 }}>{l}</p>
        </div>
      ))}
    </div>
  );
}
