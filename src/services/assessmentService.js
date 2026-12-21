/* Pre-therapy assessment storage.
 *
 * This is the most sensitive data the platform holds. Two rules govern it:
 *   1. It is keyed by user id and only ever returned for that user id.
 *   2. Nothing here is reachable from any community view — no story, comment
 *      or feed renderer imports this module. */

import { KEYS, read, write } from "./storage.js";

export const COMMUNICATION = {
  VIDEO: "Video Call",
  VOICE: "Voice Call",
  CHAT: "Chat",
};

export const DURATIONS = [
  "Less than a month",
  "1–6 months",
  "6–12 months",
  "1–2 years",
  "More than 2 years",
];

export const EMOTIONAL_STATES = [
  "Struggling a lot right now",
  "Up and down",
  "Managing, but it's hard",
  "Mostly okay, want to talk things through",
];

export const PREVIOUS_SUPPORT = [
  "No, this would be my first time",
  "Yes, in the past",
  "Yes, currently seeing someone",
  "I'd rather not say",
];

export const GENDERS = ["Woman", "Man", "Non-binary", "Prefer to self-describe", "Prefer not to say"];

export function emptyAssessment() {
  return {
    // Personal
    preferredName: "",
    dateOfBirth: "",
    gender: "",
    genderSelfDescribed: "",
    contactMethod: "",
    // Mental health
    mainReason: "",
    concerns: [],
    duration: "",
    emotionalState: "",
    previousSupport: "",
    medications: "",
    medicalInfo: "",
    previousDiagnosis: "",
    // Safety
    emergencyContactName: "",
    emergencyContactPhone: "",
    safetyNotes: "",
    // Preference
    communication: "",
  };
}

function loadAll() {
  return read(KEYS.assessments, {});
}

/** Returns the completed assessment for this user, or null. */
export function getAssessment(userId) {
  if (!userId) return null;
  const record = loadAll()[userId];
  return record?.completedAt ? record : null;
}

export function hasCompletedAssessment(userId) {
  return getAssessment(userId) !== null;
}

/** A part-finished assessment, so a reload doesn't cost someone their answers. */
export function getDraft(userId) {
  if (!userId) return null;
  return loadAll()[userId]?.draft ?? null;
}

export function saveDraft(userId, values) {
  if (!userId) return;
  const all = loadAll();
  all[userId] = { ...(all[userId] ?? {}), draft: values, updatedAt: Date.now() };
  write(KEYS.assessments, all);
}

export function completeAssessment(userId, values, { riskFlagged = false } = {}) {
  const all = loadAll();
  const now = Date.now();
  all[userId] = {
    ...values,
    userId,
    completedAt: now,
    updatedAt: now,
    riskFlagged,
    draft: null,
  };
  write(KEYS.assessments, all);
  return all[userId];
}

export function clearAssessment(userId) {
  const all = loadAll();
  delete all[userId];
  write(KEYS.assessments, all);
}

/* Field-by-field validation for the four steps of the form. */
export const STEP_FIELDS = [
  ["preferredName", "dateOfBirth"],
  ["mainReason", "duration", "emotionalState", "previousSupport"],
  [],
  ["communication"],
];

export function validateStep(step, values) {
  const errors = {};
  if (step === 0) {
    if (!values.preferredName.trim()) errors.preferredName = "Please tell us what to call you. A first name or nickname is fine.";
    if (!values.dateOfBirth) errors.dateOfBirth = "Please enter your date of birth.";
    else {
      const age = ageFrom(values.dateOfBirth);
      if (age === null) errors.dateOfBirth = "Please enter a valid date.";
      else if (age < 18) errors.dateOfBirth = "This service is available to people aged 18 and over.";
      else if (age > 120) errors.dateOfBirth = "Please check that date.";
    }
  }
  if (step === 1) {
    if (!values.mainReason.trim()) errors.mainReason = "Please describe what brings you here, in as much or as little detail as you like.";
    if (!values.duration) errors.duration = "Please choose roughly how long this has been going on.";
    if (!values.emotionalState) errors.emotionalState = "Please choose the option that fits best.";
    if (!values.previousSupport) errors.previousSupport = "Please choose an option.";
  }
  if (step === 3) {
    if (!values.communication) errors.communication = "Please choose how you'd like to talk.";
  }
  return errors;
}

export function ageFrom(dateOfBirth) {
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age;
}

/* The free-text fields that are screened for crisis language — supportively,
 * never punitively. This is a clinical intake: someone disclosing risk here is
 * doing exactly what the form asked of them. */
export const SCREENED_FIELDS = ["mainReason", "safetyNotes", "medicalInfo", "previousDiagnosis"];
