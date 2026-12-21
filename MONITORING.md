# Well-being Monitoring — working local prototype

Unspoken now includes a separate **Well-being** workspace for continuous, consent-based support monitoring. It demonstrates check-in → explainable prioritization → human review → intervention → follow-up → aggregate insight. Existing community, therapy and Pharmacy features remain available. No community conversations or pharmacy records enter the monitoring model.

This is **DEMO / FICTIONAL DATA**. It is not affiliated with NHAA, an official government portal, or a clinical service. No external messages, emergency dispatches, real calls, legal decisions, benefit decisions or referrals occur.

## Start quickly

The existing React/Vite, Express, Mongoose and local MongoDB architecture is reused to avoid a disruptive PostgreSQL/Prisma or styling migration. Node 22+ is required. No new paid services or packages are needed.

```powershell
npm.cmd install
# First setup only; do not overwrite an existing .env:
Copy-Item .env.example .env
```

Generate a private encryption key once:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Put the 64 hexadecimal characters into `MONITORING_ENCRYPTION_KEY` in `.env`. Keep the key private and backed up; replacing it makes existing encrypted records unreadable. A key was generated in the local `.env` during implementation. Never commit it.

Use separate terminals:

```powershell
npm.cmd run db:local
```

```powershell
npm.cmd run db:seed
npm.cmd run db:seed:monitoring
npm.cmd run server
```

```powershell
npm.cmd run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173, use the existing sign-in form and select **Well-being**. Monitoring staff are routed directly to their workspace after login. Seeding creates missing fixtures only; it does not overwrite existing cases or reset their histories. Mongoose initializes indexes automatically at startup; no destructive migration is required. A local MongoDB replica set is required for transactions; see [README](README.md).

## Demo accounts

All monitoring accounts use **`SupportDemo123`**.

| Email | Permission |
|---|---|
| `beneficiary@unspoken.local` | Own case and check-ins |
| `counsellor@unspoken.local` | Assigned Pune cases and private narratives |
| `district@unspoken.local` | Pune coordination, limited case details and assignment |
| `state@unspoken.local` | Maharashtra aggregates only |
| `national@unspoken.local` | National/state aggregates only |

Additional seeded counsellor/district accounts use `counsellor.nagpur`, `counsellor.bhopal`, `counsellor.indore`, `district.nagpur`, `district.bhopal`, `district.indore` at `unspoken.local`. There are 24 beneficiaries across Pune, Nagpur, Bhopal and Indore; additional beneficiary accounts are `beneficiary2` through `beneficiary24` at `unspoken.local`.

New users use the shared registration and demo email verification flow, then enroll with separate monitoring consent. Staff roles cannot be self-selected or set by public APIs. Registration remains the existing email/password flow and adult community acknowledgement; age acknowledgement is **not** monitoring consent or a clinical safeguard. Real minor/guardian onboarding, mobile OTP and safeguarding procedures are not implemented. The monitoring module itself does not enforce a new age gate.

## Walkthrough

1. Sign in as the beneficiary. View appointments, support status and previous check-ins. Switch between English, Hindi and Marathi for the guided check-in.
2. Answer up to eight trauma-informed multiple-choice questions; every answer can be skipped. Optional text is limited and incident details are never required.
3. Submit. Open **Why was this generated?** for score, previous score, change, contributing factors, model version, inputs and limitations. Patient-facing language offers support rather than labeling the person.
4. Request counselling, report a safety concern, request financial/rehabilitation/legal support, or submit a correction request. Urgent situations show direct human contact options; the prototype never claims to have contacted a responder.
5. Sign in as the counsellor. Filter the assigned queue by district, priority, date, unresolved alerts and follow-up. Read trends and previous interactions, acknowledge/escalate/resolve alerts, record private notes, schedule appointments, authorize demo interventions, override priority with a reason and record outcomes.
6. Sign in as the district officer. Coordinate the scoped district and assign its authorized counsellors. Raw narratives and clinical notes are not exposed. Assignment outside the district is rejected by the API.
7. State and national accounts show KPI cards, district/state comparisons, support demand, completed interventions, alert resolution times and aggregated weekly trends. Individual case endpoints are forbidden for these roles. Groups/weeks with fewer than five cases are suppressed.
8. As the beneficiary, withdraw consent. Check-in submissions and staff access are blocked immediately on the backend. Consent can be restored explicitly. Separate opt-in enables a **synthetic** voice-feature demonstration; no microphone data is captured.

## Backend and data design

`server/monitoring/` contains `models.js`, `routes.js`, `analysis.js`, `crypto.js`, `channels.js`, `scheduler.js`, `seed.js`, tests and the live smoke script. `src/features/monitoring/` contains the dashboards, enrollment, check-in interface, shared charts/explanations, translations and responsive styles.

The shared `User` model adds staff roles and state/district scope. Monitoring models:

- **MonitoringCase:** UUID case ID, pseudonymous reference, beneficiary relationship, district, assignment, consent state and encrypted preferences/latest assessment/support stage.
- **CheckIn:** UUID, submission idempotency reference, encrypted responses/assessment/prediction/channel receipt, timestamps and retention expiry.
- **WorkItem:** typed alerts, support requests, interventions, appointments, counsellor notes, corrections, communications and notifications, with encrypted payloads and lifecycle state.
- **ConsentRecord:** versioned processing/voice consent, language and timestamp.
- **AuditLog:** append-only application records of actor, role, case, action and before/after state, with encrypted reasons and configured retention expiry.

Responses, assessments and predictions are embedded in check-in payloads; other conceptual entities use typed WorkItems instead of creating many unrelated collections. Case changes and audit entries commit transactionally. Concurrent check-in retries with the same submission UUID produce one record. Patient-provided scores, priorities and unexpected input fields are rejected. An explicit human authorization checkbox is required for intervention, note, scheduling, stage and override actions.

### APIs (`/api/monitoring`)

- `GET /options`, `GET /home`
- `POST /enroll`
- `GET /cases/:id`
- `POST /cases/:id/check-ins`, `/requests`, `/consent`
- `GET /staff`, `POST /cases/:id/assign`
- `POST /cases/:id/actions`
- `PATCH /cases/:id/items/:itemId`

All use the existing authenticated HttpOnly session, origin/request-header CSRF checks, rate limiter and safe error envelope. Authorization is enforced server-side by role, assignment and district. High-level analytics never return user IDs, case IDs or narrative text. Pharmacy/admin/professional roles do not automatically gain monitoring access.

## Demo AI methodology

The replaceable deterministic adapter is `analysis.js`, version `unspoken-support-rules-1.0-demo`. This is a rule-based simulation, **not a trained or clinically validated AI model**.

- Eight responses use 0–3 difficulty scales. Stress, sleep, general well-being, daily activities, financial/rehabilitation and legal stress use weight 3; explicit safety and intimidation use weight 5.
- Optional multilingual concern-language matches contribute at most 8 demo points. A request for counselling contributes 3. Scores are clamped to 0–100. At least three structured answers are needed for a numeric score; text alone cannot determine a score or a low-concern classification.
- Default internal thresholds are 30/60/80. Safety answers, substantial score increases, help requests, missed intervals, unresolved requests and upcoming appointments contribute to **human review priority**, not a probability of harm.
- The voice demo returns fixed fictional acoustic features only after separate consent. It contributes nothing to the score and performs no real recording, emotional inference, lie detection or biometric processing.
- Model explanations disclose partial data, lexicon/negation errors, language limitations, inputs used and excluded. Indicators do not establish causes, diagnosis, safety or legal eligibility. No protected attributes are inferred.
- A one-minute local scheduler creates an optional follow-up when a suggested check-in is overdue. It does not increase the distress score or penalize non-response, and warns reviewers about connectivity/access barriers. No scheduled work runs when the local server is stopped.
- UI queues refresh every 30 seconds. External SMS, IVRS, mobile, helpline and portal adapters are simulated receipts; the structured web/chatbot interaction is functional. The chatbot is guided, not a free-form generative model.

## Security, privacy and retention

`MONITORING_ENCRYPTION_KEY` encrypts sensitive monitoring payloads using AES-256-GCM with a random nonce per record. Identifier/index metadata, geography, statuses, consent metadata and the existing shared account fields remain plaintext. This is application-level field encryption, not full-disk/database encryption or an audited key-management system.

`MONITORING_RETENTION_DAYS` defaults to 180 for check-ins and work items. MongoDB TTL expiry is asynchronous. `MONITORING_AUDIT_RETENTION_DAYS` defaults to 365. Audit mutation APIs do not exist; model hooks also reject normal update/delete operations. Database administrators and TTL maintenance are outside that application immutability boundary. Latest case summaries and consent metadata remain until account deletion; account deletion removes monitoring case data while audit records follow their separate retention policy. Consent withdrawal prevents new processing/staff access but does not imply immediate erasure.

Local development uses **loopback HTTP**, suitable only for fictional demo data. For TLS, configure `TLS_CERT_PATH` and `TLS_KEY_PATH` with a trusted certificate covering `127.0.0.1`/localhost; update `APP_ORIGINS` to the corresponding HTTPS origin and restart backend/Vite. Vite and the API both support the supplied TLS certificate. If using a private CA, configure Node trust via `NODE_EXTRA_CA_CERTS`; do not disable certificate verification. Production-mode API startup refuses to run without TLS paths. Certificate provisioning, production deployment and transport security verification are not completed by this prototype.

No raw sensitive information is logged or included in URL query strings. Public role assignment is prohibited. The demo email outbox and published credentials are local development features and must never be exposed publicly. Encryption keys require a managed secret store, rotation and recovery procedure before production. Formal retention/legal/security review is required; no compliance certification is claimed.

## Validation and limits

```powershell
npm.cmd test
npm.cmd run test:monitoring
npm.cmd run build
npm.cmd run lint
# With seeded database and API running (adds one fictional check-in/follow-up):
node server/monitoring/smoke.js
```

Tests cover scoring, missing answers, multilingual signals, voice exclusion, ciphertext integrity, consent and withdrawal, ownership and assignment, aggregate-only roles, duplicate submissions, input tampering, human authorization, audit immutability, district redaction, small-group suppression and overdue follow-up. Existing moderation/pharmacy tests remain in the suite. The build passes; the three existing App.jsx lint warnings remain unrelated.

Browser visual/accessibility review remains necessary. Translation quality requires native-speaker review. Queue queries are capped at 500 cases and individual histories at 60 check-ins / 100 work items; production pagination and workload scaling remain future work. Aggregate suppression alone is not formal anonymization or differential privacy. No genuine efficacy, fairness, calibration, predictive validity or model-performance metrics are claimed. Model monitoring displays provenance and limitations rather than invented accuracy numbers.

Before real deployment, obtain clinical, legal, security, fairness and real-world validation; establish trained staffing and approved escalation protocols; implement real identity/role provisioning, email/mobile verification, child/guardian safeguards, corrected-data workflows, validated multilingual/voice models, delivery acknowledgements and integration contracts. No automated score may deny benefits, change legal status, or independently authorize a major intervention.
