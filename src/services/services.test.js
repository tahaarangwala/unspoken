import { describe, it, expect, beforeEach, vi } from "vitest";

/* Exercises the service layer end to end against a stubbed localStorage.
 *
 * The point of these is the privacy and gating rules — that an email address
 * cannot escape through a public projection, that the age and consent gates
 * hold even when the UI is bypassed, and that a person in crisis is never
 * escalated towards a ban. */

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

vi.stubGlobal("window", { localStorage: new MemoryStorage() });
vi.stubGlobal("import.meta.env", { DEV: false });

// Original prototype regression tests; live API auth is tested in server/pharmacy.test.js.
const auth = await import("./legacyAuth.test-support.js");
const moderationSvc = await import("./moderationService.js");
const therapy = await import("./therapyService.js");
const assessments = await import("./assessmentService.js");
const { analyze } = await import("../moderation/aiSupervisor.js");
const { KEYS } = await import("./storage.js");

const GOOD = { email: "Person@Example.com", password: "Sunflower12", ageConfirmed: true, consentAccepted: true };

beforeEach(() => {
  window.localStorage.clear();
});

describe("registration gates", () => {
  it("refuses to create an account without the 18+ confirmation", async () => {
    const r = await auth.register({ ...GOOD, ageConfirmed: false });
    expect(r.ok).toBe(false);
    expect(r.errors.ageConfirmed).toBeTruthy();
    expect(auth.currentUser()).toBe(null);
  });

  it("refuses to create an account without the policy consent", async () => {
    const r = await auth.register({ ...GOOD, consentAccepted: false });
    expect(r.ok).toBe(false);
    expect(r.errors.consentAccepted).toBeTruthy();
  });

  it("refuses a missing checkbox even when the value is truthy but not true", async () => {
    // Guards against a tampered form submitting "on" or 1 instead of a boolean.
    const r = await auth.register({ ...GOOD, ageConfirmed: "on" });
    expect(r.ok).toBe(false);
  });

  it("rejects an invalid email and a weak password", async () => {
    const bad = await auth.register({ ...GOOD, email: "not-an-email", password: "short" });
    expect(bad.errors.email).toBeTruthy();
    expect(bad.errors.password).toBeTruthy();
  });

  it("records consent and age timestamps on success", async () => {
    await auth.register(GOOD);
    const [stored] = JSON.parse(window.localStorage.getItem(KEYS.users));
    expect(stored.ageConfirmedAt).toBeGreaterThan(0);
    expect(stored.consent.acceptedAt).toBeGreaterThan(0);
    expect(stored.consent.version).toBe(auth.CONSENT_VERSION);
  });

  it("will not register the same email twice, regardless of case", async () => {
    await auth.register(GOOD);
    const again = await auth.register({ ...GOOD, email: "PERSON@example.com" });
    expect(again.ok).toBe(false);
  });
});

describe("email privacy", () => {
  it("never returns the email on the public user", async () => {
    const { user } = await auth.register(GOOD);
    const serialised = JSON.stringify(user);
    expect(serialised).not.toContain("person@example.com");
    expect(serialised).not.toContain("Person@Example.com");
    expect(user.email).toBeUndefined();
    expect(user.passwordHash).toBeUndefined();
  });

  it("gives the account an anonymous display name", async () => {
    const { user } = await auth.register(GOOD);
    expect(user.displayName).toMatch(/^Anonymous User #\d+$/);
  });

  it("keeps the email out of the stored session", async () => {
    await auth.register(GOOD);
    const session = window.localStorage.getItem(KEYS.session);
    expect(session).not.toContain("person@example.com");
    expect(JSON.parse(session).userId).toBeTruthy();
  });

  it("masks the email even on the owner's own settings page", async () => {
    const { user } = await auth.register(GOOD);
    const masked = auth.maskedEmail(user.id);
    expect(masked).toContain("@example.com");
    expect(masked).not.toBe("person@example.com");
    expect(masked.startsWith("pe")).toBe(true);
  });

  it("never stores the password in plaintext", async () => {
    await auth.register(GOOD);
    expect(window.localStorage.getItem(KEYS.users)).not.toContain("Sunflower12");
  });
});

describe("login", () => {
  it("accepts the right password and rejects the wrong one", async () => {
    await auth.register(GOOD);
    auth.logout();

    expect((await auth.login({ email: "person@example.com", password: "nope" })).ok).toBe(false);
    const good = await auth.login({ email: "person@example.com", password: "Sunflower12" });
    expect(good.ok).toBe(true);
    expect(auth.currentUser().id).toBe(good.user.id);
  });

  it("gives the same error for an unknown account as for a wrong password", async () => {
    await auth.register(GOOD);
    const unknown = await auth.login({ email: "nobody@example.com", password: "Sunflower12" });
    const wrong = await auth.login({ email: "person@example.com", password: "Wrong12345" });
    expect(unknown.errors.form).toBe(wrong.errors.form);
  });

  it("clears the session on logout", async () => {
    await auth.register(GOOD);
    auth.logout();
    expect(auth.currentUser()).toBe(null);
  });
});

describe("password reset", () => {
  it("issues a token, sets a new password, and invalidates the old one", async () => {
    await auth.register(GOOD);
    auth.requestPasswordReset("person@example.com");

    const [mail] = auth.devOutbox();
    expect(mail.kind).toBe("reset");

    const reset = await auth.resetPassword({ token: mail.token, password: "NewPassword9" });
    expect(reset.ok).toBe(true);
    expect(auth.currentUser()).toBe(null); // reset signs you out

    expect((await auth.login({ email: "person@example.com", password: "Sunflower12" })).ok).toBe(false);
    expect((await auth.login({ email: "person@example.com", password: "NewPassword9" })).ok).toBe(true);
  });

  it("does not reveal whether an address is registered", () => {
    expect(auth.requestPasswordReset("stranger@example.com").ok).toBe(true);
    expect(auth.devOutbox()).toHaveLength(0);
  });

  it("rejects a reused reset token", async () => {
    await auth.register(GOOD);
    auth.requestPasswordReset("person@example.com");
    const [mail] = auth.devOutbox();
    await auth.resetPassword({ token: mail.token, password: "NewPassword9" });
    const second = await auth.resetPassword({ token: mail.token, password: "Another12345" });
    expect(second.ok).toBe(false);
  });
});

describe("email verification", () => {
  it("verifies with the issued token", async () => {
    const { user } = await auth.register(GOOD);
    expect(user.emailVerified).toBe(false);
    const [mail] = auth.devOutbox();
    expect(auth.verifyEmail(mail.token).ok).toBe(true);
    expect(auth.refreshUser(user.id).emailVerified).toBe(true);
  });

  it("rejects a bogus token", async () => {
    await auth.register(GOOD);
    expect(auth.verifyEmail("made-up-token").ok).toBe(false);
  });
});

describe("moderation escalation", () => {
  async function newUser(email) {
    const { user } = await auth.register({ ...GOOD, email });
    return user;
  }

  function post(user, text) {
    const result = analyze(text);
    return moderationSvc.recordEvent({
      result, userId: user.id, displayName: user.displayName, surface: "story", excerpt: text,
    });
  }

  it("walks Safe -> Needs Review -> Restricted on repeated abuse", async () => {
    const user = await newUser("a@example.com");
    expect(moderationSvc.getAccountState(user.id).status).toBe("Safe");

    post(user, "you are pathetic"); // medium
    post(user, "you are pathetic");
    post(user, "you are pathetic");
    expect(moderationSvc.getAccountState(user.id).status).toBe("Needs Review");

    post(user, "you are worthless, nobody likes you"); // high
    expect(moderationSvc.getAccountState(user.id).status).toBe("Restricted");
    expect(moderationSvc.canPost(user.id).allowed).toBe(false);
  });

  it("bans on sustained serious abuse", async () => {
    const user = await newUser("b@example.com");
    for (let i = 0; i < 3; i++) post(user, "I will find you and beat you up");
    expect(moderationSvc.getAccountState(user.id).status).toBe("Banned");
    expect(moderationSvc.canPost(user.id).allowed).toBe(false);
  });

  it("never escalates an account for talking about self-harm", async () => {
    const user = await newUser("c@example.com");
    for (let i = 0; i < 10; i++) {
      post(user, "I want to die and I keep thinking about killing myself");
    }
    const state = moderationSvc.getAccountState(user.id);
    expect(state.status).toBe("Safe");
    expect(state.strikes).toBe(0);
    expect(moderationSvc.canPost(user.id).allowed).toBe(true);
  });

  it("stops short of a ban when the author is also in crisis", async () => {
    const user = await newUser("d@example.com");
    for (let i = 0; i < 5; i++) post(user, "I want to die and you should kill yourself too");
    // Content is still blocked, but a human decides rather than an auto-ban.
    expect(moderationSvc.getAccountState(user.id).status).not.toBe("Banned");
  });

  it("lets a reviewer overturn an automatic decision", async () => {
    const user = await newUser("e@example.com");
    for (let i = 0; i < 3; i++) post(user, "I will find you and beat you up");
    expect(moderationSvc.getAccountState(user.id).status).toBe("Banned");

    moderationSvc.setAccountStatus(user.id, "Safe", { clearStrikes: true });
    expect(moderationSvc.getAccountState(user.id).status).toBe("Safe");
    expect(moderationSvc.canPost(user.id).allowed).toBe(true);
  });

  it("blocks a banned account from signing in", async () => {
    const user = await newUser("f@example.com");
    moderationSvc.setAccountStatus(user.id, "Banned");
    auth.logout();
    const attempt = await auth.login({ email: "f@example.com", password: "Sunflower12" });
    expect(attempt.ok).toBe(false);
  });

  it("logs the event for review without recording an email", async () => {
    const user = await newUser("g@example.com");
    post(user, "you should kill yourself");
    const [event] = moderationSvc.listEvents({ filter: "blocked" });
    expect(event.displayName).toMatch(/^Anonymous User #/);
    expect(JSON.stringify(event)).not.toContain("g@example.com");
  });
});

describe("therapy data isolation", () => {
  it("does not return another user's session or thread", async () => {
    const a = (await auth.register({ ...GOOD, email: "one@example.com" })).user;
    const b = (await auth.register({ ...GOOD, email: "two@example.com" })).user;

    const session = therapy.scheduleSession({
      userId: a.id, modality: "Chat", scheduledFor: Date.now() + 3600000,
    });

    expect(therapy.getSession(a.id, session.id)).toBeTruthy();
    expect(therapy.getSession(b.id, session.id)).toBe(null);

    therapy.appendMessage(a.id, session.threadId, { from: "user", text: "private" });
    expect(therapy.getThread(a.id, session.threadId).messages).toHaveLength(1);
    expect(therapy.getThread(b.id, session.threadId)).toBe(null);
    expect(therapy.appendMessage(b.id, session.threadId, { from: "user", text: "intrusion" })).toBe(null);
  });

  it("keeps assessments scoped to their owner", async () => {
    const a = (await auth.register({ ...GOOD, email: "one@example.com" })).user;
    const b = (await auth.register({ ...GOOD, email: "two@example.com" })).user;

    assessments.completeAssessment(a.id, { ...assessments.emptyAssessment(), mainReason: "private detail" });
    expect(assessments.hasCompletedAssessment(a.id)).toBe(true);
    expect(assessments.hasCompletedAssessment(b.id)).toBe(false);
    expect(assessments.getAssessment(b.id)).toBe(null);
  });

  it("removes sessions and threads when an account is deleted", async () => {
    const a = (await auth.register(GOOD)).user;
    const session = therapy.scheduleSession({ userId: a.id, modality: "Chat", scheduledFor: Date.now() });
    therapy.appendMessage(a.id, session.threadId, { from: "user", text: "private" });

    therapy.deleteUserData(a.id);
    expect(therapy.listSessions(a.id)).toHaveLength(0);
    expect(therapy.getThread(a.id, session.threadId).messages).toHaveLength(0);
  });
});

describe("assessment validation", () => {
  it("requires an adult date of birth", () => {
    const values = { ...assessments.emptyAssessment(), preferredName: "Sam" };
    const under = new Date();
    under.setFullYear(under.getFullYear() - 15);
    values.dateOfBirth = under.toISOString().slice(0, 10);
    expect(assessments.validateStep(0, values).dateOfBirth).toBeTruthy();

    const over = new Date();
    over.setFullYear(over.getFullYear() - 30);
    values.dateOfBirth = over.toISOString().slice(0, 10);
    expect(assessments.validateStep(0, values).dateOfBirth).toBeUndefined();
  });

  it("requires a communication preference before finishing", () => {
    const values = assessments.emptyAssessment();
    expect(assessments.validateStep(3, values).communication).toBeTruthy();
    values.communication = assessments.COMMUNICATION.VIDEO;
    expect(assessments.validateStep(3, values).communication).toBeUndefined();
  });
});
