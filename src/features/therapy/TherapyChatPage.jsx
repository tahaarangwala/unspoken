import React, { useState, useEffect, useRef } from "react";
import { Send, ArrowLeft, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { StatusPill } from "../../ui/primitives.jsx";
import { SafetyDisclaimer } from "../safety/SafetyDisclaimer.jsx";
import { analyze, ACTION } from "../../moderation/aiSupervisor.js";
import { getThread, appendMessage, simulatedReply, SESSION_STATUS } from "../../services/therapyService.js";

/* Private one-to-one thread between a member and their assigned professional.
 *
 * Messages are screened by the AI Supervisor on send, exactly like community
 * posts — with the same carve-out. Someone telling their therapist they are
 * struggling is the entire point of the thread, so self-harm language surfaces
 * support and is delivered; only abuse aimed at the professional is blocked. */

function Bubble({ message, professionalName }) {
  const mine = message.from === "user";
  return (
    <div style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
      <div style={{ maxWidth: "76%" }}>
        {!mine && (
          <p style={{ fontSize: 11.5, color: "var(--ink-faint)", marginBottom: 5, display: "flex", alignItems: "center", gap: 5, paddingLeft: 4 }}>
            <CheckCircle2 size={11} color="var(--green-deep)" /> {professionalName}
          </p>
        )}
        <div
          style={{
            background: mine ? "var(--primary)" : "#fff",
            color: mine ? "#fff" : "var(--ink)",
            border: mine ? "none" : "1px solid var(--border)",
            borderRadius: 16,
            borderBottomRightRadius: mine ? 5 : 16,
            borderBottomLeftRadius: mine ? 16 : 5,
            padding: "11px 15px",
            fontSize: 14.5,
            lineHeight: 1.6,
            whiteSpace: "pre-line",
          }}
        >
          {message.text}
        </div>
        <p style={{ fontSize: 11, color: "var(--ink-faint)", marginTop: 5, textAlign: mine ? "right" : "left", paddingInline: 4 }}>
          {new Date(message.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          {message.flagged && mine && " · flagged for review"}
        </p>
      </div>
    </div>
  );
}

export function TherapyChatPage({ user, session, onBack, onModerated, onToast }) {
  const [thread, setThread] = useState(() => getThread(user.id, session.threadId));
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const endRef = useRef(null);
  const replyCount = useRef(0);

  const messages = thread?.messages ?? [];
  // A finished call doesn't close the conversation. Being able to message your
  // professional between sessions is the normal case, not an edge case.
  const sessionFinished = session.status === SESSION_STATUS.COMPLETED;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, typing]);

  // A greeting so an empty thread doesn't feel like a dead end. The stored
  // thread is re-read here rather than trusting the render closure, so
  // StrictMode's double-invoked effect can't post it twice.
  useEffect(() => {
    const current = getThread(user.id, session.threadId);
    if (!current || current.messages.length > 0) return;

    const updated = appendMessage(user.id, session.threadId, {
      from: "professional",
      text: `Hi — I'm ${session.professionalName}. I've read through your assessment, so you don't need to explain it all again. Whenever you're ready, tell me how this week has been.`,
    });
    if (updated) setThread({ ...updated });
    // Once, on first open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function send() {
    const text = draft.trim();
    if (!text) return;

    const result = analyze(text, { surface: "message" });

    // Abuse aimed at the professional is blocked; distress is not.
    if (result.action === ACTION.BLOCK) {
      onModerated(result, { surface: "message", text, blocked: true });
      return;
    }

    const updated = appendMessage(user.id, session.threadId, {
      from: "user",
      text,
      flagged: result.action === ACTION.FLAG,
    });
    if (!updated) {
      onToast("This conversation isn't available.");
      return;
    }
    setThread({ ...updated });
    setDraft("");

    if (result.action !== ACTION.ALLOW) {
      onModerated(result, { surface: "message", text, blocked: false });
    }

    setTyping(true);
    setTimeout(() => {
      const withReply = appendMessage(user.id, session.threadId, {
        from: "professional",
        text: simulatedReply(replyCount.current++),
        simulated: true,
      });
      setTyping(false);
      if (withReply) setThread({ ...withReply });
    }, 1800);
  }

  if (!thread) {
    return (
      <div className="u-container" style={{ paddingTop: 60, paddingBottom: 90, maxWidth: 680 }}>
        <p style={{ color: "var(--ink-soft)" }}>This conversation isn't available.</p>
      </div>
    );
  }

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 30, paddingBottom: 60, maxWidth: 680 }}>
      <button onClick={onBack} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ marginBottom: 14, padding: "6px 4px" }}>
        <ArrowLeft size={15} /> Back to sessions
      </button>

      <div className="u-card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", height: "min(72vh, 660px)" }}>
        {/* Header */}
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 12, background: "#fff", flexWrap: "wrap" }}>
          <span style={{ width: 38, height: 38, borderRadius: "50%", background: "var(--green-soft)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <CheckCircle2 size={18} color="var(--green-deep)" />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontWeight: 700, fontSize: 15 }}>{session.professionalName}</p>
            <p style={{ fontSize: 12, color: "var(--ink-soft)" }}>{session.professionalCredential}</p>
          </div>
          <StatusPill status={session.status} />
        </div>

        <div style={{ padding: "9px 20px", background: "var(--primary-light)", display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--primary-deep)" }}>
          <Lock size={12} />
          Private conversation. Your email and real identity are never shared here.
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 14, background: "var(--bg)" }}>
          {messages.map((m) => (
            <Bubble key={m.id} message={m} professionalName={session.professionalName} />
          ))}
          {typing && (
            <p style={{ fontSize: 12.5, color: "var(--ink-faint)", fontStyle: "italic", paddingLeft: 4 }}>
              {session.professionalName} is typing…
            </p>
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <div style={{ borderTop: "1px solid var(--border)", padding: 14, background: "#fff" }}>
          {sessionFinished && (
            <p style={{ fontSize: 12, color: "var(--ink-faint)", marginBottom: 10, textAlign: "center" }}>
              This session is complete — you can still message {session.professionalName} here.
            </p>
          )}
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <textarea
              className="u-textarea"
              rows={2}
              placeholder="Write a message…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              style={{ flex: 1 }}
            />
            <button onClick={send} className="u-btn u-btn-primary u-focus" style={{ height: 44 }} disabled={!draft.trim()}>
              <Send size={15} />
            </button>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", marginTop: 14, fontSize: 12.5, color: "var(--green-deep)" }}>
        <ShieldCheck size={14} /> Replies in this prototype are simulated, not from a real clinician.
      </div>

      <SafetyDisclaimer variant="compact" style={{ marginTop: 14 }} />
    </div>
  );
}

export default TherapyChatPage;
