import React, { useState, useEffect } from "react";
import { Lock, Video, Phone, MessageCircle, ArrowRight, ArrowLeft, ShieldCheck } from "lucide-react";
import { Field, RadioGroup, CheckboxGroup, StepBar } from "../../ui/primitives.jsx";
import { SafetyDisclaimer } from "../safety/SafetyDisclaimer.jsx";
import { analyze } from "../../moderation/aiSupervisor.js";
import {
  emptyAssessment, validateStep, completeAssessment, getDraft, saveDraft,
  COMMUNICATION, DURATIONS, EMOTIONAL_STATES, PREVIOUS_SUPPORT, GENDERS, SCREENED_FIELDS,
} from "../../services/assessmentService.js";

/* The intake a person completes before their first professional session.
 *
 * Two deliberate choices:
 *
 * - Answers are screened for crisis language in `supportiveOnly` mode. Someone
 *   disclosing risk on an intake form is doing what the form asked; it surfaces
 *   support and flags the record for the professional, and can never block,
 *   penalise or restrict.
 *
 * - Almost everything past the first two steps is optional. A form that
 *   demands a medication history before it will let someone ask for help is a
 *   barrier, not an assessment. */

const STEP_LABELS = ["About you", "What's going on", "Safety", "How to talk"];

const COMMUNICATION_OPTIONS = [
  { value: COMMUNICATION.VIDEO, label: "Video Call", icon: Video, description: "Face to face over secure video. Closest to an in-person session." },
  { value: COMMUNICATION.VOICE, label: "Voice Call", icon: Phone, description: "Talk it through without being on camera." },
  { value: COMMUNICATION.CHAT, label: "Chat", icon: MessageCircle, description: "Private written messages, at your own pace." },
];

export function AssessmentPage({ user, onComplete, onCrisisDetected, onNav }) {
  const [values, setValues] = useState(() => ({ ...emptyAssessment(), ...(getDraft(user.id) ?? {}) }));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});

  // Keep a draft so a reload part-way through doesn't cost someone their answers.
  useEffect(() => {
    saveDraft(user.id, values);
  }, [user.id, values]);

  const set = (key) => (value) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const setText = (key) => (e) => set(key)(e.target.value);

  function next() {
    const stepErrors = validateStep(step, values);
    if (Object.keys(stepErrors).length) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setStep((s) => s + 1);
  }

  function back() {
    setErrors({});
    setStep((s) => Math.max(0, s - 1));
  }

  function finish() {
    const stepErrors = validateStep(3, values);
    if (Object.keys(stepErrors).length) {
      setErrors(stepErrors);
      return;
    }

    // Supportive-only screening: flags the record for the professional and
    // offers help. Never blocks, never penalises.
    const screened = SCREENED_FIELDS.map((field) => values[field]).filter(Boolean).join("\n");
    const result = analyze(screened, { surface: "assessment", supportiveOnly: true });

    const record = completeAssessment(user.id, values, { riskFlagged: result.supportive });
    onComplete(record, result);
    if (result.supportive) onCrisisDetected(result);
  }

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 680 }}>
      <button onClick={() => onNav("sessions")} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ marginBottom: 16, padding: "6px 4px" }}>
        <ArrowLeft size={15} /> Back
      </button>

      <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650, marginBottom: 10 }}>Before you talk to someone</h1>
      <p style={{ fontSize: 14.5, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 20 }}>
        A few questions so the professional you're matched with understands your situation before your first session,
        and you don't have to start from the beginning when you're already tired.
      </p>

      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, background: "var(--primary-light)", borderRadius: 13, padding: 14, marginBottom: 24 }}>
        <Lock size={15} color="var(--primary-deep)" style={{ flexShrink: 0, marginTop: 2 }} />
        <p style={{ fontSize: 12.5, color: "var(--ink)", lineHeight: 1.6 }}>
          Everything here is private between you and your assigned professional. It never appears on your public profile,
          in the community, or alongside anything you've shared anonymously.
        </p>
      </div>

      <StepBar step={step} labels={STEP_LABELS} />

      <div className="u-card" style={{ padding: 28, display: "flex", flexDirection: "column", gap: 20 }}>
        {step === 0 && (
          <>
            <Field label="Preferred name" hint="What would you like to be called? A first name or nickname is completely fine." error={errors.preferredName}>
              <input className="u-input" placeholder="e.g. Sam" value={values.preferredName} onChange={setText("preferredName")} />
            </Field>

            <Field label="Date of birth" hint="Used to confirm eligibility and to give your professional context." error={errors.dateOfBirth}>
              <input className="u-input" type="date" value={values.dateOfBirth} onChange={setText("dateOfBirth")} max={new Date().toISOString().slice(0, 10)} />
            </Field>

            <Field label="Gender" optional>
              <RadioGroup name="gender" value={values.gender} options={GENDERS} onChange={set("gender")} />
              {values.gender === "Prefer to self-describe" && (
                <input className="u-input" style={{ marginTop: 9 }} placeholder="However you'd like to describe it" value={values.genderSelfDescribed} onChange={setText("genderSelfDescribed")} />
              )}
            </Field>

            <Field
              label="Contact for session reminders"
              optional
              hint="Only used for scheduling. Leave it blank and we'll notify you here on Unspoken instead."
            >
              <input className="u-input" placeholder="Phone number or alternate email" value={values.contactMethod} onChange={setText("contactMethod")} />
            </Field>
          </>
        )}

        {step === 1 && (
          <>
            <Field label="What's the main reason you're looking for support?" hint="In your own words. There's no right way to put this." error={errors.mainReason}>
              <textarea className="u-textarea" rows={5} placeholder="Write as much or as little as feels right…" value={values.mainReason} onChange={setText("mainReason")} />
            </Field>

            <Field label="What's on your mind at the moment?" optional hint="Pick any that apply.">
              <CheckboxGroup
                values={values.concerns}
                options={["Anxiety", "Low mood", "Stress", "Loneliness", "Academic pressure", "Work", "Family", "Relationships", "Grief", "Sleep", "Self-esteem", "Anger", "Something else"]}
                onToggle={(option) =>
                  set("concerns")(values.concerns.includes(option) ? values.concerns.filter((c) => c !== option) : [...values.concerns, option])
                }
              />
            </Field>

            <Field label="How long has this been going on?" error={errors.duration}>
              <RadioGroup name="duration" value={values.duration} options={DURATIONS} onChange={set("duration")} />
            </Field>

            <Field label="How are you doing right now?" error={errors.emotionalState}>
              <RadioGroup name="emotionalState" value={values.emotionalState} options={EMOTIONAL_STATES} onChange={set("emotionalState")} />
            </Field>

            <Field label="Have you had mental-health support before?" error={errors.previousSupport}>
              <RadioGroup name="previousSupport" value={values.previousSupport} options={PREVIOUS_SUPPORT} onChange={set("previousSupport")} />
            </Field>

            <Field label="Any medication you're currently taking?" optional hint="Including anything not related to mental health. Only if you're comfortable sharing.">
              <textarea className="u-textarea" rows={2} placeholder="Leave blank if you'd rather not say" value={values.medications} onChange={setText("medications")} />
            </Field>

            <Field label="Anything medically relevant we should know?" optional>
              <textarea className="u-textarea" rows={2} placeholder="Conditions, recent changes, anything that feels relevant" value={values.medicalInfo} onChange={setText("medicalInfo")} />
            </Field>

            <Field label="Have you had a diagnosis before?" optional hint="Only if you have one and want to share it.">
              <textarea className="u-textarea" rows={2} placeholder="Leave blank if this doesn't apply" value={values.previousDiagnosis} onChange={setText("previousDiagnosis")} />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <div style={{ background: "var(--green-soft)", border: "1px solid #D6ECE1", borderRadius: 14, padding: 16 }}>
              <p style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>This part is about keeping you safe</p>
              <p style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.6 }}>
                Answering honestly here will never get your account restricted or your post removed. It helps your
                professional know how to support you, and it's read by a person, not used against you.
              </p>
            </div>

            <Field label="Emergency contact name" optional hint="Someone your professional could reach if they were seriously worried about you.">
              <input className="u-input" placeholder="e.g. a family member or close friend" value={values.emergencyContactName} onChange={setText("emergencyContactName")} />
            </Field>

            <Field label="Emergency contact phone" optional>
              <input className="u-input" type="tel" placeholder="Phone number" value={values.emergencyContactPhone} onChange={setText("emergencyContactPhone")} />
            </Field>

            <Field
              label="Is there anything about your safety you'd want your professional to know?"
              optional
              hint="For example, thoughts of harming yourself, recent crises, or things that help when it gets bad."
            >
              <textarea className="u-textarea" rows={4} placeholder="Only what you want to share. You can also tell them directly in your first session." value={values.safetyNotes} onChange={setText("safetyNotes")} />
            </Field>

            <SafetyDisclaimer />
          </>
        )}

        {step === 3 && (
          <>
            <Field label="How would you like to talk?" hint="You can change this later — this just sets up your first session." error={errors.communication}>
              <RadioGroup name="communication" value={values.communication} options={COMMUNICATION_OPTIONS} onChange={set("communication")} />
            </Field>

            <div style={{ background: "var(--surface-alt)", borderRadius: 14, padding: 16, display: "flex", gap: 11 }}>
              <ShieldCheck size={17} color="var(--primary)" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.6 }}>
                When you finish, you'll be matched with a professional and can schedule your first session.
                Your answers go to them and no one else.
              </p>
            </div>
          </>
        )}

        <div style={{ display: "flex", gap: 10, paddingTop: 4 }}>
          {step > 0 && (
            <button onClick={back} className="u-btn u-btn-secondary u-focus" style={{ flex: "0 0 auto" }}>
              <ArrowLeft size={15} /> Back
            </button>
          )}
          {step < 3 ? (
            <button onClick={next} className="u-btn u-btn-primary u-focus" style={{ flex: 1 }}>
              Continue <ArrowRight size={15} />
            </button>
          ) : (
            <button onClick={finish} className="u-btn u-btn-primary u-focus" style={{ flex: 1 }}>
              Finish and find my professional <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default AssessmentPage;
