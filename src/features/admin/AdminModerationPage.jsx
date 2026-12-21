import React, { useState } from "react";
import {
  ShieldAlert, HeartHandshake, CheckCircle2, Users, Filter, Lock, Inbox,
} from "lucide-react";
import { EmptyState, StatusPill } from "../../ui/primitives.jsx";
import { ACTION } from "../../moderation/aiSupervisor.js";
import {
  listEvents, listAccounts, markReviewed, setAccountStatus, stats, ACCOUNT_STATUS,
} from "../../services/moderationService.js";
import { ROLE } from "../../services/authService.js";

/* The reviewer's queue.
 *
 * Reachable only with the admin role — the check is repeated here rather than
 * relying solely on the nav not showing the link.
 *
 * Reviewers see anonymous display names and the text that triggered a
 * decision. They do not see email addresses, and this page never touches the
 * assessment store: clinical intake belongs to the assigned professional, not
 * to moderation. */

const FILTERS = [
  { id: "open", label: "Needs review", icon: Inbox },
  { id: "crisis", label: "Crisis flags", icon: HeartHandshake },
  { id: "blocked", label: "Blocked", icon: ShieldAlert },
  { id: "all", label: "Everything", icon: Filter },
];

const ACTION_LABEL = {
  [ACTION.BLOCK]: "Blocked",
  [ACTION.FLAG]: "Needs Review",
  [ACTION.SUPPORT]: "Support offered",
  [ACTION.ALLOW]: "Safe",
};

function EventCard({ event, onReviewed }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <div className="u-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, opacity: event.reviewed ? 0.72 : 1 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
            <StatusPill status={ACTION_LABEL[event.action] === "Safe" ? "Safe" : ACTION_LABEL[event.action] === "Blocked" ? "Blocked" : "Needs Review"} />
            {event.selfHarmPresent && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "var(--green-soft)", color: "var(--green-deep)" }}>
                <HeartHandshake size={11} /> Crisis · {event.crisisLevel}
              </span>
            )}
            <span className="u-chip u-chip-outline" style={{ fontSize: 11 }}>{event.surface}</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 8 }}>
            <strong style={{ color: "var(--ink)" }}>{event.displayName}</strong> · {new Date(event.at).toLocaleString()}
          </p>
        </div>
        {event.strikeWeight > 0 && (
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "#B4483F", background: "#FBEEEC", padding: "4px 10px", borderRadius: 999 }}>
            +{event.strikeWeight} strike{event.strikeWeight === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {event.reason && <p style={{ fontSize: 13.5, color: "var(--ink)", lineHeight: 1.6 }}>{event.reason}</p>}

      {event.categories.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {event.categories.map((c) => (
            <span key={c.id} className="u-chip u-chip-outline" style={{ fontSize: 11 }}>
              {c.label} · {c.severity}
            </span>
          ))}
        </div>
      )}

      {event.excerpt && (
        <div>
          <button onClick={() => setOpen((o) => !o)} className="u-btn u-btn-ghost u-btn-sm u-focus" style={{ padding: "4px 8px" }}>
            {open ? "Hide content" : "Show content"}
          </button>
          {open && (
            <p style={{ marginTop: 8, fontSize: 13.5, lineHeight: 1.65, background: "var(--surface-alt)", borderRadius: 12, padding: 14, whiteSpace: "pre-wrap", color: "var(--ink)" }}>
              {event.excerpt}
            </p>
          )}
        </div>
      )}

      {event.reviewed ? (
        <p style={{ fontSize: 12.5, color: "var(--green-deep)", display: "flex", alignItems: "center", gap: 6 }}>
          <CheckCircle2 size={13} /> Reviewed{event.reviewerNote ? ` — ${event.reviewerNote}` : ""}
        </p>
      ) : (
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <input
            className="u-input"
            placeholder="Reviewer note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ flex: "1 1 200px" }}
          />
          <button onClick={() => { markReviewed(event.id, note.trim() || null); onReviewed(); }} className="u-btn u-btn-primary u-btn-sm u-focus">
            Mark reviewed
          </button>
        </div>
      )}
    </div>
  );
}

function AccountRow({ account, onChange }) {
  return (
    <div className="u-card" style={{ padding: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 180px", minWidth: 0 }}>
        <p style={{ fontWeight: 700, fontSize: 14 }}>{account.userId.slice(0, 12)}…</p>
        <p style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
          {account.strikes} strike{account.strikes === 1 ? "" : "s"}
          {account.lastEventAt ? ` · last ${new Date(account.lastEventAt).toLocaleDateString()}` : ""}
        </p>
      </div>
      <StatusPill status={account.status} />
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        {account.status !== ACCOUNT_STATUS.SAFE && (
          <button onClick={() => { setAccountStatus(account.userId, ACCOUNT_STATUS.SAFE, { clearStrikes: true }); onChange(); }} className="u-btn u-btn-secondary u-btn-sm u-focus">
            Clear
          </button>
        )}
        {account.status !== ACCOUNT_STATUS.RESTRICTED && account.status !== ACCOUNT_STATUS.BANNED && (
          <button onClick={() => { setAccountStatus(account.userId, ACCOUNT_STATUS.RESTRICTED); onChange(); }} className="u-btn u-btn-secondary u-btn-sm u-focus">
            Restrict
          </button>
        )}
        {account.status !== ACCOUNT_STATUS.BANNED && (
          <button onClick={() => { setAccountStatus(account.userId, ACCOUNT_STATUS.BANNED); onChange(); }} className="u-btn u-btn-danger u-btn-sm u-focus">
            Ban
          </button>
        )}
      </div>
    </div>
  );
}

export function AdminModerationPage({ user }) {
  const [filter, setFilter] = useState("open");
  const [tab, setTab] = useState("events");
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  // Authorisation check, repeated independently of the navigation.
  if (!user || user.role !== ROLE.ADMIN) {
    return (
      <div className="u-container" style={{ paddingTop: 60, paddingBottom: 90, maxWidth: 640 }}>
        <EmptyState
          icon={Lock}
          title="You don't have access to this area"
          body="Moderation records are restricted to authorised administrators."
        />
      </div>
    );
  }

  const counts = stats();
  const events = listEvents({ filter });
  const accounts = listAccounts();
  void version; // re-read on refresh

  const cards = [
    { label: "Open", value: counts.open, icon: Inbox },
    { label: "Blocked", value: counts.blocked, icon: ShieldAlert },
    { label: "Crisis flags", value: counts.crisis, icon: HeartHandshake },
    { label: "Accounts", value: accounts.length, icon: Users },
  ];

  return (
    <div className="u-container u-fadein" style={{ paddingTop: 44, paddingBottom: 90, maxWidth: 820 }}>
      <h1 className="u-display" style={{ fontSize: 28, fontWeight: 650, marginBottom: 6 }}>AI Supervisor</h1>
      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", marginBottom: 26, lineHeight: 1.6, maxWidth: 620 }}>
        Moderation decisions made automatically, for review by a person. Entries show anonymous display names only —
        email addresses and assessment answers are never shown here.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 28 }} id="admin-stats">
        {cards.map((c) => (
          <div key={c.label} className="u-card" style={{ padding: 18 }}>
            <c.icon size={17} color="var(--primary)" style={{ marginBottom: 10 }} />
            <p className="u-display" style={{ fontSize: 24, fontWeight: 650 }}>{c.value}</p>
            <p style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>{c.label}</p>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <button onClick={() => setTab("events")} className={`u-chip u-focus ${tab === "events" ? "u-chip-active" : "u-chip-outline"}`} style={{ cursor: "pointer" }}>
          Moderation events
        </button>
        <button onClick={() => setTab("accounts")} className={`u-chip u-focus ${tab === "accounts" ? "u-chip-active" : "u-chip-outline"}`} style={{ cursor: "pointer" }}>
          Account standing
        </button>
      </div>

      {tab === "events" && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`u-chip u-focus ${filter === f.id ? "u-chip-active" : "u-chip-outline"}`}
                style={{ cursor: "pointer" }}
              >
                <f.icon size={12} /> {f.label}
              </button>
            ))}
          </div>

          {events.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Nothing in this queue" body="Moderation events appear here as the AI Supervisor reviews what people post." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {events.map((e) => (
                <EventCard key={e.id} event={e} onReviewed={refresh} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === "accounts" && (
        accounts.length === 0 ? (
          <EmptyState icon={Users} title="No accounts have strikes" body="Accounts appear here once the AI Supervisor records a violation against them." />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {accounts.map((a) => (
              <AccountRow key={a.userId} account={a} onChange={refresh} />
            ))}
          </div>
        )
      )}

      <style>{`@media (max-width: 720px){ #admin-stats{ grid-template-columns: repeat(2,1fr) !important; } }`}</style>
    </div>
  );
}

export default AdminModerationPage;
