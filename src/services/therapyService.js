/* Therapy sessions and the private user↔professional message thread.
 *
 * Every read takes the requesting user's id and returns nothing if they are not
 * a participant. In this prototype that is a check in the browser rather than a
 * server-side authorisation boundary — see the README — but it keeps the rule
 * in one place so it can become one. */

import { KEYS, read, write, newId } from "./storage.js";
import { COMMUNICATION } from "./assessmentService.js";

export const SESSION_STATUS = {
  SCHEDULED: "Scheduled",
  WAITING: "Waiting for professional",
  ACTIVE: "Session Active",
  COMPLETED: "Session Completed",
};

export const STATUS_ORDER = [
  SESSION_STATUS.SCHEDULED,
  SESSION_STATUS.WAITING,
  SESSION_STATUS.ACTIVE,
  SESSION_STATUS.COMPLETED,
];

/* Reuses the professionals already defined for the community side. */
export const PROFESSIONALS = [
  { id: "pro-maya", name: "Dr. Maya", credential: "Licensed Counselor, LPC", focus: "Anxiety, academic pressure, burnout" },
  { id: "pro-alex", name: "Dr. Alex Reyes", credential: "Clinical Psychologist, PsyD", focus: "Anxiety, trauma, self-esteem" },
  { id: "pro-priya", name: "Dr. Priya Nair", credential: "Marriage & Family Therapist", focus: "Relationships, family, grief" },
];

export function assignProfessional(seed = "") {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % PROFESSIONALS.length;
  return PROFESSIONALS[h];
}

/* ---------------------------------------------------------------- *
 * Sessions
 * ---------------------------------------------------------------- */

function loadSessions() {
  return read(KEYS.sessions, []);
}

function saveSessions(list) {
  write(KEYS.sessions, list);
}

export function listSessions(userId) {
  if (!userId) return [];
  return loadSessions()
    .filter((s) => s.userId === userId)
    .sort((a, b) => b.scheduledFor - a.scheduledFor);
}

export function getSession(userId, sessionId) {
  if (!userId) return null;
  const session = loadSessions().find((s) => s.id === sessionId);
  // Participant check: a session is only ever returned to its owner.
  return session && session.userId === userId ? session : null;
}

export function scheduleSession({ userId, modality, scheduledFor, note }) {
  const sessions = loadSessions();
  const professional = assignProfessional(userId);
  const session = {
    id: newId("ses"),
    userId,
    professionalId: professional.id,
    professionalName: professional.name,
    professionalCredential: professional.credential,
    modality,
    scheduledFor,
    note: note ?? "",
    status: SESSION_STATUS.SCHEDULED,
    createdAt: Date.now(),
    startedAt: null,
    endedAt: null,
    threadId: newId("thr"),
  };
  sessions.push(session);
  saveSessions(sessions);
  return session;
}

export function setSessionStatus(userId, sessionId, status) {
  const sessions = loadSessions();
  const session = sessions.find((s) => s.id === sessionId && s.userId === userId);
  if (!session) return null;
  session.status = status;
  if (status === SESSION_STATUS.ACTIVE && !session.startedAt) session.startedAt = Date.now();
  if (status === SESSION_STATUS.COMPLETED) session.endedAt = Date.now();
  saveSessions(sessions);
  return session;
}

export function cancelSession(userId, sessionId) {
  saveSessions(loadSessions().filter((s) => !(s.id === sessionId && s.userId === userId)));
}

export function deleteUserData(userId) {
  saveSessions(loadSessions().filter((s) => s.userId !== userId));
  const threads = read(KEYS.threads, {});
  Object.keys(threads).forEach((id) => {
    if (threads[id].userId === userId) delete threads[id];
  });
  write(KEYS.threads, threads);
}

/* ---------------------------------------------------------------- *
 * Private messages
 * ---------------------------------------------------------------- */

function loadThreads() {
  return read(KEYS.threads, {});
}

export function getThread(userId, threadId) {
  if (!userId || !threadId) return null;
  const thread = loadThreads()[threadId];
  if (!thread) return { id: threadId, userId, messages: [] };
  return thread.userId === userId ? thread : null; // not a participant
}

export function appendMessage(userId, threadId, message) {
  const threads = loadThreads();
  const thread = threads[threadId] ?? { id: threadId, userId, messages: [] };
  if (thread.userId !== userId) return null;
  thread.messages = [...thread.messages, { id: newId("msg"), at: Date.now(), ...message }];
  threads[threadId] = thread;
  write(KEYS.threads, threads);
  return thread;
}

/* Stand-in for the professional's side of the conversation so the flow can be
 * walked end to end. Clearly labelled as simulated wherever it is rendered. */
const REPLIES = [
  "Thank you for telling me that. Before we go further — how are you feeling right now, in this moment?",
  "That sounds genuinely exhausting to carry on your own. How long has it felt this heavy?",
  "I appreciate you being this open. Nothing you've said here is unusual or too much.",
  "Let's slow down there for a second. What would feeling a little better this week actually look like for you?",
  "I hear you. Would it help to talk through what's been hardest about this week specifically?",
];

export function simulatedReply(index) {
  return REPLIES[index % REPLIES.length];
}

export function modalityIcon(modality) {
  return modality === COMMUNICATION.VIDEO ? "video" : modality === COMMUNICATION.VOICE ? "phone" : "chat";
}
