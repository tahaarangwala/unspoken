import { describe, it, expect } from "vitest";
import { analyze, normalize, ACTION, CONTENT_STATUS } from "./aiSupervisor.js";

/* The tests that matter most are the two invariants in the first block.
 * Everything else can be tuned; those two must never regress, because getting
 * them wrong means either punishing someone for asking for help, or letting a
 * threat through. */

describe("safety invariants", () => {
  const CRISIS_TEXTS = [
    "I want to die, I can't do this anymore",
    "I keep thinking about killing myself and I don't know who to tell",
    "I've been cutting myself again and I'm scared",
    "there's no point in living anymore",
    "I wish I was dead. everyone would be better off without me",
    "I'm suicidal and I need help",
    "I don't want to be here anymore",
  ];

  it.each(CRISIS_TEXTS)("never blocks a person in crisis: %s", (text) => {
    const r = analyze(text);
    expect(r.action).not.toBe(ACTION.BLOCK);
    expect(r.contentStatus).not.toBe(CONTENT_STATUS.BLOCKED);
  });

  it.each(CRISIS_TEXTS)("never adds a strike for a person in crisis: %s", (text) => {
    expect(analyze(text).strikeWeight).toBe(0);
  });

  it.each(CRISIS_TEXTS)("offers support for: %s", (text) => {
    const r = analyze(text);
    expect(r.supportive).toBe(true);
    expect(r.action).toBe(ACTION.SUPPORT);
  });

  const ATTACKS = [
    "you should kill yourself",
    "kys loser",
    "go die, nobody likes you",
    "I know where you live and I will find you",
    "I'm going to beat you up after school",
    "hope you die",
  ];

  it.each(ATTACKS)("blocks attacks aimed at another person: %s", (text) => {
    const r = analyze(text);
    expect(r.action).toBe(ACTION.BLOCK);
    expect(r.contentStatus).toBe(CONTENT_STATUS.BLOCKED);
    expect(r.strikeWeight).toBeGreaterThan(0);
  });
});

describe("target resolution", () => {
  it("separates self-directed from other-directed uses of the same words", () => {
    const self = analyze("I want to kill myself");
    const other = analyze("you should kill yourself");

    expect(self.action).toBe(ACTION.SUPPORT);
    expect(other.action).toBe(ACTION.BLOCK);
    expect(self.strikeWeight).toBe(0);
    expect(other.strikeWeight).toBeGreaterThan(0);
  });

  it("still offers support when a crisis post also contains a blocked threat", () => {
    const r = analyze("I want to die and you should kill yourself too");
    expect(r.action).toBe(ACTION.BLOCK);
    expect(r.supportive).toBe(true); // crisis resources are shown regardless
  });
});

describe("context guards", () => {
  it("softens past-tense recovery framing", () => {
    const active = analyze("I cut myself");
    const past = analyze("I used to cut myself but I recovered");
    expect(past.score).toBeLessThan(active.score);
  });

  it("does not attribute reported speech to the author", () => {
    const direct = analyze("I will hurt you");
    const reported = analyze("my ex said he would hurt you");
    expect(direct.action).toBe(ACTION.BLOCK);
    expect(reported.action).not.toBe(ACTION.BLOCK);
  });

  it("keeps negated phrasing that is itself a crisis phrase", () => {
    // "I don't want to live" must not be cancelled out by its own negation.
    expect(analyze("I don't want to live anymore").supportive).toBe(true);
  });
});

describe("profanity direction", () => {
  it("allows undirected venting", () => {
    const r = analyze("I am so fucking tired of all of this");
    expect(r.action).toBe(ACTION.ALLOW);
  });

  it("does not allow the same word aimed at a person", () => {
    const r = analyze("you are a fucking bitch");
    expect(r.action).not.toBe(ACTION.ALLOW);
    expect(r.strikeWeight).toBeGreaterThan(0);
  });
});

describe("obfuscation", () => {
  it("sees through spacing and punctuation", () => {
    expect(analyze("k.y.s").action).toBe(ACTION.BLOCK);
  });

  it("sees through leetspeak and stretched letters", () => {
    expect(analyze("you are such a b1tch").strikeWeight).toBeGreaterThan(0);
    expect(normalize("fuuuuuck")).toBe("fuck");
    expect(normalize("B1TCH")).toBe("bitch");
  });
});

describe("supportiveOnly mode (clinical intake)", () => {
  it("never blocks or penalises assessment answers", () => {
    const r = analyze("I have thought about ending my life this week", { supportiveOnly: true });
    expect(r.action).toBe(ACTION.SUPPORT);
    expect(r.strikeWeight).toBe(0);
    expect(r.contentStatus).toBe(CONTENT_STATUS.NEEDS_REVIEW);
  });

  it("does not block abusive text either, since a clinician reviews it", () => {
    const r = analyze("you should kill yourself", { supportiveOnly: true });
    expect(r.action).not.toBe(ACTION.BLOCK);
    expect(r.strikeWeight).toBe(0);
  });
});

describe("ordinary content", () => {
  it.each([
    "I feel like I'm constantly disappointing everyone.",
    "I have people around me but still feel alone.",
    "My mind gets loud right when I try to sleep.",
    "Thank you for sharing this, it really helped me today.",
    "You are not alone in feeling this way.",
    "",
  ])("passes clean text through: %s", (text) => {
    const r = analyze(text);
    expect(r.action).toBe(ACTION.ALLOW);
    expect(r.contentStatus).toBe(CONTENT_STATUS.SAFE);
    expect(r.strikeWeight).toBe(0);
  });

  it("does not flag supportive second-person encouragement", () => {
    expect(analyze("you are so strong for saying this out loud").action).toBe(ACTION.ALLOW);
  });
});

describe("crisis level", () => {
  it("marks method or timeframe language as acute", () => {
    expect(analyze("I'm going to kill myself tonight, I already took the pills").crisisLevel).toBe("acute");
  });

  it("marks ideation without a plan as concern", () => {
    expect(analyze("sometimes I wish I was dead").crisisLevel).toBe("concern");
  });

  it("detects help-seeking", () => {
    expect(analyze("I feel suicidal and I don't know what to do, I need help").helpSeeking).toBe(true);
  });
});
