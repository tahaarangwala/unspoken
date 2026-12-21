/* Moderation record keeping: the event log the admin queue reads, and the
 * strike ledger that decides an account's status.
 *
 * Deliberately knows nothing about accounts beyond an id — it takes the
 * anonymous display name it is given and never sees an email address. */

import { KEYS, read, write, newId } from "./storage.js";
import { ACTION } from "../moderation/aiSupervisor.js";

export const ACCOUNT_STATUS = {
  SAFE: "Safe",
  NEEDS_REVIEW: "Needs Review",
  RESTRICTED: "Restricted",
  BANNED: "Banned",
};

/* Strike thresholds. Weights come from the classifier: high = 3, medium = 1. */
const THRESHOLD = {
  NEEDS_REVIEW: 3,
  RESTRICTED: 5,
  BANNED: 8,
};
const RESTRICTION_HOURS = 24;

const EMPTY = { events: [], ledger: {} };
const EMPTY_LEDGER = Object.freeze({
  status: ACCOUNT_STATUS.SAFE,
  strikes: 0,
  restrictedUntil: null,
  lastEventAt: null,
});

function load() {
  const data = read(KEYS.moderation, EMPTY);
  return { events: data.events ?? [], ledger: data.ledger ?? {} };
}

function save(data) {
  write(KEYS.moderation, data);
}

/* ---------------------------------------------------------------- */

export function getAccountState(userId) {
  if (!userId) return { ...EMPTY_LEDGER };
  const { ledger } = load();
  const entry = { ...EMPTY_LEDGER, ...(ledger[userId] ?? {}) };

  // A restriction is a cooling-off period, not a permanent state: let it lapse.
  if (entry.status === ACCOUNT_STATUS.RESTRICTED && entry.restrictedUntil && Date.now() > entry.restrictedUntil) {
    return { ...entry, status: ACCOUNT_STATUS.NEEDS_REVIEW, restrictedUntil: null };
  }
  return entry;
}

/* Can this account post, comment or message right now? */
export function canPost(userId) {
  const state = getAccountState(userId);
  if (state.status === ACCOUNT_STATUS.BANNED) {
    return { allowed: false, status: state.status, reason: "This account has been suspended for repeated serious violations of the community guidelines." };
  }
  if (state.status === ACCOUNT_STATUS.RESTRICTED) {
    const hours = Math.max(1, Math.ceil((state.restrictedUntil - Date.now()) / 3600000));
    return { allowed: false, status: state.status, reason: `Posting is paused on this account for about ${hours} more hour${hours === 1 ? "" : "s"}. You can still read and browse.` };
  }
  return { allowed: true, status: state.status };
}

function statusFor(strikes, previousStatus, hadCredibleThreat) {
  if (hadCredibleThreat && previousStatus === ACCOUNT_STATUS.RESTRICTED) return ACCOUNT_STATUS.BANNED;
  if (strikes >= THRESHOLD.BANNED) return ACCOUNT_STATUS.BANNED;
  if (strikes >= THRESHOLD.RESTRICTED) return ACCOUNT_STATUS.RESTRICTED;
  if (strikes >= THRESHOLD.NEEDS_REVIEW) return ACCOUNT_STATUS.NEEDS_REVIEW;
  return ACCOUNT_STATUS.SAFE;
}

/**
 * Record one moderation decision and update the account's standing.
 *
 * @param {object} args
 * @param {object} args.result     verdict from aiSupervisor.analyze()
 * @param {string} args.userId
 * @param {string} args.displayName anonymous name only — never an email
 * @param {string} args.surface     "story" | "comment" | "message" | "assessment"
 * @param {string} args.excerpt     the text under review, for human review
 */
export function recordEvent({ result, userId, displayName, surface, excerpt }) {
  const data = load();
  const now = Date.now();

  const event = {
    id: newId("mod"),
    at: now,
    userId: userId ?? null,
    displayName: displayName ?? "Unknown",
    surface,
    action: result.action,
    contentStatus: result.contentStatus,
    categories: result.categories,
    score: result.score,
    crisisLevel: result.crisisLevel,
    selfHarmPresent: result.supportive,
    strikeWeight: result.strikeWeight,
    reason: result.reason,
    // Kept so an authorised reviewer can judge the decision in context.
    excerpt: typeof excerpt === "string" ? excerpt.slice(0, 500) : "",
    reviewed: false,
    reviewerNote: null,
  };
  data.events.unshift(event);
  data.events = data.events.slice(0, 500);

  if (userId && result.strikeWeight > 0) {
    const current = { ...EMPTY_LEDGER, ...(data.ledger[userId] ?? {}) };
    const strikes = current.strikes + result.strikeWeight;
    const credibleThreat = result.categories.some((c) => c.id === "threat" && c.severity === "high");

    // Someone who is both in crisis and lashing out is a person who needs a
    // human, not an automatic ban. Their content is still blocked, but the
    // account stops at Needs Review for a reviewer to look at.
    let status = statusFor(strikes, current.status, credibleThreat);
    if (result.supportive && status === ACCOUNT_STATUS.BANNED) status = ACCOUNT_STATUS.NEEDS_REVIEW;

    data.ledger[userId] = {
      status,
      strikes,
      restrictedUntil: status === ACCOUNT_STATUS.RESTRICTED ? now + RESTRICTION_HOURS * 3600000 : null,
      lastEventAt: now,
    };
  }

  save(data);
  return { event, accountState: getAccountState(userId) };
}

/* Reports raised by users from the existing report modal land in the same
 * queue, so reviewers have one place to look. */
export function recordReport({ reporterId, reporterName, targetType, targetId, reason }) {
  const data = load();
  data.events.unshift({
    id: newId("rep"),
    at: Date.now(),
    userId: reporterId ?? null,
    displayName: reporterName ?? "Anonymous",
    surface: `report:${targetType}`,
    action: ACTION.FLAG,
    contentStatus: "Needs Review",
    categories: [{ id: "report", label: `User report — ${reason}`, severity: "medium", count: 1 }],
    score: 0,
    crisisLevel: "none",
    selfHarmPresent: false,
    strikeWeight: 0,
    reason: `A user reported this ${targetType} for: ${reason}.`,
    excerpt: `Reported ${targetType} id: ${targetId}`,
    reviewed: false,
    reviewerNote: null,
  });
  data.events = data.events.slice(0, 500);
  save(data);
}

/* ---------------------------------------------------------------- *
 * Reviewer actions
 * ---------------------------------------------------------------- */

export function listEvents({ filter = "all" } = {}) {
  const { events } = load();
  if (filter === "all") return events;
  if (filter === "open") return events.filter((e) => !e.reviewed);
  if (filter === "crisis") return events.filter((e) => e.selfHarmPresent);
  if (filter === "blocked") return events.filter((e) => e.action === ACTION.BLOCK);
  return events;
}

export function listAccounts() {
  const { ledger } = load();
  return Object.entries(ledger)
    .map(([userId, entry]) => ({ userId, ...getAccountState(userId), raw: entry }))
    .sort((a, b) => (b.lastEventAt ?? 0) - (a.lastEventAt ?? 0));
}

export function markReviewed(eventId, note) {
  const data = load();
  const event = data.events.find((e) => e.id === eventId);
  if (event) {
    event.reviewed = true;
    event.reviewerNote = note ?? null;
    save(data);
  }
}

/* Lets a reviewer overturn an automatic decision — important, because the
 * classifier will sometimes be wrong about a person. */
export function setAccountStatus(userId, status, { clearStrikes = false } = {}) {
  const data = load();
  const current = { ...EMPTY_LEDGER, ...(data.ledger[userId] ?? {}) };
  data.ledger[userId] = {
    ...current,
    status,
    strikes: clearStrikes ? 0 : current.strikes,
    restrictedUntil: status === ACCOUNT_STATUS.RESTRICTED ? Date.now() + RESTRICTION_HOURS * 3600000 : null,
    lastEventAt: Date.now(),
  };
  save(data);
  return getAccountState(userId);
}

export function stats() {
  const { events } = load();
  return {
    total: events.length,
    open: events.filter((e) => !e.reviewed).length,
    blocked: events.filter((e) => e.action === ACTION.BLOCK).length,
    crisis: events.filter((e) => e.selfHarmPresent).length,
  };
}
