import React, { useState } from "react";
import {
  Video, Phone, MessageCircle, Calendar, Clock, ArrowRight, CheckCircle2,
  ShieldCheck, Plus, X,
} from "lucide-react";
import { EmptyState, StatusPill, Field, RadioGroup } from "../../ui/primitives.jsx";
import { SafetyDisclaimer } from "../safety/SafetyDisclaimer.jsx";
import { COMMUNICATION } from "../../services/assessmentService.js";
import {
  listSessions, scheduleSession, setSessionStatus, cancelSession,
  assignProfessional, SESSION_STATUS, STATUS_ORDER,
} from "../../services/therapyService.js";

const MODALITY_ICON = {
  [COMMUNICATION.VIDEO]: Video,
  [COMMUNICATION.VOICE]: Phone,
  [COMMUNICATION.CHAT]: MessageCircle,
};

const MODALITY_OPTIONS = [
  { value: COMMUNICATION.VIDEO, label: "Video Call", icon: Video, description: "Secure video session." },
  { value: COMMUNICATION.VOICE, label: "Voice Call", icon: Phone, description: "Audio only, no camera." },
  { value: COMMUNICATION.CHAT, label: "Chat", icon: MessageCircle, description: "Private written messages." },
];

function formatWhen(ts) {
  return new Date(ts).toLocaleString(undefined, {
    weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

function defaultSlot() {
  const d = new Date(Date.now() + 24 * 3600000);
  d.setMinutes(0, 0, 0);
  return { date: d.toISOString().slice(0, 10), time: "10:00" };
}

function ScheduleForm({ defaultModality, onSchedule, onCancel }) {
  const slot = defaultSlot();
  const [modality, setModality] = useState(defaultModality || COMMUNICATION.VIDEO);
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);

  function submit(e) {
    e.preventDefault();
    const when = new Date(`${date}T${time}`);
    if (Number.isNaN(when.getTime())) {
      setError("Please choose a valid date and time.");
      return;
    }
    if (when.getTime() < Date.now() - 60000) {
      setError("Please choose a time in the future.");
      return;
    }
    onSchedule({ modality, scheduledFor: when.getTime(), note });
  }

  return (
    <form onSubmit={submit} className="u-card u-fadein" style={{ padding: 26, display: "flex", flexDirection: "column", gap: 18, marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <p className="u-display" style={{ fontSize: 18, fontWeight: 650 }}>Schedule a session</p>
        <button type="button" onClick={onCancel} className="u-focus" style={{ background: "var(--surface-alt)", border: "none", borderRadius: 999, width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <X size={14} />
        </button>
      </div>

      <Field label="How would you like to talk?">
        <RadioGroup name="modality" value={modality} options={MODALITY_OPTIONS} onChange={setModality} />
      </Field>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Date">
          <input className="u-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} min={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Time">
          <input className="u-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>

      <Field label="Anything you want to flag beforehand?" optional>
        <textarea className="u-textarea" rows={2} placeholder="Optional note for your professional" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      {error && <p style={{ color: "#B4483F", fontSize: 12.5 }}>{error}</p>}

      <button type="submit" className="u-btn u-btn-primary u-focus">Confirm session</button>
    </form>
  );
}

function SessionCard({ session, onOpenCall, onOpenChat, onAdvance, onCancel }) {
  const Icon = MODALITY_ICON[session.modality] ?? MessageCircle;
  const isChat = session.modality === COMMUNICATION.CHAT;
  const done = session.status === SESSION_STATUS.COMPLETED;
  const stepIndex = STATUS_ORDER.indexOf(session.status);

  return (
    <div className="u-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 13, background: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Icon size={18} color="var(--primary)" />
          </span>
          <div>
            <p style={{ fontWeight: 700, fontSize: 15 }}>{session.modality}</p>
            <p style={{ fontSize: 12.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
              <Calendar size={12} /> {formatWhen(session.scheduledFor)}
            </p>
          </div>
        </div>
        <StatusPill status={session.status} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 9, paddingBottom: 2 }}>
        <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--green-soft)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CheckCircle2 size={13} color="var(--green-deep)" />
        </span>
        <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>
          <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{session.professionalName}</strong> · {session.professionalCredential}
        </p>
      </div>

      {/* Status track */}
      <div style={{ display: "flex", gap: 4 }}>
        {STATUS_ORDER.map((s, i) => (
          <div key={s} style={{ flex: 1, height: 3, borderRadius: 999, background: i <= stepIndex ? "var(--primary)" : "var(--border)" }} title={s} />
        ))}
      </div>

      {session.note && (
        <p style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.6, background: "var(--surface-alt)", borderRadius: 11, padding: 12 }}>
          {session.note}
        </p>
      )}

      <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
        {!done && isChat && (
          <button onClick={() => onOpenChat(session)} className="u-btn u-btn-primary u-btn-sm u-focus">
            <MessageCircle size={14} /> Open chat
          </button>
        )}
        {!done && !isChat && (
          <button onClick={() => onOpenCall(session)} className="u-btn u-btn-primary u-btn-sm u-focus">
            <Icon size={14} /> {session.status === SESSION_STATUS.ACTIVE ? "Rejoin session" : "Start session"}
          </button>
        )}
        {done && (
          <button onClick={() => onOpenChat(session)} className="u-btn u-btn-secondary u-btn-sm u-focus">
            <MessageCircle size={14} /> View messages
          </button>
        )}
        {session.status === SESSION_STATUS.SCHEDULED && (
          <button onClick={() => onAdvance(session, SESSION_STATUS.WAITING)} className="u-btn u-btn-secondary u-btn-sm u-focus">
            <Clock size={13} /> Check in early
          </button>
        )}
        {!done && (
          <button onClick={() => onCancel(session)} className="u-btn u-btn-danger u-btn-sm u-focus" style={{ marginLeft: "auto" }}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

export function SessionsPage({ user, assessment, onNav, onOpenCall, onOpenChat, onToast }) {
  const [sessions, setSessions] = useState(() => listSessions(user.id));
  const [scheduling, setScheduling] = useState(false);
  const professional = assignProfessional(user.id);

  function refresh() {
    setSessions(listSessions(user.id));
  }

  function handleSchedule(details) {
    scheduleSession({ userId: user.id, ...details });
    setScheduling(false);
    refresh();
    onToast("Your session has been scheduled.");
  }

  function handleAdvance(session, status) {
    setSessionStatus(user.id, session.id, status);
    refresh();
  }

  function handleCancel(session) {
    cancelSession(user.id, session.id);
    refresh();
    onToast("Session cancelled.");
  }

  const upcoming = sessions.filter((s) => s.status !== SESSION_STATUS.COMPLETED);
  const past = sessions.filter((s) => s.status === SESSION_STATUS.COMPLETED);

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 720 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14, marginBottom: 10 }}>
        <div>
          <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650 }}>Professional support</h1>
          <p style={{ fontSize: 13.5, color: "var(--green-deep)", display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
            <ShieldCheck size={14} /> Private between you and your professional
          </p>
        </div>
        {!scheduling && (
          <button onClick={() => setScheduling(true)} className="u-btn u-btn-primary u-focus">
            <Plus size={15} /> Schedule a session
          </button>
        )}
      </div>

      <div className="u-card" style={{ padding: 20, margin: "22px 0", display: "flex", gap: 14, alignItems: "center", background: "var(--surface-alt)" }}>
        <span style={{ width: 44, height: 44, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CheckCircle2 size={20} color="var(--green-deep)" />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontWeight: 700, fontSize: 15 }}>{professional.name}</p>
          <p style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5 }}>{professional.credential} · {professional.focus}</p>
        </div>
        <span className="u-badge-pro" style={{ flexShrink: 0 }}><CheckCircle2 size={12} /> Verified</span>
      </div>

      {assessment && (
        <p style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 22, display: "flex", alignItems: "center", gap: 7 }}>
          <CheckCircle2 size={14} color="var(--green-deep)" />
          Your assessment was completed on {new Date(assessment.completedAt).toLocaleDateString()}.
          <button onClick={() => onNav("assessment")} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ padding: "2px 8px" }}>Update it</button>
        </p>
      )}

      {scheduling && (
        <ScheduleForm
          defaultModality={assessment?.communication}
          onSchedule={handleSchedule}
          onCancel={() => setScheduling(false)}
        />
      )}

      {upcoming.length === 0 && !scheduling ? (
        <EmptyState
          icon={Calendar}
          title="No sessions booked yet"
          body="When you're ready, schedule a video call, voice call, or chat with your professional."
          action={<button onClick={() => setScheduling(true)} className="u-btn u-btn-primary u-focus">Schedule a session <ArrowRight size={15} /></button>}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {upcoming.map((s) => (
            <SessionCard key={s.id} session={s} onOpenCall={onOpenCall} onOpenChat={onOpenChat} onAdvance={handleAdvance} onCancel={handleCancel} />
          ))}
        </div>
      )}

      {past.length > 0 && (
        <>
          <p className="u-display" style={{ fontSize: 18, fontWeight: 650, margin: "34px 0 14px" }}>Past sessions</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {past.map((s) => (
              <SessionCard key={s.id} session={s} onOpenCall={onOpenCall} onOpenChat={onOpenChat} onAdvance={handleAdvance} onCancel={handleCancel} />
            ))}
          </div>
        </>
      )}

      <SafetyDisclaimer style={{ marginTop: 30 }} />
    </div>
  );
}

export default SessionsPage;
