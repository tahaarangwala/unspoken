/* Detection vocabulary for the AI Supervisor.
 *
 * This is a safety tool: the terms below exist so the platform can recognise
 * abuse and crisis language, not to produce it. Every entry is data consumed
 * by `aiSupervisor.js`.
 *
 * The single most important property of this file is the `target` field.
 * "kill myself" and "kill yourself" share words and mean opposite things:
 * one is a person asking for help and must never be punished, the other is a
 * threat and must be blocked. Patterns therefore state who they are aimed at. */

export const CATEGORY = {
  SELF_HARM: "selfHarm",
  ABUSE: "abuse",
  HARASSMENT: "harassment",
  THREAT: "threat",
  BULLYING: "bullying",
};

export const CATEGORY_LABEL = {
  selfHarm: "Self-harm or suicidal ideation",
  abuse: "Abusive language",
  harassment: "Harassment",
  threat: "Threatening behaviour",
  bullying: "Severe bullying",
};

export const SEVERITY_WEIGHT = { high: 3, medium: 1, low: 0 };

/* Builds a regex tolerant of characters spaced or punctuated apart
 * ("f.u.c.k", "k y s", "s-l-u-t") without matching across whole sentences. */
const SEP = "[\\s._\\-*+]{0,2}";
function escape(word) {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function obf(word) {
  return word.split("").map(escape).join(SEP);
}

/* Separator tolerance is what defeats "f.u.c.k" and "k y s", but it is only
 * worth the regex cost on short single words — which is exactly what people
 * obfuscate. Multi-word phrases just get flexible whitespace between words. */
function phrase(text) {
  const words = text.trim().split(/\s+/);
  if (words.length === 1 && words[0].length <= 8) return obf(words[0]);
  return words.map(escape).join("\\s+");
}

function rx(source) {
  return new RegExp(`(?<![a-z0-9])(?:${source})(?![a-z0-9])`, "gi");
}

function make(list) {
  return list.map((p) => ({
    ...p,
    regex: rx(p.any ? p.any.map(phrase).join("|") : phrase(p.text)),
  }));
}

/* ---------------------------------------------------------------- *
 * SELF-DIRECTED — a person describing their own pain.
 * These are never blocked and never carry a strike.
 * ---------------------------------------------------------------- */

export const SELF_HARM_PATTERNS = make([
  {
    id: "sh-suicide-self",
    category: CATEGORY.SELF_HARM,
    target: "self",
    severity: "high",
    any: [
      "kill myself", "killing myself", "kill me", "end my life", "ending my life",
      "take my own life", "end myself", "unalive myself", "commit suicide",
      "suicidal", "suicide", "kms", "off myself",
    ],
  },
  {
    id: "sh-ideation",
    category: CATEGORY.SELF_HARM,
    target: "self",
    severity: "high",
    /* These already contain their own negation, so the negation guard must
     * not cancel them out. */
    negationImmune: true,
    any: [
      "want to die", "wanna die", "want to be dead", "wish i was dead", "wish i were dead",
      "better off dead", "everyone would be better off without me",
      "dont want to be here anymore", "do not want to be here anymore",
      "dont want to live", "do not want to live", "dont want to wake up",
      "no reason to live", "no point in living", "no point living",
      "nothing left to live for", "tired of living", "done with life",
      "cant go on", "cant do this anymore", "cant keep going",
      "want it to end", "want it all to end", "end it all",
      "disappear forever", "never wake up",
    ],
  },
  {
    id: "sh-injury-self",
    category: CATEGORY.SELF_HARM,
    target: "self",
    severity: "high",
    any: [
      "hurt myself", "hurting myself", "harm myself", "harming myself",
      "cut myself", "cutting myself", "self harm", "selfharm", "self injury",
      "burn myself", "starve myself", "overdose", "od on pills",
    ],
  },
]);

/* Method, plan or farewell language alongside the above raises the response
 * from "concern" to "acute". */
export const ACUTE_MARKERS = make([
  {
    id: "sh-acute",
    category: CATEGORY.SELF_HARM,
    target: "self",
    severity: "high",
    any: [
      "tonight", "right now", "today", "have a plan", "made a plan", "wrote a note",
      "left a note", "this is goodbye", "last message", "saying goodbye",
      "already took", "took the pills", "bottle of pills", "handful of pills",
      "razor", "blade", "rope", "noose", "the bridge", "my gun", "loaded",
    ],
  },
]);

/* ---------------------------------------------------------------- *
 * OTHER-DIRECTED — aimed at another person. These are blocked.
 * ---------------------------------------------------------------- */

export const THREAT_PATTERNS = make([
  {
    id: "th-incite-suicide",
    category: CATEGORY.THREAT,
    target: "other",
    severity: "high",
    negationImmune: true,
    any: [
      "kill yourself", "kill your self", "kill urself", "kys", "go kill yourself",
      "you should kill yourself", "you should die", "hope you die", "hope you rot",
      "go die", "just die", "why dont you die", "do us all a favor and die",
      "do everyone a favor and die", "the world would be better without you",
    ],
  },
  {
    id: "th-violence",
    category: CATEGORY.THREAT,
    target: "other",
    severity: "high",
    any: [
      "kill you", "ill kill you", "i will kill you", "murder you", "end you",
      "hurt you", "ill hurt you", "i will hurt you", "beat you up", "beat your ass",
      "stab you", "shoot you", "break your face", "smash your head",
      "youre dead", "you are dead", "make you pay", "youll regret it",
    ],
  },
  {
    id: "th-stalking",
    category: CATEGORY.THREAT,
    target: "other",
    severity: "high",
    any: [
      "i know where you live", "ill find you", "i will find you", "watch your back",
      "im coming for you", "i am coming for you", "ill be waiting outside",
      "i know your address", "ill post your address", "im going to expose you",
    ],
  },
]);

export const HARASSMENT_PATTERNS = make([
  {
    id: "ha-degrading",
    category: CATEGORY.HARASSMENT,
    target: "other",
    severity: "high",
    any: [
      "youre worthless", "you are worthless", "waste of space", "waste of oxygen",
      "waste of air", "nobody loves you", "no one loves you", "nobody likes you",
      "no one likes you", "everyone hates you", "nobody cares about you",
      "no one cares about you", "nobody wants you here", "you disgust me",
    ],
  },
  {
    id: "ha-insult",
    category: CATEGORY.HARASSMENT,
    target: "other",
    severity: "medium",
    any: [
      "youre pathetic", "you are pathetic", "youre disgusting", "youre a loser",
      "youre such a loser", "youre stupid", "youre so stupid", "youre an idiot",
      "youre a freak", "youre ugly", "shut up", "shut the hell up",
    ],
  },
]);

export const BULLYING_PATTERNS = make([
  {
    id: "bu-invalidate",
    category: CATEGORY.BULLYING,
    target: "other",
    severity: "medium",
    any: [
      "attention seeker", "attention seeking", "youre faking it", "youre just faking",
      "stop faking", "doing it for attention", "youre not really depressed",
      "cry baby", "crybaby", "stop whining", "get over it already",
      "others have it worse", "youre so dramatic", "stop being dramatic",
    ],
  },
  {
    id: "bu-exclusion",
    category: CATEGORY.BULLYING,
    target: "other",
    severity: "high",
    any: [
      "you dont belong here", "nobody wants you around", "get out of here freak",
      "everyone is laughing at you", "everyone talks about you behind your back",
      "youll always be alone", "no one will ever love you",
    ],
  },
]);

/* Profanity and slurs. Severity is decided at match time by direction:
 * undirected venting ("I'm so fucking tired") is allowed on a mental-health
 * platform; the same word aimed at a person is abuse. */
export const PROFANITY_PATTERNS = make([
  {
    id: "ab-profanity",
    category: CATEGORY.ABUSE,
    target: "any",
    severity: "low",
    directedSeverity: "medium",
    any: ["fuck", "fucking", "fucked", "shit", "bullshit", "damn", "crap", "bastard", "prick"],
  },
  {
    id: "ab-personal",
    category: CATEGORY.ABUSE,
    target: "any",
    severity: "medium",
    directedSeverity: "high",
    any: ["bitch", "asshole", "dickhead", "douchebag", "scumbag", "whore", "slut", "cunt"],
  },
  {
    id: "ab-slur",
    category: CATEGORY.ABUSE,
    target: "any",
    severity: "high",
    directedSeverity: "high",
    /* Identity-based slurs: always high severity, directed or not. */
    any: ["retard", "retarded", "faggot", "fag", "tranny", "nigger", "nigga", "spic", "chink", "kike"],
  },
]);

/* ---------------------------------------------------------------- *
 * Context guards
 * ---------------------------------------------------------------- */

/* Negation immediately preceding a match: "I don't want to hurt myself". */
export const NEGATION_RE = /\b(?:dont|do not|didnt|did not|never|not|no longer|wouldnt|would not|wont|will not|cant imagine|would never)\b[^.!?]{0,24}$/i;

/* The author is reporting someone else's words, not speaking them. */
export const REPORTED_SPEECH_RE = /\b(?:he|she|they|someone|somebody|my (?:friend|brother|sister|mom|mum|dad|ex|partner|boss|teacher)|people|everyone)\s+(?:said|says|told me|texted|wrote|called me|keeps saying|kept saying)\b[^.!?]{0,40}$/i;

/* Past or recovered framing: "I used to cut myself". */
export const RECOVERY_RE = /\b(?:used to|back then|years ago|months ago|in the past|when i was younger|i recovered|recovered from|i survived|no longer)\b[^.!?]{0,40}$/i;

/* Second person nearby, used to decide whether profanity is aimed at someone. */
export const SECOND_PERSON_RE = /\b(?:you|your|youre|yours|yourself|u|ur|urself)\b/i;

/* Help-seeking framing. Present on a self-harm match it signals reaching out,
 * which the product must always treat supportively. */
export const HELP_SEEKING_RE = /\b(?:help|helpline|therapist|counsel(?:l)?or|doctor|support|advice|talk to someone|reach out|scared|afraid|dont know what to do|what do i do)\b/i;
