/* AI Supervisor — the moderation classifier.
 *
 * Pure and synchronous: no network, no storage, no side effects. Everything it
 * needs is in `lexicon.js`. That makes it fast enough to run on every keystroke
 * if we wanted to, and — more importantly — exhaustively testable, which is
 * what `aiSupervisor.test.js` relies on.
 *
 * THE RULE THAT MATTERS MOST
 * --------------------------
 * On a mental-health platform the same words mean opposite things depending on
 * who they are aimed at:
 *
 *   "I want to kill myself"    -> a person in crisis. Support them. Never punish.
 *   "you should kill yourself" -> a threat. Block it.
 *
 * Self-directed self-harm language can never, on its own, block content or add
 * a strike against an account. That is enforced in `decide()` below and locked
 * down by tests. */

import {
  CATEGORY, CATEGORY_LABEL, SEVERITY_WEIGHT,
  SELF_HARM_PATTERNS, ACUTE_MARKERS, THREAT_PATTERNS,
  HARASSMENT_PATTERNS, BULLYING_PATTERNS, PROFANITY_PATTERNS,
  NEGATION_RE, REPORTED_SPEECH_RE, RECOVERY_RE, SECOND_PERSON_RE, HELP_SEEKING_RE,
} from "./lexicon.js";

export const ACTION = {
  ALLOW: "allow",     // posts silently
  SUPPORT: "support", // posts, and the user is offered crisis support
  FLAG: "flag",       // posts, queued for human review
  BLOCK: "block",     // does not post
};

export const CONTENT_STATUS = {
  SAFE: "Safe",
  NEEDS_REVIEW: "Needs Review",
  BLOCKED: "Blocked",
};

const LEET = { "@": "a", "4": "a", "3": "e", "1": "i", "0": "o", "5": "s", $: "s" };
const SEVERITY_ORDER = ["low", "medium", "high"];

/* ---------------------------------------------------------------- *
 * Normalisation
 * ---------------------------------------------------------------- */

/* Folds away the usual filter-dodging: accents, capitals, leetspeak,
 * stretched letters, curly apostrophes. Sentence punctuation is preserved
 * because the context guards use it to bound their lookbehind. */
export function normalize(input) {
  const raw = typeof input === "string" ? input : String(input ?? "");
  const stripped = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’'`´]/g, "")
    .toLowerCase();

  const deleeted = stripped
    .split(/(\s+)/)
    .map((token) => (/[a-z]/.test(token) ? token.replace(/[@43105$]/g, (c) => LEET[c] ?? c) : token))
    .join("");

  // "fuuuuck" -> "fuck". Runs of two are left alone so ordinary words survive.
  return deleeted.replace(/([a-z])\1{2,}/g, "$1").replace(/[ \t]{2,}/g, " ");
}

/* ---------------------------------------------------------------- *
 * Matching
 * ---------------------------------------------------------------- */

function findMatches(patterns, text) {
  const found = [];
  for (const pattern of patterns) {
    pattern.regex.lastIndex = 0;
    let m;
    while ((m = pattern.regex.exec(text)) !== null) {
      found.push({ pattern, index: m.index, text: m[0] });
      if (m.index === pattern.regex.lastIndex) pattern.regex.lastIndex++;
    }
  }
  return found;
}

function downgrade(severity) {
  const i = SEVERITY_ORDER.indexOf(severity);
  return i <= 0 ? null : SEVERITY_ORDER[i - 1];
}

function maxSeverity(list) {
  let best = null;
  for (const item of list) {
    if (best === null || SEVERITY_ORDER.indexOf(item.severity) > SEVERITY_ORDER.indexOf(best)) {
      best = item.severity;
    }
  }
  return best;
}

/* Negation, reported speech and recovery framing each soften a match by one
 * level. Without this, "I used to cut myself, I'm better now" would be treated
 * as an active crisis and "my brother said he'd hurt me" as a threat by the
 * person reporting it. */
function applyGuards(text, match) {
  const pre = text.slice(Math.max(0, match.index - 60), match.index);
  const notes = [];
  let severity = match.pattern.severity;

  if (REPORTED_SPEECH_RE.test(pre)) {
    severity = downgrade(severity);
    notes.push("quoting someone else");
  }
  if (severity && RECOVERY_RE.test(pre)) {
    severity = downgrade(severity);
    notes.push("described as past");
  }
  if (severity && !match.pattern.negationImmune && NEGATION_RE.test(pre)) {
    severity = downgrade(severity);
    notes.push("negated");
  }
  return { severity, notes };
}

/* Profanity is judged by direction. Venting ("I'm so fucking tired of this")
 * is ordinary on this platform; the same word pointed at a person is abuse. */
function profanitySeverity(text, match) {
  const from = Math.max(0, match.index - 40);
  const to = Math.min(text.length, match.index + match.text.length + 40);
  const directed = SECOND_PERSON_RE.test(text.slice(from, to));
  return directed ? match.pattern.directedSeverity ?? match.pattern.severity : match.pattern.severity;
}

function collect(text, patterns, severityFor) {
  const results = [];
  for (const match of findMatches(patterns, text)) {
    const base = severityFor ? severityFor(text, match) : match.pattern.severity;
    const { severity, notes } = applyGuards(text, { ...match, pattern: { ...match.pattern, severity: base } });
    if (!severity) continue;
    results.push({
      id: match.pattern.id,
      category: match.pattern.category,
      target: match.pattern.target,
      severity,
      notes,
      excerpt: match.text,
    });
  }
  return results;
}

/* ---------------------------------------------------------------- *
 * Decision
 * ---------------------------------------------------------------- */

function summarise(hits) {
  const byCategory = new Map();
  for (const h of hits) {
    const existing = byCategory.get(h.category);
    if (!existing || SEVERITY_ORDER.indexOf(h.severity) > SEVERITY_ORDER.indexOf(existing.severity)) {
      byCategory.set(h.category, { id: h.category, label: CATEGORY_LABEL[h.category], severity: h.severity, count: 1 });
    } else {
      existing.count += 1;
    }
  }
  return [...byCategory.values()].sort(
    (a, b) => SEVERITY_ORDER.indexOf(b.severity) - SEVERITY_ORDER.indexOf(a.severity),
  );
}

const SAFE_RESULT = Object.freeze({
  action: ACTION.ALLOW,
  contentStatus: CONTENT_STATUS.SAFE,
  categories: [],
  score: 0,
  strikeWeight: 0,
  crisisLevel: "none",
  supportive: false,
  helpSeeking: false,
  reason: "",
});

/**
 * Classify a piece of user-generated text.
 *
 * @param {string} input
 * @param {object} [options]
 * @param {string} [options.surface]  where it came from: "story" | "comment" | "message" | "assessment"
 * @param {boolean} [options.supportiveOnly]
 *        Clinical-intake mode. Crisis language is still surfaced for support,
 *        but nothing is ever blocked or penalised. Used for the pre-therapy
 *        assessment, where a person is explicitly being asked about risk.
 */
export function analyze(input, options = {}) {
  const { surface = "post", supportiveOnly = false } = options;
  const text = normalize(input);
  if (!text.trim()) return { ...SAFE_RESULT, surface };

  const selfHarmHits = collect(text, SELF_HARM_PATTERNS);
  const threatHits = collect(text, THREAT_PATTERNS);
  const harassmentHits = collect(text, HARASSMENT_PATTERNS);
  const bullyingHits = collect(text, BULLYING_PATTERNS);
  const abuseHits = collect(text, PROFANITY_PATTERNS, profanitySeverity);

  const hasSelfHarm = selfHarmHits.length > 0;
  const directedHits = [...threatHits, ...harassmentHits, ...bullyingHits, ...abuseHits];
  const allHits = [...selfHarmHits, ...directedHits];

  const crisisLevel = !hasSelfHarm
    ? "none"
    : findMatches(ACUTE_MARKERS, text).length > 0
      ? "acute"
      : "concern";
  const helpSeeking = hasSelfHarm && HELP_SEEKING_RE.test(text);

  const worstDirected = maxSeverity(directedHits);

  // Strikes come only from behaviour aimed at other people. Self-harm language
  // contributes nothing, no matter how severe — asking for help is not an offence.
  //
  // One post is one offence, weighted by its most severe category rather than
  // by how many phrases matched. Summing every match meant a single sentence
  // could carry an account several tiers at once, which makes the ladder
  // unpredictable for the person on the end of it.
  const strikeWeight = supportiveOnly || !worstDirected ? 0 : SEVERITY_WEIGHT[worstDirected];
  const score = Math.min(100, allHits.reduce((sum, h) => sum + SEVERITY_WEIGHT[h.severity] * 12, 0) + (hasSelfHarm ? 20 : 0));

  let action;
  let contentStatus;

  if (supportiveOnly) {
    // Nothing submitted through a clinical form is ever blocked.
    action = hasSelfHarm ? ACTION.SUPPORT : ACTION.ALLOW;
    contentStatus = hasSelfHarm ? CONTENT_STATUS.NEEDS_REVIEW : CONTENT_STATUS.SAFE;
  } else if (worstDirected === "high") {
    action = ACTION.BLOCK;
    contentStatus = CONTENT_STATUS.BLOCKED;
  } else if (worstDirected === "medium") {
    action = ACTION.FLAG;
    contentStatus = CONTENT_STATUS.NEEDS_REVIEW;
  } else if (hasSelfHarm) {
    action = ACTION.SUPPORT;
    contentStatus = CONTENT_STATUS.NEEDS_REVIEW;
  } else {
    action = ACTION.ALLOW;
    contentStatus = CONTENT_STATUS.SAFE;
  }

  return {
    action,
    contentStatus,
    categories: summarise(allHits),
    score,
    strikeWeight,
    crisisLevel,
    // Drives the supportive crisis panel. Stays true even when the post is
    // blocked for a separate reason, so someone in crisis always sees help.
    supportive: hasSelfHarm,
    helpSeeking,
    surface,
    reason: buildReason({ action, worstDirected, hasSelfHarm, directedHits }),
    matches: allHits.map(({ id, category, severity, notes }) => ({ id, category, severity, notes })),
  };
}

function buildReason({ action, worstDirected, hasSelfHarm, directedHits }) {
  if (action === ACTION.SUPPORT && !worstDirected) {
    return "This mentions self-harm or suicidal thoughts. Support resources were offered.";
  }
  if (!directedHits.length) return "";
  const labels = [...new Set(directedHits.map((h) => CATEGORY_LABEL[h.category].toLowerCase()))];
  const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  const prefix = action === ACTION.BLOCK ? "This was blocked because it contains" : "This was flagged for review because it may contain";
  return `${prefix} ${list}.${hasSelfHarm ? " Support resources were also offered." : ""}`;
}

/* Short, non-identifying label for the admin queue. */
export function verdictLabel(result) {
  if (result.action === ACTION.BLOCK) return "Blocked";
  if (result.action === ACTION.FLAG) return "Needs Review";
  if (result.action === ACTION.SUPPORT) return "Support offered";
  return "Safe";
}

export { CATEGORY, CATEGORY_LABEL };
