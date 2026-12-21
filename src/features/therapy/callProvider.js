/* Real-time video/voice integration point.
 *
 * No real-time provider is connected in this build. Everything the UI needs
 * sits behind the single object below, so wiring up Daily, LiveKit, Twilio,
 * Vonage or a self-hosted SFU means implementing this interface and swapping
 * the export at the bottom of the file. `CallRoom.jsx` talks to nothing else.
 *
 * ---------------------------------------------------------------------------
 * INTERFACE
 *
 *   createRoom(sessionId, modality)
 *     -> Promise<{ roomRef, joinToken }>
 *     Creates (or fetches) a room for this session. With a real provider this
 *     MUST happen server-side: room creation needs an API secret, and a short
 *     lived, per-user join token should come back. Never ship the API secret
 *     to the browser.
 *
 *   join(roomRef, { joinToken, modality, onStateChange, onRemoteParticipant })
 *     -> Promise<void>
 *     Connects and begins publishing. onStateChange receives one of
 *     CALL_STATE below.
 *
 *   leave() -> Promise<void>
 *   setMuted(boolean) -> void
 *   setCameraEnabled(boolean) -> void
 *   attach(element) -> void      hands the provider the DOM node to render into
 *
 * ---------------------------------------------------------------------------
 * SECURITY NOTES FOR WHOEVER CONNECTS THE REAL PROVIDER
 *
 *   - Rooms must be private and token-gated. A guessable room URL is a
 *     confidentiality breach in a clinical context.
 *   - Join tokens should be short-lived and scoped to one session and one
 *     participant.
 *   - Do not put session ids, room names or tokens in the page URL.
 *   - Confirm the provider's recording policy. Default to no recording.
 *   - If sessions are recorded, that needs separate, explicit consent that
 *     this build does not collect. */

export const CALL_STATE = {
  IDLE: "idle",
  REQUESTING_MEDIA: "requesting-media",
  CONNECTING: "connecting",
  WAITING: "waiting-for-professional",
  CONNECTED: "connected",
  RECONNECTING: "reconnecting",
  ENDED: "ended",
  FAILED: "failed",
};

/* Simulates the connection lifecycle so the interface can be exercised end to
 * end without a provider account. Clearly labelled as simulated in the UI. */
function createMockProvider() {
  let timers = [];
  let handlers = {};
  let muted = false;
  let cameraOn = true;

  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const emit = (state, detail) => handlers.onStateChange?.(state, detail);

  return {
    isMock: true,

    async createRoom(sessionId, modality) {
      return { roomRef: `mock-room:${sessionId}`, joinToken: null, modality };
    },

    async join(roomRef, options = {}) {
      handlers = options;
      clear();
      muted = false;
      cameraOn = options.modality !== "Voice Call";

      emit(CALL_STATE.REQUESTING_MEDIA);
      later(700, () => emit(CALL_STATE.CONNECTING));
      later(1800, () => emit(CALL_STATE.WAITING));
      later(4200, () => {
        emit(CALL_STATE.CONNECTED);
        handlers.onRemoteParticipant?.({ id: "professional", name: options.professionalName ?? "Your professional" });
      });
    },

    async leave() {
      clear();
      emit(CALL_STATE.ENDED);
      handlers = {};
    },

    setMuted(next) {
      muted = next;
      handlers.onLocalChange?.({ muted, cameraOn });
    },

    setCameraEnabled(next) {
      cameraOn = next;
      handlers.onLocalChange?.({ muted, cameraOn });
    },

    attach() {
      /* A real provider renders its tracks into the supplied element. */
    },
  };
}

export const callProvider = createMockProvider();

export default callProvider;
