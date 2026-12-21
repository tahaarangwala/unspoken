import React from "react";
import { HeartHandshake, Phone, ShieldAlert, Info, ArrowRight } from "lucide-react";
import { ModalShell } from "../../ui/primitives.jsx";
import { ACTION } from "../../moderation/aiSupervisor.js";
import { SafetyDisclaimer } from "./SafetyDisclaimer.jsx";

/* What the person sees after the AI Supervisor has looked at their text.
 *
 * Two things this component is careful about:
 *
 * 1. A crisis response is never a wall. When self-harm language is detected
 *    the user is offered support *and* can still continue. Refusing to let
 *    someone speak about their pain is the opposite of what this site is for.
 *
 * 2. A block is stated plainly and without shaming. It says what happened and
 *    what to change, and their text is never discarded. */

function CrisisPanel({ acute }) {
  return (
    <div style={{ background: "var(--green-soft)", border: "1px solid #D6ECE1", borderRadius: 16, padding: 18, marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <span style={{ width: 34, height: 34, borderRadius: 12, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <HeartHandshake size={18} color="var(--green-deep)" />
        </span>
        <p style={{ fontWeight: 700, fontSize: 14.5 }}>
          {acute ? "Please reach out to someone right now" : "You don't have to carry this alone"}
        </p>
      </div>
      <p style={{ fontSize: 13.5, color: "var(--ink)", lineHeight: 1.65, marginBottom: 12 }}>
        {acute
          ? "What you've written suggests you may be in immediate danger. Please contact emergency services or a crisis line now — they are there for exactly this, at any hour."
          : "It sounds like you're going through something painful. Talking to someone trained to help can make a real difference, and reaching out is not an overreaction."}
      </p>
      <div style={{ background: "#fff", borderRadius: 12, padding: 14, fontSize: 13.5, marginBottom: 12 }}>
        <p style={{ fontWeight: 600, marginBottom: 4 }}>In the US, call or text 988</p>
        <p style={{ color: "var(--ink-soft)", lineHeight: 1.6 }}>
          The 988 Suicide &amp; Crisis Lifeline is free, confidential and available 24/7. Outside the US, please contact your local emergency services or crisis line.
        </p>
      </div>
      <a href="tel:988" className="u-btn u-btn-primary u-focus" style={{ width: "100%" }}>
        <Phone size={16} /> Get immediate help
      </a>
    </div>
  );
}

/**
 * @param {object} props
 * @param {object} props.result   verdict from analyze()
 * @param {Function} props.onClose
 * @param {Function} [props.onContinue] present when the content can still be posted
 * @param {Function} [props.onGetSupport] routes to professional support
 * @param {string} [props.continueLabel]
 */
export function ModerationNotice({ result, onClose, onContinue, onGetSupport, continueLabel = "Post anyway" }) {
  const blocked = result.action === ACTION.BLOCK;
  const acute = result.crisisLevel === "acute";

  return (
    <ModalShell onClose={onClose} width={500}>
      {result.supportive && <CrisisPanel acute={acute} />}

      {blocked && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 12, background: "#FBEEEC", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <ShieldAlert size={18} color="#B4483F" />
            </span>
            <p className="u-display" style={{ fontSize: 18, fontWeight: 650 }}>This can't be posted</p>
          </div>
          <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 12 }}>
            {result.reason} Unspoken has to stay safe for people who are already having a hard time, so language aimed at hurting someone else isn't allowed here.
          </p>
          <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.65 }}>
            Your text hasn't been deleted — you can edit it and try again. If you're angry or hurting, that's welcome here; it just needs to be said without aiming it at another person.
          </p>
        </div>
      )}

      {result.action === ACTION.FLAG && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 12, background: "#FDF3E2", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Info size={18} color="#8A6224" />
            </span>
            <p className="u-display" style={{ fontSize: 18, fontWeight: 650 }}>Posted, and flagged for review</p>
          </div>
          <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.65 }}>
            {result.reason} It's visible now, and a moderator will take a look. If it's fine, nothing happens.
          </p>
        </div>
      )}

      {result.categories.length > 0 && !result.supportive && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 18 }}>
          {result.categories.map((c) => (
            <span key={c.id} className="u-chip u-chip-outline" style={{ fontSize: 11.5 }}>{c.label}</span>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {onGetSupport && result.supportive && (
          <button onClick={onGetSupport} className="u-btn u-btn-primary u-focus" style={{ flex: "1 1 180px" }}>
            Talk to a professional <ArrowRight size={15} />
          </button>
        )}
        {onContinue && !blocked && (
          <button onClick={onContinue} className="u-btn u-btn-secondary u-focus" style={{ flex: "1 1 140px" }}>
            {continueLabel}
          </button>
        )}
        <button onClick={onClose} className="u-btn u-btn-secondary u-focus" style={{ flex: "1 1 120px" }}>
          {blocked ? "Edit my message" : "Close"}
        </button>
      </div>

      <SafetyDisclaimer variant="compact" style={{ marginTop: 18 }} />
    </ModalShell>
  );
}

/* Shown when an account is Restricted or Banned and tries to post. */
export function RestrictionNotice({ status, reason, onClose }) {
  return (
    <ModalShell onClose={onClose} width={460}>
      <div style={{ width: 44, height: 44, borderRadius: 14, background: "#FBEEEC", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
        <ShieldAlert size={22} color="#B4483F" />
      </div>
      <p className="u-display" style={{ fontSize: 20, fontWeight: 650, marginBottom: 10 }}>
        {status === "Banned" ? "This account is suspended" : "Posting is paused"}
      </p>
      <p style={{ fontSize: 14.5, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 18 }}>{reason}</p>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 18 }}>
        If you're going through something difficult, support is still available to you — this doesn't change that.
      </p>
      <button onClick={onClose} className="u-btn u-btn-primary u-focus" style={{ width: "100%" }}>Understood</button>
      <SafetyDisclaimer variant="compact" style={{ marginTop: 16 }} />
    </ModalShell>
  );
}

export default ModerationNotice;
