import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Menu, X, Heart, MessageCircle, Bell, Shield, Search, Flag,
  Bookmark, CheckCircle2, Send, ArrowRight, Lock, Users,
  Clock, Trash2, LogOut, HeartHandshake, Phone, ArrowLeft,
  ShieldCheck, Mail, LifeBuoy,
} from "lucide-react";

import {
  CategoryChip, EmptyState, ModalShell, ConfirmModal, Toggle, StatusPill,
} from "./ui/primitives.jsx";
import { avatarColor } from "./ui/avatar.js";
import { analyze, ACTION } from "./moderation/aiSupervisor.js";
import * as auth from "./services/authService.js";
import { ROLE } from "./services/authService.js";
import * as moderation from "./services/moderationService.js";
import { ACCOUNT_STATUS } from "./services/moderationService.js";
import { hasCompletedAssessment, getAssessment } from "./services/assessmentService.js";
import { getSession, setSessionStatus, deleteUserData as deleteTherapyData } from "./services/therapyService.js";
import { KEYS, read as readStore, write as writeStore } from "./services/storage.js";
import {
  SignUpPage, LoginPage, ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage,
} from "./features/auth/AuthPages.jsx";
import { DevInbox } from "./features/auth/DevInbox.jsx";
import { ModerationNotice, RestrictionNotice } from "./features/safety/ModerationNotice.jsx";
import { SafetyDisclaimer } from "./features/safety/SafetyDisclaimer.jsx";
import { AssessmentPage } from "./features/therapy/AssessmentPage.jsx";
import { SessionsPage } from "./features/therapy/SessionsPage.jsx";
import { CallRoom } from "./features/therapy/CallRoom.jsx";
import { TherapyChatPage } from "./features/therapy/TherapyChatPage.jsx";
import { AdminModerationPage } from "./features/admin/AdminModerationPage.jsx";
import { PharmacyPage } from "./features/pharmacy/PharmacyPage.jsx";
import { MonitoringPage } from "./features/monitoring/MonitoringPage.jsx";

/* ============================== DATA ============================== */

const CATEGORIES = [
  "Anxiety", "Stress", "Loneliness", "Academic Pressure", "Family",
  "Relationships", "Grief", "Sleep", "Self-esteem", "Other",
];

const PROFESSIONALS = [
  { name: "Dr. Maya", credential: "Licensed Counselor, LPC" },
  { name: "Dr. Alex Reyes", credential: "Clinical Psychologist, PsyD" },
  { name: "Dr. Priya Nair", credential: "Marriage & Family Therapist" },
];

const SEED_STORIES = [
  {
    id: "s1", username: "QuietCloud42", category: "Academic Pressure",
    title: "I feel like I'm constantly disappointing everyone.",
    content:
      "I've been putting a lot of pressure on myself because I feel like I always need to do better. Sometimes I don't even know if these expectations are coming from me or from everyone around me. Every grade feels like a referendum on whether I'm good enough, and I'm tired in a way that sleep doesn't fix. I don't want sympathy, I just want to say it out loud somewhere it can't follow me home.",
    time: "3h ago", supportCount: 44,
    comments: [
      { id: "c1", username: "BlueMoon17", text: "This is so relatable. You are allowed to rest without earning it first.", time: "2h ago" },
      { id: "c2", username: "GentleTide22", text: "Sending you support. The pressure is real and so is your effort.", time: "1h ago" },
    ],
    professionalResponse: {
      name: "Dr. Maya", credential: "Licensed Counselor, LPC",
      text: "Thank you for sharing this. Feeling overwhelmed by expectations can be difficult to navigate, especially when it's unclear where they're coming from. It may help to talk with a qualified mental-health professional who can understand your individual situation and help you separate your own goals from inherited ones.",
    },
    mine: false,
  },
  {
    id: "s2", username: "BlueMoon17", category: "Loneliness",
    title: "I have people around me but still feel alone.",
    content:
      "I have a full calendar and a group chat that never stops, but somehow none of it reaches the part of me that feels unseen. I keep waiting for someone to ask the right question so I can finally say what's actually going on. Until then I just nod along.",
    time: "6h ago", supportCount: 31,
    comments: [
      { id: "c3", username: "SilentRiver29", text: "I feel this every single day. You're not alone in feeling alone.", time: "5h ago" },
    ],
    professionalResponse: null, mine: false,
  },
  {
    id: "s3", username: "SilentRiver29", category: "Anxiety",
    title: "I don't know how to explain what I'm feeling.",
    content:
      "My chest gets tight for no obvious reason and my mind starts running through every worst case at once. People ask if I'm okay and I say yes because 'my brain won't stop rehearsing disasters' isn't really a casual answer. Writing it here feels like the first honest version I've said all week.",
    time: "8h ago", supportCount: 58,
    comments: [
      { id: "c4", username: "CalmEmber08", text: "Naming it here already sounds like a step. Rooting for you.", time: "7h ago" },
      { id: "c5", username: "HopefulSky81", text: "The tight-chest thing is so real. You explained it perfectly.", time: "6h ago" },
      { id: "c6", username: "WarmMeadow63", text: "Thank you for putting words to something I never could.", time: "4h ago" },
    ],
    professionalResponse: {
      name: "Dr. Alex Reyes", credential: "Clinical Psychologist, PsyD",
      text: "What you're describing, racing thoughts and physical tightness, is a pattern many people experience with anxiety. General grounding techniques can help in the moment, but a licensed therapist can work with you directly to understand your specific triggers and build a plan that fits your life.",
    },
    mine: false,
  },
  {
    id: "s4", username: "HopefulSky81", category: "Grief",
    title: "It's been a year and I still set out two cups of coffee.",
    content:
      "Everyone says it gets easier with time, and maybe it does, but the mornings still catch me off guard. I'm not looking for advice, just a place where I don't have to explain why I'm quiet today.",
    time: "1d ago", supportCount: 27,
    comments: [
      { id: "c7", username: "StillHarbor05", text: "No explanation needed here. Thinking of you today.", time: "20h ago" },
    ],
    professionalResponse: null, mine: false,
  },
  {
    id: "s5", username: "StillHarbor05", category: "Family",
    title: "My parents still don't see me as an adult.",
    content:
      "Every decision I make gets a follow-up question like I'm fifteen again. I love them, but I don't know how to have this conversation without it turning into an argument neither of us wins.",
    time: "1d ago", supportCount: 15,
    comments: [], professionalResponse: null, mine: false,
  },
  {
    id: "s6", username: "WarmMeadow63", category: "Relationships",
    title: "I don't know how to tell him I'm not okay.",
    content:
      "He asks how I'm doing and I say fine because I don't want to be a weight he has to carry too. I know that's not fair to either of us, I just haven't found the words yet.",
    time: "2d ago", supportCount: 39,
    comments: [
      { id: "c8", username: "QuietCloud42", text: "He might surprise you. Being honest doesn't make you a burden.", time: "1d ago" },
      { id: "c9", username: "GentleTide22", text: "Sending you courage for that conversation.", time: "1d ago" },
    ],
    professionalResponse: {
      name: "Dr. Priya Nair", credential: "Marriage & Family Therapist",
      text: "It's common to want to protect people we love from our struggles, but honesty, shared at your own pace, is usually what strengthens a relationship rather than straining it. A therapist experienced in couples or individual work can help you find language that feels safe to use.",
    },
    mine: false,
  },
  {
    id: "s7", username: "GentleTide22", category: "Sleep",
    title: "My mind gets loud right when I try to sleep.",
    content:
      "The moment the lights go off is when every unfinished thought lines up to be replayed. I've tried the usual advice, it just hasn't clicked yet, so tonight I'm just naming it here instead of lying there quietly stuck.",
    time: "3d ago", supportCount: 19,
    comments: [
      { id: "c10", username: "CalmEmber08", text: "The 3am replay is the worst. Hope tonight is quieter for you.", time: "2d ago" },
    ],
    professionalResponse: null, mine: false,
  },
  {
    id: "s8", username: "CalmEmber08", category: "Self-esteem",
    title: "I compare myself to everyone and always lose.",
    content:
      "I scroll for ten minutes and walk away feeling like I'm behind in a race I never agreed to run. Logically I know comparison isn't a fair measure, but logic doesn't always win.",
    time: "4d ago", supportCount: 46,
    comments: [
      { id: "c11", username: "BlueMoon17", text: "You're allowed to be exactly where you are right now.", time: "3d ago" },
      { id: "c12", username: "SilentRiver29", text: "This resonates so much. You're not behind.", time: "3d ago" },
    ],
    professionalResponse: null, mine: false,
  },
];

const SEED_NOTIFICATIONS = [
  { id: "n1", text: "Dr. Maya responded to your story", detail: "\u201cI feel like I'm constantly disappointing everyone.\u201d", time: "2h ago", unread: true, kind: "pro" },
  { id: "n2", text: "Someone supported your story", detail: "\u201cI don't know how to explain what I'm feeling.\u201d", time: "5h ago", unread: true, kind: "support" },
  { id: "n3", text: "Someone replied to your comment", detail: "on \u201cI have people around me but still feel alone.\u201d", time: "1d ago", unread: false, kind: "comment" },
];

const HERO_FRAGMENTS = [
  "I feel like I'm constantly disappointing everyone.",
  "I have people around me but still feel alone.",
  "I don't know how to explain what I'm feeling.",
  "My mind gets loud right when I try to sleep.",
];

/* ============================== STYLE ============================== */

function GlobalStyle() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,450;9..144,560;9..144,650&family=Inter:wght@400;500;600;700&display=swap');

      :root{
        --bg:#FAFAFC; --surface:#FFFFFF; --surface-alt:#F3F1FB;
        --primary:#5B6EE8; --primary-deep:#4453C4; --primary-light:#EEF0FD;
        --lavender:#C9BFEF; --lavender-soft:#F1EEFB;
        --green:#6FAE8D; --green-soft:#E8F4EF; --green-deep:#3F7D63;
        --ink:#262A3B; --ink-soft:#6B6F82; --ink-faint:#9CA0B4; --border:#E8E6F1;
      }
      *{box-sizing:border-box}
      body,html{background:var(--bg)}
      .u-root{font-family:'Inter',ui-sans-serif,system-ui,sans-serif; color:var(--ink); background:var(--bg); min-height:100vh}
      .u-display{font-family:'Fraunces',Georgia,serif; letter-spacing:-0.01em}
      .u-container{max-width:1120px; margin:0 auto; padding-left:20px; padding-right:20px}

      .u-btn{display:inline-flex; align-items:center; justify-content:center; gap:8px; border-radius:999px; font-weight:600; font-size:14.5px; padding:12px 22px; transition:all .18s ease; cursor:pointer; border:1px solid transparent; white-space:nowrap}
      .u-btn:disabled{opacity:.55; cursor:not-allowed}
      .u-btn-primary{background:var(--primary); color:#fff; box-shadow:0 8px 20px -8px rgba(91,110,232,.55)}
      .u-btn-primary:hover:not(:disabled){background:var(--primary-deep); transform:translateY(-1px)}
      .u-btn-secondary{background:#fff; color:var(--ink); border-color:var(--border)}
      .u-btn-secondary:hover{background:var(--surface-alt); border-color:var(--lavender)}
      .u-btn-ghost{background:transparent; color:var(--primary-deep)}
      .u-btn-ghost:hover{background:var(--primary-light)}
      .u-btn-sm{padding:8px 14px; font-size:13px}
      .u-btn-danger{background:#fff; color:#B4483F; border-color:#F1D9D6}
      .u-btn-danger:hover{background:#FBEEEC}

      .u-card{background:var(--surface); border:1px solid var(--border); border-radius:22px; transition:box-shadow .22s ease, transform .22s ease}
      .u-card-hover:hover{box-shadow:0 18px 40px -20px rgba(91,110,232,.35); transform:translateY(-3px); border-color:#DAD6F0}

      .u-input,.u-textarea,.u-select{width:100%; border:1px solid var(--border); background:#fff; border-radius:14px; padding:12px 14px; font-size:14.5px; font-family:inherit; color:var(--ink); transition:border-color .15s ease, box-shadow .15s ease}
      .u-input:focus,.u-textarea:focus,.u-select:focus{outline:none; border-color:var(--primary); box-shadow:0 0 0 4px var(--primary-light)}
      .u-textarea{resize:vertical; line-height:1.6}
      .u-label{font-size:13px; font-weight:600; color:var(--ink); margin-bottom:6px; display:block}

      .u-chip{display:inline-flex; align-items:center; gap:6px; padding:6px 13px; border-radius:999px; font-size:12.5px; font-weight:600; background:var(--lavender-soft); color:#5C4FA3; border:1px solid transparent}
      .u-chip-active{background:var(--primary); color:#fff}
      .u-chip-outline{background:#fff; border:1px solid var(--border); color:var(--ink-soft)}
      .u-chip-outline:hover{border-color:var(--lavender); color:var(--ink)}

      .u-badge-pro{display:inline-flex; align-items:center; gap:6px; padding:5px 12px; border-radius:999px; font-size:12.5px; font-weight:700; background:var(--green-soft); color:var(--green-deep)}

      .u-clamp-2{display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden}
      .u-clamp-3{display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden}

      .u-nav-link{font-size:14.5px; font-weight:500; color:var(--ink-soft); padding:8px 4px; position:relative; transition:color .15s ease}
      .u-nav-link:hover{color:var(--ink)}
      .u-nav-link-active{color:var(--primary-deep); font-weight:600}

      @keyframes floaty{0%,100%{transform:translateY(0px)} 50%{transform:translateY(-16px)}}
      .u-float{animation:floaty 6.5s ease-in-out infinite}
      @keyframes fadein{from{opacity:0; transform:translateY(6px)} to{opacity:1; transform:translateY(0)}}
      .u-fadein{animation:fadein .5s ease both}
      @keyframes toastin{from{opacity:0; transform:translateY(10px) scale(.98)} to{opacity:1; transform:translateY(0) scale(1)}}
      .u-toast{animation:toastin .25s ease both}
      @keyframes modalin{from{opacity:0; transform:scale(.96) translateY(6px)} to{opacity:1; transform:scale(1) translateY(0)}}
      .u-modalin{animation:modalin .2s ease both}
      @keyframes bubblefade{0%{opacity:0; transform:translateY(6px) scale(.97)} 10%{opacity:1; transform:translateY(0) scale(1)} 85%{opacity:1} 100%{opacity:0; transform:translateY(-6px) scale(.97)}}
      .u-bubblefade{animation:bubblefade 3.6s ease-in-out infinite}

      @media (prefers-reduced-motion: reduce){
        .u-float,.u-fadein,.u-toast,.u-modalin,.u-bubblefade{animation:none !important}
      }

      .u-skip{position:absolute; width:1px; height:1px; margin:-1px; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap}
      .u-skip:focus{position:fixed; width:auto; height:auto; margin:0; clip-path:none; top:8px; left:8px; z-index:100; background:#fff; padding:8px 12px; border-radius:8px}
      ::selection{background:var(--lavender-soft)}
      .u-focus:focus-visible{outline:2px solid var(--primary); outline-offset:2px}
    `}</style>
  );
}

/* ============================== SMALL UI ============================== */

function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
      <path d="M20 4C10.6 4 3 10.8 3 19.2c0 4.4 2.1 8.4 5.6 11.2-.3 2.1-1.2 4-2.6 5.6a.6.6 0 0 0 .6 1c3-.5 5.6-1.8 7.7-3.5 1.8.6 3.7.9 5.7.9 9.4 0 17-6.8 17-15.2C37 10.8 29.4 4 20 4Z" fill="var(--primary)" opacity="0.14" />
      <path d="M20 6.2C11.7 6.2 5 12.1 5 19.4c0 3.9 1.9 7.5 5.1 9.9.5.4.8 1 .7 1.6-.3 1.6-.9 3-1.8 4.3 2.3-.5 4.3-1.5 6-2.9.4-.3.9-.4 1.4-.3 1.1.3 2.4.4 3.6.4 8.3 0 15-5.9 15-13.2C35 12.1 28.3 6.2 20 6.2Z" fill="var(--primary)" />
      <path d="M14 21.4c1.7 2.3 4 3.6 6.4 3.6a8 8 0 0 0 6.3-3.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.9" />
      <circle cx="15.2" cy="17" r="1.5" fill="#fff" />
      <circle cx="20.2" cy="17" r="1.5" fill="#fff" />
      <circle cx="25.2" cy="17" r="1.5" fill="#fff" />
    </svg>
  );
}

function Wordmark({ dark }) {
  return (
    <span className="u-display" style={{ fontWeight: 650, fontSize: 20, letterSpacing: "-0.01em", color: dark ? "#fff" : "var(--ink)" }}>
      Unspoken
    </span>
  );
}

function ToastStack({ toasts }) {
  return (
    <div style={{ position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)", zIndex: 200, display: "flex", flexDirection: "column", gap: 8, width: "min(92vw, 420px)" }}>
      {toasts.map((t) => (
        <div key={t.id} className="u-toast" style={{ background: "var(--ink)", color: "#fff", padding: "13px 18px", borderRadius: 14, fontSize: 14, display: "flex", alignItems: "center", gap: 10, boxShadow: "0 12px 30px -10px rgba(0,0,0,.4)" }}>
          <CheckCircle2 size={17} color="#8FE0B8" style={{ flexShrink: 0 }} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

const REPORT_REASONS = ["Harassment", "Inappropriate content", "Personal information", "Dangerous content", "Spam", "Other"];

function ReportModal({ target, onClose, onSubmit }) {
  const [reason, setReason] = useState(null);
  return (
    <ModalShell onClose={onClose}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Flag size={18} color="#B4483F" />
        <p className="u-display" style={{ fontSize: 19, fontWeight: 650 }}>Report {target.type}</p>
      </div>
      <p style={{ color: "var(--ink-soft)", fontSize: 13.5, marginBottom: 16 }}>Why are you reporting this?</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
        {REPORT_REASONS.map((r) => (
          <label key={r} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, border: `1px solid ${reason === r ? "var(--primary)" : "var(--border)"}`, background: reason === r ? "var(--primary-light)" : "#fff", cursor: "pointer", fontSize: 14 }}>
            <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} style={{ accentColor: "var(--primary)" }} />
            {r}
          </label>
        ))}
      </div>
      <button
        className="u-btn u-btn-primary u-focus"
        style={{ width: "100%" }}
        disabled={!reason}
        onClick={() => onSubmit(reason)}
      >
        Submit Report
      </button>
    </ModalShell>
  );
}

function SafetyModal({ onClose }) {
  return (
    <ModalShell onClose={onClose} width={460}>
      <div style={{ width: 44, height: 44, borderRadius: 14, background: "var(--green-soft)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
        <HeartHandshake size={22} color="var(--green-deep)" />
      </div>
      <p className="u-display" style={{ fontSize: 20, fontWeight: 650, marginBottom: 10 }}>Need immediate help?</p>
      <p style={{ color: "var(--ink-soft)", fontSize: 14.5, lineHeight: 1.65, marginBottom: 16 }}>
        Unspoken is not an emergency service or a replacement for professional medical care. If you believe you are in immediate danger, please contact your local emergency number, or reach out to a trusted person who can help you right now.
      </p>
      <div style={{ background: "var(--surface-alt)", borderRadius: 14, padding: 16, marginBottom: 18, fontSize: 14 }}>
        <p style={{ fontWeight: 600, marginBottom: 4 }}>In India, you can call or text 14416</p>
        <p style={{ color: "var(--ink-soft)" }}>The 14416 Suicide & Crisis Lifeline is free, confidential, and available 24/7. Outside India, please contact your local emergency services.</p>
      </div>
      <a href="tel:14416" className="u-btn u-btn-primary u-focus" style={{ width: "100%" }}>
        <Phone size={16} /> Get Immediate Help
      </a>
    </ModalShell>
  );
}

function SafetyFab({ onOpen }) {
  return (
    <button onClick={onOpen} className="u-focus" style={{ position: "fixed", bottom: 20, right: 20, zIndex: 150, background: "#fff", border: "1px solid var(--border)", borderRadius: 999, padding: "11px 16px", display: "flex", alignItems: "center", gap: 8, boxShadow: "0 12px 28px -12px rgba(38,42,59,.25)", cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>
      <HeartHandshake size={17} color="var(--green-deep)" />
      <span className="hide-mobile">Need help now?</span>
    </button>
  );
}

/* ============================== STORY CARD ============================== */

function StoryCard({ story, saved, supported, onOpen, onSupport, onSave, onReport, compact }) {
  return (
    <div className="u-card u-card-hover u-fadein" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span style={{ width: 9, height: 9, borderRadius: 999, background: avatarColor(story.username), display: "inline-block" }} />
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>{story.username}</span>
        </div>
        <button onClick={() => onReport(story.id, "story")} className="u-focus" title="Report" style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--ink-faint)", padding: 4 }}>
          <Flag size={14} />
        </button>
      </div>

      <div>
        <span className="u-chip u-chip-outline" style={{ fontSize: 11.5, padding: "4px 10px" }}>{story.category}</span>
      </div>

      <button onClick={() => onOpen(story.id)} className="u-focus" style={{ textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer" }}>
        <p className="u-display u-clamp-2" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.35, marginBottom: 6, color: "var(--ink)" }}>{story.title}</p>
        {!compact && <p className="u-clamp-3" style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.6 }}>{story.content}</p>}
      </button>

      {story.professionalResponse && (
        <span className="u-badge-pro" style={{ width: "fit-content" }}>
          <CheckCircle2 size={13} /> Professional Response
        </span>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8, borderTop: "1px solid var(--border)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 12.5, color: "var(--ink-faint)" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Clock size={12} />{story.time}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}><MessageCircle size={12} />{story.comments.length} responses</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button onClick={() => onSave(story.id)} className="u-focus" title="Save" style={{ background: saved ? "var(--primary-light)" : "transparent", border: "none", borderRadius: 999, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <Bookmark size={15} color={saved ? "var(--primary)" : "var(--ink-faint)"} fill={saved ? "var(--primary)" : "none"} />
          </button>
          <button onClick={() => onSupport(story.id)} className="u-focus" style={{ background: supported ? "var(--green-soft)" : "var(--surface-alt)", border: "none", borderRadius: 999, padding: "7px 12px", display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12.5, fontWeight: 600, color: supported ? "var(--green-deep)" : "var(--ink-soft)" }}>
            <Heart size={13} fill={supported ? "var(--green-deep)" : "none"} /> {story.supportCount} Support
          </button>
        </div>
      </div>
      <button onClick={() => onOpen(story.id)} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ alignSelf: "flex-start", padding: "6px 4px" }}>
        Read Story <ArrowRight size={14} />
      </button>
    </div>
  );
}

/* ============================== NAV & FOOTER ============================== */

function NavBar({ view, user, onNav, onCreate, onSignOut, unreadCount }) {
  const [open, setOpen] = useState(false);
  const loggedOutLinks = [
    ["Home", "landing"], ["Stories", "stories"], ["How It Works", "how"], ["About", "about"], ["Pharmacy", "pharmacy"], ["Well-being", "monitoring"],
  ];
  const loggedInLinks = [
    ["Dashboard", "dashboard"], ["Stories", "stories"], ["My Stories", "mystories"],
    ["Get Support", "sessions"], ["Pharmacy", "pharmacy"], ["Well-being", "monitoring"], ["Notifications", "notifications"], ["Profile", "privacy"],
    // Moderation records are restricted to administrators; the page checks the
    // role again on render, so hiding it here is convenience, not the control.
    ...(user?.role === ROLE.ADMIN ? [["Moderation", "admin"]] : []),
  ];
  const links = user ? loggedInLinks : loggedOutLinks;
  // Collapse to the menu button before the links run out of room. Admins carry
  // one extra link, so they need the extra width.
  const navBreakpoint = links.length >= 7 ? 1200 : links.length >= 5 ? 1080 : 860;

  return (
    <header style={{ position: "sticky", top: 0, zIndex: 100, background: "rgba(250,250,252,0.88)", backdropFilter: "blur(10px)", borderBottom: "1px solid var(--border)" }}>
      <div className="u-container" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, height: 66 }}>
        <button onClick={() => onNav("landing")} className="u-focus" style={{ display: "flex", alignItems: "center", gap: 9, background: "none", border: "none", cursor: "pointer" }}>
          <Logo /> <Wordmark />
        </button>

        {/* Display is left to .desktop-only — an inline `display` would beat the
            media query below and keep this visible on phones. */}
        <nav style={{ gap: links.length >= 7 ? 15 : 22 }} className="desktop-only">
          {links.map(([label, key]) => (
            <button key={key} onClick={() => onNav(key)} className={`u-nav-link u-focus ${view === key ? "u-nav-link-active" : ""}`} style={{ background: "none", border: "none", cursor: "pointer", whiteSpace: "nowrap" }}>
              {label}
              {key === "notifications" && unreadCount > 0 && (
                <span style={{ marginLeft: 6, background: "var(--primary)", color: "#fff", fontSize: 10, fontWeight: 700, borderRadius: 999, padding: "1px 6px" }}>{unreadCount}</span>
              )}
            </button>
          ))}
        </nav>

        <div style={{ gap: 10 }} className="desktop-only">
          <button onClick={onCreate} className="u-btn u-btn-primary u-btn-sm u-focus">Share Your Story</button>
          {user ? (
            <button onClick={onSignOut} className="u-btn u-btn-secondary u-btn-sm u-focus"><LogOut size={14} /> Sign Out</button>
          ) : (
            <button onClick={() => onNav("login")} className="u-btn u-btn-secondary u-btn-sm u-focus">Sign In</button>
          )}
        </div>

        <button className="mobile-only u-focus" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: "none", cursor: "pointer" }}>
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {open && (
        <div className="mobile-only u-fadein" style={{ borderTop: "1px solid var(--border)", background: "#fff", padding: "10px 20px 18px", flexDirection: "column", gap: 4 }}>
          {links.map(([label, key]) => (
            <button key={key} onClick={() => { onNav(key); setOpen(false); }} style={{ textAlign: "left", padding: "11px 6px", background: "none", border: "none", fontSize: 15, fontWeight: 500, color: view === key ? "var(--primary-deep)" : "var(--ink)", cursor: "pointer" }}>
              {label}
            </button>
          ))}
          <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
            <button onClick={() => { onCreate(); setOpen(false); }} className="u-btn u-btn-primary u-focus" style={{ flex: 1 }}>Share Story</button>
            {user ? (
              <button onClick={() => { onSignOut(); setOpen(false); }} className="u-btn u-btn-secondary u-focus" style={{ flex: 1 }}>Sign Out</button>
            ) : (
              <button onClick={() => { onNav("login"); setOpen(false); }} className="u-btn u-btn-secondary u-focus" style={{ flex: 1 }}>Sign In</button>
            )}
          </div>
        </div>
      )}

      {/* Signed-in members have more links than visitors, so the nav collapses
          to the menu button earlier for them rather than wrapping. */}
      <style>{`
        .desktop-only{display:flex; align-items:center}
        .mobile-only{display:none}
        @media (max-width: ${navBreakpoint}px){
          .desktop-only{display:none}
          .mobile-only{display:flex}
          button.mobile-only{display:inline-flex}
        }
      `}</style>
    </header>
  );
}

function Footer({ onNav }) {
  return (
    <footer style={{ borderTop: "1px solid var(--border)", marginTop: 80, background: "#fff" }}>
      <div className="u-container" style={{ padding: "48px 20px 28px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 40, justifyContent: "space-between", marginBottom: 32 }}>
          <div style={{ maxWidth: 320 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
              <Logo size={26} /> <Wordmark />
            </div>
            <p style={{ color: "var(--ink-soft)", fontSize: 13.5, lineHeight: 1.6 }}>
              Some stories are easier to tell anonymously. A place to share what you're going through, without revealing who you are.
            </p>
          </div>
          <div style={{ display: "flex", gap: 56, flexWrap: "wrap" }}>
            <div>
              <p style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 12, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: ".04em" }}>Explore</p>
              {[["Stories", "stories"], ["How It Works", "how"], ["About", "about"]].map(([l, k]) => (
                <button key={k} onClick={() => onNav(k)} style={{ display: "block", background: "none", border: "none", cursor: "pointer", color: "var(--ink-soft)", fontSize: 13.5, marginBottom: 9, padding: 0 }}>{l}</button>
              ))}
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 12, color: "var(--ink-faint)", textTransform: "uppercase", letterSpacing: ".04em" }}>Account</p>
              {[["Sign In", "signin"], ["Privacy Settings", "privacy"], ["Dashboard", "dashboard"]].map(([l, k]) => (
                <button key={k} onClick={() => onNav(k)} style={{ display: "block", background: "none", border: "none", cursor: "pointer", color: "var(--ink-soft)", fontSize: 13.5, marginBottom: 9, padding: 0 }}>{l}</button>
              ))}
            </div>
          </div>
        </div>
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 22, fontSize: 12, color: "var(--ink-faint)", lineHeight: 1.7 }}>
          <p style={{ marginBottom: 8 }}>
            Unspoken is not a replacement for professional diagnosis, therapy, medical treatment, or emergency services. Professional responses on the platform provide general information and support, and should not be interpreted as a diagnosis or treatment plan.
          </p>
          <p>© {new Date().getFullYear()} Unspoken. This is a demo product prototype — all stories shown are fictional examples.</p>
        </div>
      </div>
    </footer>
  );
}

/* ============================== HERO CONSTELLATION (signature element) ============================== */

function HeroConstellation() {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % HERO_FRAGMENTS.length), 3600);
    return () => clearInterval(t);
  }, []);

  const dots = [
    { top: "10%", left: "18%", size: 16, tone: "var(--primary)", delay: "0s" },
    { top: "58%", left: "8%", size: 22, tone: "var(--lavender)", delay: "1.2s" },
    { top: "78%", left: "34%", size: 12, tone: "var(--green)", delay: "2s" },
    { top: "20%", left: "72%", size: 18, tone: "var(--lavender)", delay: "0.6s" },
    { top: "68%", left: "80%", size: 26, tone: "var(--primary)", delay: "1.8s" },
    { top: "42%", left: "50%", size: 10, tone: "var(--green)", delay: "0.9s" },
  ];

  return (
    <div style={{ position: "relative", height: 380, width: "100%" }}>
      {dots.map((d, i) => (
        <span key={i} className="u-float" style={{ position: "absolute", top: d.top, left: d.left, width: d.size, height: d.size, borderRadius: "50%", background: d.tone, opacity: 0.85, animationDelay: d.delay }} />
      ))}
      <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: "78%" }}>
        <div key={idx} className="u-bubblefade u-card" style={{ padding: "18px 22px", textAlign: "center", boxShadow: "0 20px 50px -20px rgba(91,110,232,.35)" }}>
          <p style={{ display: "flex", justifyContent: "center", marginBottom: 8 }}>
            <MessageCircle size={16} color="var(--primary)" />
          </p>
          <p className="u-display" style={{ fontSize: 15.5, lineHeight: 1.5, color: "var(--ink)" }}>&ldquo;{HERO_FRAGMENTS[idx]}&rdquo;</p>
          <p style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 8 }}>Shared anonymously</p>
        </div>
      </div>
    </div>
  );
}

/* ============================== PAGES ============================== */

function LandingPage({ stories, savedIds, supportedIds, onOpen, onSupport, onSave, onReport, onCreate, onNav }) {
  return (
    <div>
      <section style={{ paddingTop: 64, paddingBottom: 40 }}>
        <div className="u-container" style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: 48, alignItems: "center" }} id="hero-grid">
          <div className="u-fadein">
            <span className="u-chip" style={{ marginBottom: 20 }}><Lock size={12} /> 100% anonymous, always</span>
            <h1 className="u-display" style={{ fontSize: "clamp(34px, 5vw, 54px)", fontWeight: 650, lineHeight: 1.08, marginBottom: 20, color: "var(--ink)" }}>
              Some stories are easier to tell <span style={{ color: "var(--primary)" }}>anonymously.</span>
            </h1>
            <p style={{ fontSize: 17, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 30, maxWidth: 480 }}>
              Share what you're going through without revealing who you are. Find supportive people and professional guidance in a space built around privacy.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share My Story <ArrowRight size={16} /></button>
              <button onClick={() => onNav("stories")} className="u-btn u-btn-secondary u-focus">Explore Stories</button>
            </div>
          </div>
          <HeroConstellation />
        </div>
      </section>

      <section style={{ padding: "56px 0", background: "var(--surface-alt)" }}>
        <div className="u-container">
          <div style={{ textAlign: "center", maxWidth: 560, margin: "0 auto 44px" }}>
            <p style={{ color: "var(--primary-deep)", fontWeight: 700, fontSize: 12.5, letterSpacing: ".05em", textTransform: "uppercase", marginBottom: 10 }}>How it works</p>
            <h2 className="u-display" style={{ fontSize: 30, fontWeight: 650 }}>From feeling stuck to feeling heard</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }} id="how-grid">
            {HOW_STEPS.map((s) => (
              <div key={s.n} className="u-card" style={{ padding: 22, background: "#fff" }}>
                <p className="u-display" style={{ color: "var(--lavender)", fontSize: 26, fontWeight: 650, marginBottom: 10 }}>{s.n}</p>
                <p style={{ fontWeight: 700, fontSize: 15.5, marginBottom: 6 }}>{s.title}</p>
                <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.55 }}>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: "64px 0" }}>
        <div className="u-container">
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 26, flexWrap: "wrap", gap: 10 }}>
            <div>
              <p style={{ color: "var(--primary-deep)", fontWeight: 700, fontSize: 12.5, letterSpacing: ".05em", textTransform: "uppercase", marginBottom: 8 }}>From the community</p>
              <h2 className="u-display" style={{ fontSize: 28, fontWeight: 650 }}>Recent stories</h2>
            </div>
            <button onClick={() => onNav("stories")} className="u-btn u-btn-ghost u-focus">Explore all stories <ArrowRight size={15} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }} id="feed-preview-grid">
            {stories.slice(0, 3).map((s) => (
              <StoryCard key={s.id} story={s} saved={savedIds.has(s.id)} supported={supportedIds.has(s.id)} onOpen={onOpen} onSupport={onSupport} onSave={onSave} onReport={onReport} compact />
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: "60px 0", background: "var(--surface-alt)" }}>
        <div className="u-container" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 50, alignItems: "center" }} id="privacy-grid">
          <div>
            <div style={{ width: 52, height: 52, borderRadius: 16, background: "#fff", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
              <Shield size={24} color="var(--primary)" />
            </div>
            <h2 className="u-display" style={{ fontSize: 30, fontWeight: 650, marginBottom: 16 }}>Your identity stays yours.</h2>
            <ul style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 22 }}>
              {["Anonymous username, generated for you", "No public real name, ever", "Full control over your own stories", "Delete your content at any time", "Report anything that feels unsafe"].map((t) => (
                <li key={t} style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14.5, color: "var(--ink)" }}>
                  <CheckCircle2 size={17} color="var(--green-deep)" style={{ marginTop: 1, flexShrink: 0 }} /> {t}
                </li>
              ))}
            </ul>
            <button onClick={() => onNav("privacy")} className="u-btn u-btn-secondary u-focus">See privacy settings</button>
          </div>
          <div className="u-card" style={{ padding: 34, textAlign: "center", background: "#fff" }}>
            <div style={{ width: 84, height: 84, borderRadius: "50%", background: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
              <Users size={36} color="var(--primary)" />
            </div>
            <p className="u-display" style={{ fontSize: 18, fontWeight: 650, marginBottom: 8 }}>Every voice here is anonymous</p>
            <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>Usernames like <em>QuietCloud42</em> and <em>HopefulSky81</em> are generated automatically — never your name, email, or location.</p>
          </div>
        </div>
      </section>

      <section style={{ padding: "76px 0" }}>
        <div className="u-container" style={{ textAlign: "center" }}>
          <h2 className="u-display" style={{ fontSize: 30, fontWeight: 650, marginBottom: 14 }}>Ready to share what's been unspoken?</h2>
          <p style={{ color: "var(--ink-soft)", fontSize: 15, marginBottom: 24 }}>It takes less than a minute to create an anonymous identity.</p>
          <button onClick={onCreate} className="u-btn u-btn-primary u-focus" style={{ padding: "14px 30px" }}>Share My Story <ArrowRight size={16} /></button>
        </div>
      </section>

      <style>{`
        @media (max-width: 860px){
          #hero-grid, #how-grid, #feed-preview-grid, #privacy-grid { grid-template-columns: 1fr !important; }
        }
        @media (min-width: 861px) and (max-width: 1080px){
          #how-grid, #feed-preview-grid { grid-template-columns: repeat(2,1fr) !important; }
        }
      `}</style>
    </div>
  );
}

const HOW_STEPS = [
  { n: "01", title: "Stay Anonymous", body: "Create an anonymous identity in seconds and control exactly what you share." },
  { n: "02", title: "Tell Your Story", body: "Write about what you're experiencing, in your own words, at your own pace." },
  { n: "03", title: "Find Support", body: "Receive thoughtful, supportive responses from a community that gets it." },
  { n: "04", title: "Get Professional Guidance", body: "Verified mental-health professionals can offer general supportive guidance." },
];

function HowItWorksPage({ onCreate }) {
  return (
    <div className="u-container u-fadein" style={{ paddingTop: 56, paddingBottom: 80 }}>
      <div style={{ textAlign: "center", maxWidth: 620, margin: "0 auto 50px" }}>
        <p style={{ color: "var(--primary-deep)", fontWeight: 700, fontSize: 12.5, letterSpacing: ".05em", textTransform: "uppercase", marginBottom: 10 }}>How it works</p>
        <h1 className="u-display" style={{ fontSize: 36, fontWeight: 650, marginBottom: 14 }}>A simple, private path to feeling heard</h1>
        <p style={{ color: "var(--ink-soft)", fontSize: 15.5, lineHeight: 1.6 }}>Unspoken is built around one idea: you shouldn't need to reveal who you are to be honest about what you're going through.</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 20, maxWidth: 780, margin: "0 auto 50px" }} id="how-page-grid">
        {HOW_STEPS.map((s) => (
          <div key={s.n} className="u-card" style={{ padding: 26 }}>
            <p className="u-display" style={{ color: "var(--lavender)", fontSize: 30, fontWeight: 650, marginBottom: 10 }}>{s.n}</p>
            <p style={{ fontWeight: 700, fontSize: 17, marginBottom: 8 }}>{s.title}</p>
            <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.6 }}>{s.body}</p>
          </div>
        ))}
      </div>
      <div className="u-card" style={{ maxWidth: 780, margin: "0 auto", padding: 28, background: "var(--surface-alt)", textAlign: "center" }}>
        <p style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>A note on professional responses</p>
        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.65, marginBottom: 18 }}>
          Verified professionals on Unspoken offer general information and support based on what you share publicly. This is not a diagnosis, therapy, or a substitute for one-on-one care — it's a starting point for feeling less alone.
        </p>
        <button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share My Story</button>
      </div>
      <style>{`@media (max-width: 700px){ #how-page-grid{ grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}

function AboutPage({ onCreate }) {
  const pillars = [
    { icon: Shield, title: "Privacy first", body: "Your real identity is never shown. Every story is tied only to an anonymous username." },
    { icon: Users, title: "Supportive community", body: "People show up here to listen, not to judge or score each other's posts." },
    { icon: CheckCircle2, title: "Professional guidance", body: "Verified mental-health professionals contribute general, supportive perspective." },
    { icon: HeartHandshake, title: "No judgment", body: "There's no wrong way to phrase what you're feeling. Say it exactly as it is." },
  ];
  return (
    <div className="u-container u-fadein" style={{ paddingTop: 56, paddingBottom: 80 }}>
      <div style={{ maxWidth: 680, margin: "0 auto 50px", textAlign: "center" }}>
        <h1 className="u-display" style={{ fontSize: 36, fontWeight: 650, marginBottom: 18 }}>Why Unspoken exists</h1>
        <p style={{ fontSize: 17, color: "var(--ink)", lineHeight: 1.7, marginBottom: 16 }}>
          "Sometimes the hardest part of asking for help is finding the courage to say what you're actually experiencing."
        </p>
        <p style={{ fontSize: 14.5, color: "var(--ink-soft)", lineHeight: 1.7 }}>
          Unspoken was created to be a low-pressure place where people can express themselves honestly, without the weight of being recognized. No follower counts, no real names, no performance — just a space to say the thing you haven't said out loud yet, and to be met with support when you do.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 18, maxWidth: 720, margin: "0 auto 50px" }} id="about-grid">
        {pillars.map((p) => (
          <div key={p.title} className="u-card" style={{ padding: 22, display: "flex", gap: 14 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <p.icon size={19} color="var(--primary)" />
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{p.title}</p>
              <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.55 }}>{p.body}</p>
            </div>
          </div>
        ))}
      </div>
      <div style={{ textAlign: "center" }}>
        <button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share My Story</button>
      </div>
      <style>{`@media (max-width: 700px){ #about-grid{ grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}

function StoriesPage({ stories, savedIds, supportedIds, onOpen, onSupport, onSave, onReport, onCreate, onlyMine, user }) {
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const source = onlyMine ? stories.filter((s) => s.mine) : stories;
  const filtered = source.filter((s) => (cat === "All" || s.category === cat) && (s.title.toLowerCase().includes(q.toLowerCase()) || s.content.toLowerCase().includes(q.toLowerCase())));

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 80 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 className="u-display" style={{ fontSize: 30, fontWeight: 650, marginBottom: 8 }}>{onlyMine ? "My Stories" : "Community Stories"}</h1>
        <p style={{ color: "var(--ink-soft)", fontSize: 14.5 }}>{onlyMine ? "Everything you've shared anonymously, in one place." : "Every story below is anonymous, fictional demo content shared for this prototype."}</p>
      </div>

      {!onlyMine && (
        <>
          <div style={{ position: "relative", marginBottom: 16, maxWidth: 420 }}>
            <Search size={16} color="var(--ink-faint)" style={{ position: "absolute", left: 14, top: 13 }} />
            <input className="u-input" placeholder="Search stories" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 38 }} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 30 }}>
            <CategoryChip label="All" active={cat === "All"} onClick={() => setCat("All")} />
            {CATEGORIES.map((c) => (
              <CategoryChip key={c} label={c} active={cat === c} onClick={() => setCat(c)} />
            ))}
          </div>
        </>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={onlyMine ? MessageCircle : Search}
          title={onlyMine ? "You haven't shared a story yet" : "No stories match yet"}
          body={onlyMine ? "When you publish anonymously, your stories will show up here." : "Try a different category or search term."}
          action={onlyMine ? <button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share Your Story</button> : null}
        />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }} id="stories-grid">
          {filtered.map((s) => (
            <StoryCard key={s.id} story={s} saved={savedIds.has(s.id)} supported={supportedIds.has(s.id)} onOpen={onOpen} onSupport={onSupport} onSave={onSave} onReport={onReport} />
          ))}
        </div>
      )}
      <style>{`
        @media (max-width: 1000px){ #stories-grid{ grid-template-columns: repeat(2,1fr) !important; } }
        @media (max-width: 680px){ #stories-grid{ grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  );
}

function StoryDetailPage({ story, user, savedIds, supportedIds, onBack, onSupport, onSave, onReport, onComment, onRequireAuth }) {
  const [draft, setDraft] = useState("");
  if (!story) {
    return (
      <div className="u-container" style={{ paddingTop: 60, paddingBottom: 80 }}>
        <EmptyState icon={Search} title="Story not found" body="This story may have been removed." action={<button onClick={onBack} className="u-btn u-btn-primary u-focus">Back to Stories</button>} />
      </div>
    );
  }
  const saved = savedIds.has(story.id);
  const supported = supportedIds.has(story.id);

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 36, paddingBottom: 90, maxWidth: 760 }}>
      <button onClick={onBack} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ marginBottom: 18, padding: "6px 4px" }}>
        <ArrowLeft size={15} /> Back to Stories
      </button>

      <div className="u-card" style={{ padding: 32 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: avatarColor(story.username), display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 13, fontWeight: 700 }}>
              {story.username.slice(0, 1)}
            </span>
            <div>
              <p style={{ fontWeight: 700, fontSize: 14.5 }}>{story.username}</p>
              <p style={{ fontSize: 12, color: "var(--ink-faint)" }}>{story.time}</p>
            </div>
          </div>
          <span className="u-chip u-chip-outline">{story.category}</span>
        </div>

        <h1 className="u-display" style={{ fontSize: 26, fontWeight: 650, lineHeight: 1.3, marginBottom: 16 }}>{story.title}</h1>
        <p style={{ fontSize: 15.5, lineHeight: 1.8, color: "var(--ink)", marginBottom: 22, whiteSpace: "pre-line" }}>{story.content}</p>

        <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 18, borderTop: "1px solid var(--border)" }}>
          <button onClick={() => (user ? onSupport(story.id) : onRequireAuth("story", story.id))} className="u-focus" style={{ background: supported ? "var(--green-soft)" : "var(--surface-alt)", border: "none", borderRadius: 999, padding: "9px 16px", display: "flex", alignItems: "center", gap: 7, cursor: "pointer", fontWeight: 600, fontSize: 13.5, color: supported ? "var(--green-deep)" : "var(--ink-soft)" }}>
            <Heart size={15} fill={supported ? "var(--green-deep)" : "none"} /> {story.supportCount} Support
          </button>
          <button onClick={() => document.getElementById("comment-box")?.focus()} className="u-btn u-btn-secondary u-btn-sm u-focus">
            <MessageCircle size={14} /> Reply
          </button>
          <button onClick={() => (user ? onSave(story.id) : onRequireAuth("story", story.id))} className="u-focus" style={{ background: saved ? "var(--primary-light)" : "var(--surface-alt)", border: "none", borderRadius: 999, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <Bookmark size={15} color={saved ? "var(--primary)" : "var(--ink-soft)"} fill={saved ? "var(--primary)" : "none"} />
          </button>
          <button onClick={() => onReport(story.id, "story")} className="u-focus" style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--ink-faint)", display: "flex", alignItems: "center", gap: 5, fontSize: 13 }}>
            <Flag size={14} /> Report
          </button>
        </div>
      </div>

      {story.professionalResponse && (
        <div className="u-card u-fadein" style={{ padding: 26, marginTop: 20, background: "var(--green-soft)", border: "1px solid #D6ECE1" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CheckCircle2 size={18} color="var(--green-deep)" />
            </span>
            <div>
              <p style={{ fontWeight: 700, fontSize: 14.5 }}>{story.professionalResponse.name} <span style={{ fontWeight: 500, color: "var(--ink-soft)", fontSize: 12.5 }}>· {story.professionalResponse.credential}</span></p>
              <span className="u-badge-pro"><CheckCircle2 size={12} /> Verified Professional</span>
            </div>
          </div>
          <p style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--ink)", marginBottom: 12 }}>{story.professionalResponse.text}</p>
          <p style={{ fontSize: 11.5, color: "var(--green-deep)", fontStyle: "italic" }}>This response provides general information and support. It is not a diagnosis or treatment plan. Sample response from a demo professional.</p>
        </div>
      )}

      <div style={{ marginTop: 30 }}>
        <p className="u-display" style={{ fontSize: 18, fontWeight: 650, marginBottom: 14 }}>{story.comments.length} responses</p>

        {user ? (
          <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
            <textarea id="comment-box" className="u-textarea" placeholder="Write a supportive reply…" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} style={{ flex: 1 }} />
            <button
              onClick={() => { if (draft.trim() && onComment(story.id, draft.trim())) setDraft(""); }}
              className="u-btn u-btn-primary u-focus"
              style={{ alignSelf: "flex-end", height: 44 }}
            >
              <Send size={15} />
            </button>
          </div>
        ) : (
          <div className="u-card" style={{ padding: 18, marginBottom: 24, textAlign: "center", background: "var(--surface-alt)" }}>
            <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 10 }}>Create an anonymous identity to join the conversation.</p>
            <button onClick={() => onRequireAuth("story", story.id)} className="u-btn u-btn-primary u-btn-sm u-focus">Create Anonymous Identity</button>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {story.comments.map((c) => (
            <div key={c.id} style={{ display: "flex", gap: 12 }}>
              <span style={{ width: 30, height: 30, borderRadius: "50%", background: avatarColor(c.username), flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1, borderBottom: "1px solid var(--border)", paddingBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <p style={{ fontWeight: 700, fontSize: 13.5 }}>{c.username}</p>
                  <p style={{ fontSize: 11.5, color: "var(--ink-faint)" }}>{c.time}</p>
                </div>
                <p style={{ fontSize: 14, color: "var(--ink)", lineHeight: 1.6, marginBottom: 6 }}>{c.text}</p>
                <button onClick={() => onReport(c.id, "comment")} className="u-focus" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink-faint)", fontSize: 11.5, padding: 0 }}>Report</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CreateStoryPage({ user, onPublish, onRequireAuth }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("");
  const [support, setSupport] = useState("");
  const [errors, setErrors] = useState({});

  if (!user) {
    return (
      <div className="u-container" style={{ paddingTop: 60, paddingBottom: 90 }}>
        <EmptyState icon={Lock} title="Create an anonymous identity first" body="You'll need an anonymous username before publishing a story. It takes a few seconds and asks for nothing personal." action={<button onClick={() => onRequireAuth("create")} className="u-btn u-btn-primary u-focus">Create Anonymous Identity</button>} />
      </div>
    );
  }

  const submit = (e) => {
    e.preventDefault();
    const errs = {};
    if (!title.trim()) errs.title = "Please add a short title.";
    if (!content.trim()) errs.content = "Please write a little about what's going on.";
    if (!category) errs.category = "Please choose a category.";
    setErrors(errs);
    if (Object.keys(errs).length === 0) {
      // Only clear the form once the story has actually been published. If the
      // AI Supervisor blocks it, the writing stays put so it can be edited.
      const published = onPublish({ title: title.trim(), content: content.trim(), category, support });
      if (published) {
        setTitle(""); setContent(""); setCategory(""); setSupport("");
      }
    }
  };

  const SUPPORT_OPTIONS = ["Someone to listen", "Advice", "Professional perspective", "Experiences from others", "I'm not sure"];

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 680 }}>
      <p style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 6 }}>Posting as <strong style={{ color: "var(--ink)" }}>{user.username}</strong></p>
      <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650, marginBottom: 26 }}>Share what's on your mind</h1>

      <form onSubmit={submit} className="u-card" style={{ padding: 28, display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <label className="u-label">Title</label>
          <input className="u-input" placeholder="What I've been struggling with lately" value={title} onChange={(e) => setTitle(e.target.value)} />
          {errors.title && <p style={{ color: "#B4483F", fontSize: 12.5, marginTop: 6 }}>{errors.title}</p>}
        </div>

        <div>
          <label className="u-label">Your Story</label>
          <textarea className="u-textarea" rows={7} placeholder="Write whatever you're comfortable sharing…" value={content} onChange={(e) => setContent(e.target.value)} />
          {errors.content && <p style={{ color: "#B4483F", fontSize: 12.5, marginTop: 6 }}>{errors.content}</p>}
        </div>

        <div>
          <label className="u-label">Category</label>
          <select className="u-select" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Choose a category</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {errors.category && <p style={{ color: "#B4483F", fontSize: 12.5, marginTop: 6 }}>{errors.category}</p>}
        </div>

        <div>
          <label className="u-label">What kind of support are you looking for?</label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {SUPPORT_OPTIONS.map((o) => (
              <label key={o} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, border: `1px solid ${support === o ? "var(--primary)" : "var(--border)"}`, background: support === o ? "var(--primary-light)" : "#fff", cursor: "pointer", fontSize: 14 }}>
                <input type="radio" name="support" checked={support === o} onChange={() => setSupport(o)} style={{ accentColor: "var(--primary)" }} />
                {o}
              </label>
            ))}
          </div>
        </div>

        <div style={{ background: "var(--surface-alt)", borderRadius: 14, padding: 16, display: "flex", gap: 12 }}>
          <Shield size={18} color="var(--primary)" style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <p style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>Privacy reminder</p>
            <p style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.55 }}>Please don't include your full name, phone number, address, school or college name, or other information that could identify you.</p>
          </div>
        </div>

        <button type="submit" className="u-btn u-btn-primary u-focus" style={{ padding: "14px 0" }}>Publish Anonymously</button>
      </form>
    </div>
  );
}

/* Gate shown wherever a signed-out visitor lands on a members-only view.
   The sign-in and sign-up forms themselves live in features/auth. */
function SignedOutGate({ onNav }) {
  return (
    <div className="u-container" style={{ paddingTop: 70, paddingBottom: 100, display: "flex", justifyContent: "center" }}>
      <div className="u-card u-fadein" style={{ padding: 36, maxWidth: 440, width: "100%", textAlign: "center" }}>
        <div style={{ width: 56, height: 56, borderRadius: 18, background: "var(--primary-light)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
          <Shield size={26} color="var(--primary)" />
        </div>
        <h1 className="u-display" style={{ fontSize: 24, fontWeight: 650, marginBottom: 10 }}>Your identity, your control</h1>
        <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.6, marginBottom: 26 }}>
          Sign in with your email to continue. Your address is only ever used to sign you in — everyone on Unspoken sees an
          anonymous name like &ldquo;Anonymous User #4821&rdquo;, never your email or your real name.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button onClick={() => onNav("signup")} className="u-btn u-btn-primary u-focus" style={{ width: "100%", padding: "13px 0" }}>
            Create an anonymous account
          </button>
          <button onClick={() => onNav("login")} className="u-btn u-btn-secondary u-focus" style={{ width: "100%" }}>
            I already have an account
          </button>
        </div>
        <SafetyDisclaimer variant="compact" style={{ marginTop: 20, textAlign: "left" }} />
      </div>
    </div>
  );
}

function ProfessionalSupportCard({ onNav }) {
  return (
    <div className="u-card" style={{ padding: 24, margin: "0 0 32px", background: "var(--green-soft)", border: "1px solid #D6ECE1", display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ width: 48, height: 48, borderRadius: 15, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <LifeBuoy size={22} color="var(--green-deep)" />
      </span>
      <div style={{ flex: "1 1 260px" }}>
        <p className="u-display" style={{ fontSize: 18, fontWeight: 650, marginBottom: 5 }}>Want to talk to a professional?</p>
        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
          Answer a few private questions and you'll be matched with a verified professional for a video call, voice call or chat.
        </p>
      </div>
      <button onClick={() => onNav("sessions")} className="u-btn u-btn-primary u-focus" style={{ flexShrink: 0 }}>
        Request support <ArrowRight size={15} />
      </button>
    </div>
  );
}

function DashboardPage({ user, stories, savedIds, notifications, onCreate, onOpen, onNav }) {
  const mine = stories.filter((s) => s.mine);
  const responses = mine.reduce((sum, s) => sum + s.comments.length + (s.professionalResponse ? 1 : 0), 0);
  const unread = notifications.filter((n) => n.unread).length;

  const cards = [
    { label: "My Stories", value: mine.length, icon: MessageCircle, nav: "mystories" },
    { label: "Responses", value: responses, icon: Heart, nav: "mystories" },
    { label: "Saved Stories", value: savedIds.size, icon: Bookmark, nav: "stories" },
    { label: "Notifications", value: unread, icon: Bell, nav: "notifications" },
  ];

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16, marginBottom: 8 }}>
        <div>
          <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650 }}>Welcome back, {user.username}</h1>
          <p style={{ fontSize: 13.5, color: "var(--green-deep)", display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
            <Lock size={13} /> You're posting anonymously.
          </p>
        </div>
        <button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share Your Story</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, margin: "32px 0" }} id="dash-grid">
        {cards.map((c) => (
          <button key={c.label} onClick={() => onNav(c.nav)} className="u-card u-card-hover u-focus" style={{ padding: 20, textAlign: "left", cursor: "pointer" }}>
            <c.icon size={18} color="var(--primary)" style={{ marginBottom: 12 }} />
            <p className="u-display" style={{ fontSize: 26, fontWeight: 650 }}>{c.value}</p>
            <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>{c.label}</p>
          </button>
        ))}
      </div>

      <ProfessionalSupportCard onNav={onNav} />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <p className="u-display" style={{ fontSize: 19, fontWeight: 650 }}>My Stories</p>
        <button onClick={() => onNav("mystories")} className="u-btn u-btn-ghost u-btn-sm u-focus">View all</button>
      </div>

      {mine.length === 0 ? (
        <EmptyState icon={MessageCircle} title="Nothing shared yet" body="Your stories will show up here once you publish anonymously." action={<button onClick={onCreate} className="u-btn u-btn-primary u-focus">Share Your Story</button>} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {mine.slice(0, 4).map((s) => (
            <button key={s.id} onClick={() => onOpen(s.id)} className="u-card u-card-hover u-focus" style={{ padding: 18, textAlign: "left", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <span className="u-chip u-chip-outline" style={{ fontSize: 11, marginBottom: 8, display: "inline-block" }}>{s.category}</span>
                <p style={{ fontWeight: 600, fontSize: 15 }}>{s.title}</p>
              </div>
              <ArrowRight size={16} color="var(--ink-faint)" style={{ flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}
      <style>{`@media (max-width: 860px){ #dash-grid{ grid-template-columns: repeat(2,1fr) !important; } }`}</style>
    </div>
  );
}

function NotificationsPage({ notifications, onMarkAllRead }) {
  const iconFor = (kind) => (kind === "pro" ? CheckCircle2 : kind === "support" ? Heart : MessageCircle);
  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 640 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650 }}>Notifications</h1>
        <button onClick={onMarkAllRead} className="u-btn u-btn-ghost u-btn-sm u-focus">Mark all read</button>
      </div>
      <p style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 26 }}>Example notifications for this demo.</p>

      {notifications.length === 0 ? (
        <EmptyState icon={Bell} title="You're all caught up" body="New responses and support will show up here." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {notifications.map((n) => {
            const Icon = iconFor(n.kind);
            return (
              <div key={n.id} className="u-card" style={{ padding: 16, display: "flex", gap: 14, alignItems: "flex-start", background: n.unread ? "var(--primary-light)" : "#fff", borderColor: n.unread ? "#DADDF8" : "var(--border)" }}>
                <span style={{ width: 36, height: 36, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon size={16} color={n.kind === "pro" ? "var(--green-deep)" : "var(--primary)"} />
                </span>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: n.unread ? 700 : 500 }}>{n.text}</p>
                  <p style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 2 }}>{n.detail}</p>
                  <p style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 6 }}>{n.time}</p>
                </div>
                {n.unread && <span style={{ width: 8, height: 8, borderRadius: 999, background: "var(--primary)", marginTop: 6, flexShrink: 0 }} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PrivacyPage({ user, onChangeUsername, onDeleteStories, onDeleteAccount, onNav, onVerifyEmail }) {
  const [notifPrefs, setNotifPrefs] = useState({ responses: true, professional: true, comments: false });
  const [confirmType, setConfirmType] = useState(null);
  // Masked, and read only for the account holder's own settings page.
  const email = auth.maskedEmail(user.id);
  const standing = user.moderation?.status ?? ACCOUNT_STATUS.SAFE;

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 640 }}>
      <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650, marginBottom: 6 }}>Profile & Privacy</h1>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 30 }}>Your public identity is your anonymous username. It is never linked to your real name or contact information.</p>

      <div className="u-card" style={{ padding: 24, marginBottom: 20 }}>
        <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Privacy</p>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
          <div>
            <p style={{ fontSize: 13, color: "var(--ink-faint)" }}>Anonymous username</p>
            <p style={{ fontWeight: 700, fontSize: 16 }}>{user.username}</p>
          </div>
          <button onClick={onChangeUsername} className="u-btn u-btn-secondary u-btn-sm u-focus">Change username</button>
        </div>
        <p style={{ fontSize: 12, color: "var(--ink-faint)", marginBottom: 18 }}>Changing your username won't affect stories you've already shared.</p>

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <p style={{ fontSize: 13, color: "var(--ink-faint)", display: "flex", alignItems: "center", gap: 6 }}>
                <Mail size={12} /> Sign-in email &middot; private
              </p>
              <p style={{ fontWeight: 600, fontSize: 15 }}>{email}</p>
            </div>
            {user.emailVerified ? (
              <span className="u-badge-pro"><CheckCircle2 size={12} /> Verified</span>
            ) : (
              <button onClick={onVerifyEmail} className="u-btn u-btn-secondary u-btn-sm u-focus">Verify email</button>
            )}
          </div>
          <p style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 10, lineHeight: 1.6 }}>
            Shown here only to you, and partly masked. Your email is never displayed to other members, never attached to your
            stories or comments, and never shared with professionals.
          </p>
        </div>

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <p style={{ fontSize: 13, color: "var(--ink-faint)", display: "flex", alignItems: "center", gap: 6 }}>
              <ShieldCheck size={12} /> Account standing
            </p>
            <p style={{ fontSize: 12.5, color: "var(--ink-soft)", marginTop: 4, maxWidth: 380, lineHeight: 1.55 }}>
              {standing === ACCOUNT_STATUS.SAFE
                ? "Good standing. Nothing you've posted has been flagged."
                : "A moderator will review this. Support is still available to you either way."}
            </p>
          </div>
          <StatusPill status={standing} />
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={() => setConfirmType("stories")} className="u-btn u-btn-danger u-btn-sm u-focus"><Trash2 size={13} /> Delete my stories</button>
          <button onClick={() => setConfirmType("account")} className="u-btn u-btn-danger u-btn-sm u-focus"><Trash2 size={13} /> Delete account</button>
        </div>
      </div>

      <button onClick={() => onNav("sessions")} className="u-card u-card-hover u-focus" style={{ padding: 20, marginBottom: 20, width: "100%", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 40, height: 40, borderRadius: 13, background: "var(--green-soft)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <LifeBuoy size={18} color="var(--green-deep)" />
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontWeight: 700, fontSize: 15 }}>Professional support</span>
          <span style={{ display: "block", fontSize: 13, color: "var(--ink-soft)", marginTop: 2 }}>Your assessment and sessions, private to you and your professional.</span>
        </span>
        <ArrowRight size={16} color="var(--ink-faint)" />
      </button>

      <div className="u-card" style={{ padding: 24 }}>
        <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Notifications</p>
        {[
          ["responses", "Responses", "When someone responds to your story"],
          ["professional", "Professional responses", "When a verified professional responds"],
          ["comments", "Comments", "When someone replies to your comment"],
        ].map(([key, label, desc]) => (
          <div key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0", borderTop: key !== "responses" ? "1px solid var(--border)" : "none" }}>
            <div>
              <p style={{ fontSize: 14, fontWeight: 600 }}>{label}</p>
              <p style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>{desc}</p>
            </div>
            <Toggle checked={notifPrefs[key]} onChange={() => setNotifPrefs((p) => ({ ...p, [key]: !p[key] }))} />
          </div>
        ))}
      </div>

      {confirmType === "stories" && (
        <ConfirmModal title="Delete all your stories?" body="This will permanently remove every story you've published anonymously. This can't be undone." confirmLabel="Delete Stories" danger onCancel={() => setConfirmType(null)} onConfirm={() => { onDeleteStories(); setConfirmType(null); }} />
      )}
      {confirmType === "account" && (
        <ConfirmModal title="Delete your account?" body="This will delete your anonymous identity and everything tied to it. This can't be undone." confirmLabel="Delete Account" danger onCancel={() => setConfirmType(null)} onConfirm={() => { onDeleteAccount(); setConfirmType(null); }} />
      )}
    </div>
  );
}

/* ============================== APP ============================== */

/* Stories created in this prototype are persisted alongside the fictional seed
   content, so signing out and back in doesn't lose what someone wrote. */
function loadStories() {
  const saved = readStore(KEYS.content, null);
  if (!Array.isArray(saved) || saved.length === 0) return SEED_STORIES;
  const seedIds = new Set(SEED_STORIES.map((s) => s.id));
  return [...saved.filter((s) => !seedIds.has(s.id)), ...SEED_STORIES];
}

export default function App() {
  const [view, setView] = useState("landing");
  const [activeStoryId, setActiveStoryId] = useState(null);
  const [stories, setStories] = useState(loadStories);
  const [user, setUser] = useState(null);
  const [booted, setBooted] = useState(false);
  const [pendingView, setPendingView] = useState(null);
  const [pendingStoryId, setPendingStoryId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [reportTarget, setReportTarget] = useState(null);
  const [savedIds, setSavedIds] = useState(() => new Set());
  const [supportedIds, setSupportedIds] = useState(() => new Set());
  const [notifications, setNotifications] = useState(SEED_NOTIFICATIONS);
  const [safetyOpen, setSafetyOpen] = useState(false);
  // Moderation + therapy UI state
  const [moderationResult, setModerationResult] = useState(null);
  const [restriction, setRestriction] = useState(null);
  const [authToken, setAuthToken] = useState(null);
  const [activeSessionId, setActiveSessionId] = useState(null);
  // Sessions live in the service, not in React state. Bumping this on a status
  // change re-reads them so the status a session shows stays current.
  const [sessionVersion, setSessionVersion] = useState(0);
  const idCounter = useRef(100);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [view, activeStoryId]);

  /* Restore an existing session on load, and seed the demo accounts in dev. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await auth.ensureDemoAccounts();
      if (cancelled) return;
      setUser(auth.currentUser());
      setBooted(true);
    })();
    return () => { cancelled = true; };
  }, []);

  /* Persist member-authored stories only; seeds stay in code. */
  useEffect(() => {
    if (!booted) return;
    writeStore(KEYS.content, stories.filter((s) => s.authorId));
  }, [stories, booted]);

  const pushToast = useCallback((text) => {
    const id = idCounter.current++;
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  function navigate(next, storyId) {
    // Professional support is gated on the pre-therapy assessment, wherever
    // the request comes from — nav, footer, dashboard or a crisis notice.
    if (next === "sessions") {
      if (!user) return requireAuth("sessions");
      if (!hasCompletedAssessment(user.id)) {
        setView("assessment");
        return;
      }
    }
    setView(next);
    if (storyId) setActiveStoryId(storyId);
  }

  function requireAuth(nextView, storyId) {
    setPendingView(nextView);
    setPendingStoryId(storyId || null);
    setView("login");
  }

  function handleAuthenticated(publicUser, { isNew } = {}) {
    setUser(publicUser);
    pushToast(isNew ? `Welcome, ${publicUser.displayName}. You're anonymous here.` : "You're signed in.");
    const target = pendingView || (isNew ? "verify" : ['counsellor', 'district_officer', 'state_admin', 'national_admin'].includes(publicUser.role) ? "monitoring" : "dashboard");
    setView(target);
    if (pendingStoryId) setActiveStoryId(pendingStoryId);
    setPendingView(null);
    setPendingStoryId(null);
  }

  async function handleSignOut() {
    const result = await auth.logout();
    if (!result.ok) return pushToast(result.error);
    setUser(null);
    navigate("landing");
    pushToast("You've been signed out.");
  }

  function applyDevToken(kind, token) {
    setAuthToken(token);
    navigate(kind === "verify" ? "verify" : "reset");
  }

  function goCreate() {
    if (!user) requireAuth("create");
    else navigate("create");
  }

  /* --------------------------- AI Supervisor --------------------------- *
   * One path for every piece of user-generated text. Returns true when the
   * caller may go ahead and publish. */
  function screen(text, surface) {
    const gate = moderation.canPost(user?.id);
    if (!gate.allowed) {
      setRestriction(gate);
      return { allowed: false };
    }

    const result = analyze(text, { surface });
    if (result.action !== ACTION.ALLOW) {
      moderation.recordEvent({
        result,
        userId: user?.id,
        displayName: user?.displayName,
        surface,
        excerpt: text,
      });
      setModerationResult(result);
      // Refresh standing so a new restriction takes effect immediately.
      if (result.strikeWeight > 0 && user) setUser(auth.refreshUser(user.id));
    }
    return { allowed: result.action !== ACTION.BLOCK, result };
  }

  /* Called by the therapy chat, which posts its own message and only needs the
     notice surfaced. */
  function handleChatModerated(result, { surface, text }) {
    moderation.recordEvent({ result, userId: user?.id, displayName: user?.displayName, surface, excerpt: text });
    setModerationResult(result);
    if (result.strikeWeight > 0 && user) setUser(auth.refreshUser(user.id));
  }

  /* --------------------------- Professional support --------------------------- */
  function goToSupport() {
    navigate("sessions"); // navigate() applies the assessment gate
  }

  function openCall(session) {
    setActiveSessionId(session.id);
    navigate("call");
  }

  function openChat(session) {
    setActiveSessionId(session.id);
    navigate("therapychat");
  }

  function handleOpenStory(id) {
    navigate("story", id);
  }

  function handleSupport(id) {
    const has = supportedIds.has(id);
    setSupportedIds((prev) => {
      const next = new Set(prev);
      has ? next.delete(id) : next.add(id);
      return next;
    });
    setStories((prev) => prev.map((s) => (s.id === id ? { ...s, supportCount: s.supportCount + (has ? -1 : 1) } : s)));
  }

  function handleSave(id) {
    setSavedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function handleReport(id, type) {
    setReportTarget({ id, type });
  }

  function submitReport(reason) {
    moderation.recordReport({
      reporterId: user?.id,
      reporterName: user?.displayName,
      targetType: reportTarget.type,
      targetId: reportTarget.id,
      reason,
    });
    setReportTarget(null);
    pushToast("Thank you. Our team will review this report.");
  }

  function handleComment(storyId, text) {
    const { allowed } = screen(text, "comment");
    if (!allowed) return false;

    const newComment = { id: `c${idCounter.current++}`, username: user.displayName, authorId: user.id, text, time: "Just now" };
    setStories((prev) => prev.map((s) => (s.id === storyId ? { ...s, comments: [...s.comments, newComment] } : s)));
    pushToast("Your reply has been posted.");
    return true;
  }

  function handlePublish({ title, content, category, support }) {
    const { allowed } = screen(`${title}\n\n${content}`, "story");
    if (!allowed) return false;

    const id = `s${idCounter.current++}`;
    const newStory = {
      id, username: user.displayName, authorId: user.id, category, title, content,
      time: "Just now", supportCount: 0, comments: [], professionalResponse: null, mine: true, supportType: support,
    };
    setStories((prev) => [newStory, ...prev]);
    pushToast("Your story has been shared anonymously.");
    navigate("story", id);

    setTimeout(() => {
      const pro = PROFESSIONALS[Math.floor(Math.random() * PROFESSIONALS.length)];
      const response = {
        name: pro.name, credential: pro.credential,
        text: "Thank you for sharing this. What you're describing is something many people experience, and it's a meaningful step to put it into words. It may help to talk with a qualified mental-health professional who can get to know your individual situation more closely.",
      };
      setStories((prev) => prev.map((s) => (s.id === id ? { ...s, professionalResponse: response } : s)));
      setNotifications((prev) => [{ id: `n${idCounter.current++}`, text: `${pro.name} responded to your story`, detail: `\u201c${title}\u201d`, time: "Just now", unread: true, kind: "pro" }, ...prev]);
      pushToast(`${pro.name} responded to your story.`);
    }, 4500);
    return true;
  }

  async function handleChangeUsername() {
    const updated = await auth.regenerateIdentity(user.id);
    if (!updated) return;
    setUser(updated);
    pushToast("Your anonymous username has been updated.");
  }

  function handleDeleteStories() {
    setStories((prev) => prev.filter((s) => s.authorId !== user?.id));
    pushToast("Your stories have been deleted.");
  }

  async function handleDeleteAccount() {
    const id = user?.id;
    const result = await auth.deleteAccount(id);
    if (!result.ok) return pushToast(result.error);
    setStories((prev) => prev.filter((s) => s.authorId !== id));
    setSavedIds(new Set());
    setSupportedIds(new Set());
    if (id) {
      deleteTherapyData(id);
    }
    setUser(null);
    navigate("landing");
    pushToast("Your account and identity have been deleted.");
  }

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }

  const activeStory = stories.find((s) => s.id === activeStoryId) || null;
  const unreadCount = notifications.filter((n) => n.unread).length;

  /* Existing pages were written against `user.username`, which is exactly this
     account's public display name. Adapting here keeps them untouched, and
     guarantees they can only ever render the anonymous identity. */
  const sessionUser = user ? { ...user, username: user.displayName } : null;

  /* `mine` is derived per signed-in account rather than stored on the story,
     so My Stories stays correct across sign-out and sign-in. */
  const visibleStories = stories.map((s) => ({ ...s, mine: !!(user && s.authorId === user.id) }));

  void sessionVersion; // re-reads the session below whenever its status changes
  const activeSession = user && activeSessionId ? getSession(user.id, activeSessionId) : null;
  const assessment = user ? getAssessment(user.id) : null;

  return (
    <div className="u-root">
      <GlobalStyle />
      <a href="#main" className="u-skip">Skip to content</a>
      <NavBar view={view} user={user} onNav={navigate} onCreate={goCreate} onSignOut={handleSignOut} unreadCount={unreadCount} />

      <main id="main">
        {view === "landing" && (
          <LandingPage stories={visibleStories} savedIds={savedIds} supportedIds={supportedIds} onOpen={handleOpenStory} onSupport={(id) => (user ? handleSupport(id) : requireAuth("story", id))} onSave={(id) => (user ? handleSave(id) : requireAuth("story", id))} onReport={handleReport} onCreate={goCreate} onNav={navigate} />
        )}
        {view === "how" && <HowItWorksPage onCreate={goCreate} />}
        {view === "about" && <AboutPage onCreate={goCreate} />}
        {(view === "stories" || view === "mystories") && (
          <StoriesPage stories={visibleStories} savedIds={savedIds} supportedIds={supportedIds} onOpen={handleOpenStory} onSupport={(id) => (user ? handleSupport(id) : requireAuth("story", id))} onSave={(id) => (user ? handleSave(id) : requireAuth("story", id))} onReport={handleReport} onCreate={goCreate} onlyMine={view === "mystories"} user={sessionUser} />
        )}
        {view === "story" && (
          <StoryDetailPage story={activeStory} user={sessionUser} savedIds={savedIds} supportedIds={supportedIds} onBack={() => navigate("stories")} onSupport={handleSupport} onSave={handleSave} onReport={handleReport} onComment={handleComment} onRequireAuth={requireAuth} />
        )}
        {view === "create" && <CreateStoryPage user={sessionUser} onPublish={handlePublish} onRequireAuth={requireAuth} />}

        {/* --- Authentication --- */}
        {(view === "signup" || (view === "signin" && !user)) && (
          <SignUpPage onAuthenticated={handleAuthenticated} onNav={navigate} />
        )}
        {view === "login" && (user ? <DashboardPage user={sessionUser} stories={visibleStories} savedIds={savedIds} notifications={notifications} onCreate={goCreate} onOpen={handleOpenStory} onNav={navigate} /> : <LoginPage onAuthenticated={handleAuthenticated} onNav={navigate} />)}
        {view === "forgot" && <ForgotPasswordPage onNav={navigate} />}
        {view === "reset" && (
          <ResetPasswordPage
            token={authToken}
            onNav={navigate}
            onDone={() => { setAuthToken(null); setUser(null); navigate("login"); pushToast("Your password has been updated. Please sign in."); }}
          />
        )}
        {view === "verify" && (
          <VerifyEmailPage
            token={authToken}
            user={user}
            onVerified={(updated) => { setUser(updated); setAuthToken(null); pushToast("Your email address is verified."); }}
            onNav={navigate}
          />
        )}

        {/* --- Members only --- */}
        {view === "dashboard" && (user
          ? <DashboardPage user={sessionUser} stories={visibleStories} savedIds={savedIds} notifications={notifications} onCreate={goCreate} onOpen={handleOpenStory} onNav={navigate} />
          : <SignedOutGate onNav={navigate} />)}
        {view === "notifications" && (user ? <NotificationsPage notifications={notifications} onMarkAllRead={markAllRead} /> : <SignedOutGate onNav={navigate} />)}
        {view === "privacy" && (user
          ? <PrivacyPage user={sessionUser} onChangeUsername={handleChangeUsername} onDeleteStories={handleDeleteStories} onDeleteAccount={handleDeleteAccount} onNav={navigate} onVerifyEmail={() => { auth.resendVerification(user.id); navigate("verify"); }} />
          : <SignedOutGate onNav={navigate} />)}

        {/* --- Professional support --- */}
        {view === "assessment" && (user
          ? <AssessmentPage
              user={user}
              onNav={navigate}
              onComplete={() => { navigate("sessions"); pushToast("Assessment complete. You've been matched with a professional."); }}
              onCrisisDetected={(result) => setModerationResult(result)}
            />
          : <SignedOutGate onNav={navigate} />)}
        {view === "sessions" && (user
          ? <SessionsPage user={user} assessment={assessment} onNav={navigate} onOpenCall={openCall} onOpenChat={openChat} onToast={pushToast} />
          : <SignedOutGate onNav={navigate} />)}
        {view === "call" && (user && activeSession
          ? <CallRoom
              session={activeSession}
              onBack={() => navigate("sessions")}
              onOpenChat={openChat}
              onStatusChange={(id, status) => { setSessionStatus(user.id, id, status); setSessionVersion((v) => v + 1); }}
              onToast={pushToast}
            />
          : <SignedOutGate onNav={navigate} />)}
        {view === "therapychat" && (user && activeSession
          ? <TherapyChatPage user={user} session={activeSession} onBack={() => navigate("sessions")} onModerated={handleChatModerated} onToast={pushToast} />
          : <SignedOutGate onNav={navigate} />)}

        {/* --- Administration --- */}
        {view === "admin" && <AdminModerationPage user={user} />}
        {view === "pharmacy" && (user ? <PharmacyPage key={user.id} user={user} /> : <SignedOutGate onNav={navigate} />)}
        {view === "monitoring" && (user ? <MonitoringPage key={user.id} user={user} /> : <SignedOutGate onNav={navigate} />)}
      </main>

      <Footer onNav={navigate} />
      <SafetyFab onOpen={() => setSafetyOpen(true)} />
      <DevInbox onApplyToken={applyDevToken} />
      {safetyOpen && <SafetyModal onClose={() => setSafetyOpen(false)} />}
      {reportTarget && <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} onSubmit={submitReport} />}
      {moderationResult && (
        <ModerationNotice
          result={moderationResult}
          onClose={() => setModerationResult(null)}
          onGetSupport={() => { setModerationResult(null); goToSupport(); }}
        />
      )}
      {restriction && (
        <RestrictionNotice status={restriction.status} reason={restriction.reason} onClose={() => setRestriction(null)} />
      )}
      <ToastStack toasts={toasts} />
    </div>
  );
}
