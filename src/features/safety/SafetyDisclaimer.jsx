import React from "react";
import { HeartHandshake, Info } from "lucide-react";

/* The standing disclaimer, in one place so the wording stays identical
 * everywhere it appears. Three points, always: automated moderation is not a
 * clinician, this is not an emergency service, and an emergency means
 * contacting someone who can actually help right now. */

const DISCLAIMER_POINTS = [
  "AI moderation helps keep this space safe, but it is not a mental-health professional and cannot assess your situation.",
  "Unspoken is not an emergency service and no one here is monitoring messages in real time.",
  "If you are in immediate danger, please contact your local emergency services, a crisis line, or a trusted adult or professional right now.",
];

export function SafetyDisclaimer({ variant = "full", style }) {
  if (variant === "compact") {
    return (
      <p style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "var(--ink-faint)", lineHeight: 1.6, ...style }}>
        <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          AI moderation is not a replacement for a mental-health professional, and Unspoken is not an emergency service.
          In an emergency, contact your local emergency services or a trusted adult.
        </span>
      </p>
    );
  }

  return (
    <div
      className="u-card"
      style={{ padding: 18, background: "var(--green-soft)", border: "1px solid #D6ECE1", display: "flex", gap: 13, ...style }}
    >
      <HeartHandshake size={19} color="var(--green-deep)" style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <p style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 7 }}>Before you begin</p>
        <ul style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {DISCLAIMER_POINTS.map((point) => (
            <li key={point} style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.6, display: "flex", gap: 8 }}>
              <span style={{ color: "var(--green-deep)", flexShrink: 0 }}>•</span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default SafetyDisclaimer;
