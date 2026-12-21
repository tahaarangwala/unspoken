import React, { useState, useEffect, useRef } from "react";
import {
  Mic, MicOff, Video, VideoOff, PhoneOff, ArrowLeft, User, Loader,
  MessageCircle, ShieldCheck,
} from "lucide-react";
import { StatusPill } from "../../ui/primitives.jsx";
import { SafetyDisclaimer } from "../safety/SafetyDisclaimer.jsx";
import { callProvider, CALL_STATE } from "./callProvider.js";
import { COMMUNICATION } from "../../services/assessmentService.js";
import { SESSION_STATUS } from "../../services/therapyService.js";

/* The video/voice session surface.
 *
 * This is the real frontend: layout, controls, connection lifecycle and status
 * handling all work. What it does NOT have is a real-time provider behind it —
 * every provider interaction goes through `callProvider`, which currently ships
 * a simulated implementation. See callProvider.js for the interface to
 * implement when connecting Daily, LiveKit, Twilio or similar. */

const STATE_COPY = {
  [CALL_STATE.IDLE]: { label: "Ready to join", tone: "var(--ink-soft)" },
  [CALL_STATE.REQUESTING_MEDIA]: { label: "Checking your camera and microphone…", tone: "var(--ink-soft)" },
  [CALL_STATE.CONNECTING]: { label: "Connecting securely…", tone: "var(--ink-soft)" },
  [CALL_STATE.WAITING]: { label: "Waiting for your professional to join…", tone: "#8A6224" },
  [CALL_STATE.CONNECTED]: { label: "Connected", tone: "var(--green-deep)" },
  [CALL_STATE.RECONNECTING]: { label: "Reconnecting…", tone: "#8A6224" },
  [CALL_STATE.ENDED]: { label: "Session ended", tone: "var(--ink-soft)" },
  [CALL_STATE.FAILED]: { label: "Couldn't connect", tone: "#B4483F" },
};

const STATE_TO_SESSION_STATUS = {
  [CALL_STATE.WAITING]: SESSION_STATUS.WAITING,
  [CALL_STATE.CONNECTED]: SESSION_STATUS.ACTIVE,
  [CALL_STATE.ENDED]: SESSION_STATUS.COMPLETED,
};

function Tile({ label, children, muted, style }) {
  return (
    <div
      style={{
        position: "relative", borderRadius: 18, overflow: "hidden", background: "#262A3B",
        display: "flex", alignItems: "center", justifyContent: "center", ...style,
      }}
    >
      {children}
      <div style={{ position: "absolute", left: 12, bottom: 12, display: "flex", alignItems: "center", gap: 7, background: "rgba(0,0,0,.45)", borderRadius: 999, padding: "5px 11px" }}>
        {muted && <MicOff size={12} color="#fff" />}
        <span style={{ color: "#fff", fontSize: 12, fontWeight: 600 }}>{label}</span>
      </div>
    </div>
  );
}

function Avatar({ size = 64, icon: Icon = User }) {
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: "rgba(255,255,255,.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Icon size={size / 2.4} color="rgba(255,255,255,.75)" />
    </div>
  );
}

export function CallRoom({ session, onBack, onOpenChat, onStatusChange, onToast }) {
  const isVideo = session.modality === COMMUNICATION.VIDEO;
  const [state, setState] = useState(CALL_STATE.IDLE);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(isVideo);
  const [remote, setRemote] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const stageRef = useRef(null);

  // Session status mirrors the call lifecycle, so the sessions list stays
  // truthful without the user having to update anything by hand.
  useEffect(() => {
    const mapped = STATE_TO_SESSION_STATUS[state];
    if (mapped) onStatusChange(session.id, mapped);
    // onStatusChange is stable enough for this prototype's shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, session.id]);

  useEffect(() => {
    if (state !== CALL_STATE.CONNECTED) return undefined;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [state]);

  useEffect(() => () => { callProvider.leave(); }, []);

  async function join() {
    const { roomRef } = await callProvider.createRoom(session.id, session.modality);
    if (stageRef.current) callProvider.attach(stageRef.current);
    await callProvider.join(roomRef, {
      modality: session.modality,
      professionalName: session.professionalName,
      onStateChange: setState,
      onRemoteParticipant: setRemote,
      onLocalChange: ({ muted: m, cameraOn: c }) => { setMuted(m); setCameraOn(c); },
    });
  }

  async function leave() {
    await callProvider.leave();
    setRemote(null);
    onToast("Session ended.");
  }

  const copy = STATE_COPY[state] ?? STATE_COPY[CALL_STATE.IDLE];
  const live = state === CALL_STATE.CONNECTED;
  const connecting = [CALL_STATE.REQUESTING_MEDIA, CALL_STATE.CONNECTING, CALL_STATE.WAITING].includes(state);
  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 30, paddingBottom: 80, maxWidth: 860 }}>
      <button onClick={onBack} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ marginBottom: 16, padding: "6px 4px" }}>
        <ArrowLeft size={15} /> Back to sessions
      </button>

      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <h1 className="u-display" style={{ fontSize: 24, fontWeight: 650 }}>
            {session.modality} with {session.professionalName}
          </h1>
          <p style={{ fontSize: 13, color: copy.tone, marginTop: 6, display: "flex", alignItems: "center", gap: 7 }}>
            {connecting && <Loader size={13} className="u-spin" />}
            {copy.label}
            {live && <span style={{ color: "var(--ink-faint)" }}>· {mmss}</span>}
          </p>
        </div>
        <StatusPill status={session.status} />
      </div>

      {/* Stage. A real provider renders its media tracks into stageRef. */}
      <div ref={stageRef} style={{ position: "relative", marginBottom: 20 }}>
        <Tile label={remote?.name ?? session.professionalName} style={{ aspectRatio: isVideo ? "16 / 9" : "21 / 9", minHeight: 240 }}>
          {live ? (
            <div style={{ textAlign: "center" }}>
              <Avatar size={80} />
              <p style={{ color: "rgba(255,255,255,.85)", fontSize: 14, fontWeight: 600, marginTop: 14 }}>{remote?.name ?? session.professionalName}</p>
              <p style={{ color: "rgba(255,255,255,.5)", fontSize: 12, marginTop: 4 }}>
                {isVideo ? "Video stream renders here" : "Audio connected"}
              </p>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: 24 }}>
              <Avatar size={64} />
              <p style={{ color: "rgba(255,255,255,.7)", fontSize: 13.5, marginTop: 14, maxWidth: 320 }}>
                {state === CALL_STATE.ENDED
                  ? "This session has ended."
                  : connecting
                    ? copy.label
                    : `Your ${session.modality.toLowerCase()} will appear here once you join.`}
              </p>
            </div>
          )}
        </Tile>

        {/* Self view, overlaid on the stage. */}
        {isVideo && (
          <Tile
            label="You"
            muted={muted}
            style={{
              position: "absolute", right: 14, bottom: 14, width: "clamp(110px, 24%, 168px)",
              aspectRatio: "16 / 10", border: "2px solid rgba(255,255,255,.22)", zIndex: 2,
            }}
          >
            {cameraOn ? <Avatar size={34} /> : <VideoOff size={20} color="rgba(255,255,255,.6)" />}
          </Tile>
        )}
      </div>

      {/* Controls */}
      <div className="u-card" style={{ padding: 18, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        {!live && state !== CALL_STATE.ENDED && !connecting && (
          <button onClick={join} className="u-btn u-btn-primary u-focus" style={{ padding: "13px 28px" }}>
            {isVideo ? <Video size={16} /> : <Mic size={16} />} Join session
          </button>
        )}

        {(live || connecting) && (
          <>
            <button
              onClick={() => { const next = !muted; setMuted(next); callProvider.setMuted(next); }}
              className={`u-btn u-focus ${muted ? "u-btn-danger" : "u-btn-secondary"}`}
              aria-pressed={muted}
            >
              {muted ? <MicOff size={16} /> : <Mic size={16} />} {muted ? "Unmute" : "Mute"}
            </button>

            {isVideo && (
              <button
                onClick={() => { const next = !cameraOn; setCameraOn(next); callProvider.setCameraEnabled(next); }}
                className={`u-btn u-focus ${cameraOn ? "u-btn-secondary" : "u-btn-danger"}`}
                aria-pressed={!cameraOn}
              >
                {cameraOn ? <Video size={16} /> : <VideoOff size={16} />} {cameraOn ? "Camera on" : "Camera off"}
              </button>
            )}

            <button onClick={leave} className="u-btn u-focus" style={{ background: "#B4483F", color: "#fff" }}>
              <PhoneOff size={16} /> End session
            </button>
          </>
        )}

        {state === CALL_STATE.ENDED && (
          <>
            <button onClick={onBack} className="u-btn u-btn-primary u-focus">Back to sessions</button>
            <button onClick={() => onOpenChat(session)} className="u-btn u-btn-secondary u-focus">
              <MessageCircle size={15} /> Message your professional
            </button>
          </>
        )}

        <button onClick={() => onOpenChat(session)} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ marginLeft: "auto" }}>
          <MessageCircle size={14} /> Chat
        </button>
      </div>

      {callProvider.isMock && (
        <p style={{ fontSize: 12, color: "var(--ink-faint)", textAlign: "center", marginTop: 14, lineHeight: 1.6 }}>
          No real-time provider is connected in this build — the connection above is simulated.
          The interface for connecting one lives in <code>src/features/therapy/callProvider.js</code>.
        </p>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", marginTop: 16, fontSize: 12.5, color: "var(--green-deep)" }}>
        <ShieldCheck size={14} /> This session is private between you and {session.professionalName}.
      </div>

      <SafetyDisclaimer variant="compact" style={{ marginTop: 18, justifyContent: "center" }} />

      <style>{`
        @keyframes u-spin-kf { to { transform: rotate(360deg) } }
        .u-spin { animation: u-spin-kf 1s linear infinite }
        @media (prefers-reduced-motion: reduce){ .u-spin{ animation: none } }
      `}</style>
    </div>
  );
}

export default CallRoom;
