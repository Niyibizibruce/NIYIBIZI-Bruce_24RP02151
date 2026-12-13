# Specification Review, Gap Analysis & Verification Plan

**Source Document:** Final Year Project Management System — System Requirements and Workflow Specification (Version 1.0, 11 December 2026)  
**Review Date:** 11 December 2026  

---

## 1. Executive Summary

The v1.0 specification clearly defines the four actors (Student, Lecturer, Head of Department, Administrator), the core submission-to-approval lifecycle, strict HOD-only duplicate-detection visibility (`FR-06`–`FR-07`, `FR-17`–`FR-23`), RP Musanze College context (`2xRPxxxx` generic pattern), and the dark-green/light-neutral UI architecture (`FR-24`–`FR-30`).

However, several operational transitions, ownership rules, and failure-handling paths are left open (acknowledged in Section 11) or contain subtle ambiguities that must be resolved before database and API implementation.

---

## 2. Gap Analysis & Ambiguities Identified

### 2.1 Workflow & State-Transition Gaps

| ID | Area | Gap / Ambiguity in Spec | Risk | Recommended Resolution |
|---|---|---|---|---|
| **G-01** | **Lecturer Assignment** | Section 3 states *"The assigned lecturer supervises the project"* and `FR-04` allows supervising multiple projects, but **no requirement specifies who assigns a lecturer or when assignment occurs**. | Projects could remain unassigned after submission, blocking `Under Lecturer Review`. | Allow HOD (of the student's department) or Administrator to assign/reassign a department Lecturer to a project, and optionally allow students to request a preferred supervisor at proposal submission. |
| **G-02** | **Post-Submission Status** | Section 4 Step 2 moves from proposal submission directly to Step 3 (Lecturer supervision), while Section 5 lists both `Draft` and `In Progress` before `Under Lecturer Review`. | Ambiguity on whether `Submit Proposal` transitions to `In Progress` or `Under Lecturer Review`, and when editing locks. | Define explicit state machine: `Draft` (student preparing, editable) → Student submits → `In Progress` (editable, lecturer assigned/supervising, AI duplicate check runs) → Lecturer starts/records review → `Under Lecturer Review` → All required ticks complete → auto-forward to `Pending HOD Approval` (student editing locked per `FR-11`). |
| **G-03** | **Reopened Project Target Status & Tick Reset** | Section 4 Step 8 & `FR-16` state reopening restores student editing and requires lecturer re-verification, but do not specify the target status after HOD reopens a `Revision Required` project. | If ticks remain `true`, `FR-10` could immediately re-forward without re-verification. | Reopening transitions status from `Revision Required` → `In Progress`, sets `is_student_editable = true`, resets all lecturer completion ticks (`completed = false`, preserving historical tick events in `audit_logs`), and increments `submission_version`. |
| **G-04** | **Resubmission Duplicate Re-check** | `FR-06` triggers duplicate checking when a student submits a proposal, but does not address what happens after a reopened project is edited and resubmitted. | Substantially rewritten proposals would have stale similarity scores. | Re-run the AI similarity check whenever a student submits or resubmits a `Draft`/`In Progress` proposal for review, tagging each check with `submission_version`. |

### 2.2 Role, Department & Data Scoping Gaps

| ID | Area | Gap / Ambiguity in Spec | Risk | Recommended Resolution |
|---|---|---|---|---|
| **G-05** | **Department Association for Students, Lecturers & Projects** | `FR-03` associates each HOD with one department, and Section 8 scopes HOD review to *"the HOD's department"*, but `FR-01`/`FR-02` omit department fields for Students, Lecturers, and Projects. | HOD cannot filter or isolate departmental projects reliably. | Require `department_id` on `users` (for Students, Lecturers, and HODs; optional/null for Admin) and `projects`. Enforce unique active HOD per department or 1:1 department assignment per `FR-03`. |
| **G-06** | **Registration Number Privacy (`Section 14.1`)** | `Section 14.1` prohibits exposing student registration numbers to unauthorized users, without listing which roles are authorized. | Accidental leakage in search results, duplicate-match previews, or public endpoints. | Authorize registration number visibility only for: (a) the owning Student, (b) the assigned Lecturer, (c) the department HOD, and (d) Administrators. Redact or omit registration numbers in cross-department duplicate-match summaries unless explicitly permitted. |
| **G-07** | **Cross-Department Duplicate Match Inspection** | `FR-06` searches institution-wide across all departments, while `FR-03` & Section 8 limit HOD management to one department. | HOD needs enough context to evaluate a cross-department match without gaining edit/approval control over another department's project. | Allow HODs to view read-only metadata (title, abstract, department, academic year, similarity score, HOD decision history) for institution-wide matched candidates, while restricting approve/reject/reopen actions strictly to projects in the HOD's own department. |
| **G-08** | **Single vs. Group FYPs** | The spec models one Student per proposal (`FR-01`, `FR-05`). | Real college projects sometimes involve pairs/teams. | Implement single-student ownership in v1.0 to match `FR-01`–`FR-16` directly, while using a clean `projects.student_id` foreign key that can later expand to a `project_members` table without breaking workflows. |

### 2.3 AI Service, Security & Reliability Gaps

| ID | Area | Gap / Ambiguity in Spec | Risk | Recommended Resolution |
|---|---|---|---|---|
| **G-09** | **AI Service Unavailability / Latency** | Section 15 proposes a separate Python Sentence Transformers microservice over HTTP. No fallback is defined if the Python service is down or cold-starting. | Proposal submission could crash or silently skip duplicate detection. | Record a `duplicate_check_runs` entry with status `PENDING` / `COMPLETED` / `FAILED`. Submit proposals non-blockingly or with graceful timeout fallback (e.g., local TF-IDF / token overlap fallback flagged as `FALLBACK_LEXICAL` or retry queue), never blocking student submission or showing error details to students/lecturers. |
| **G-10** | **Server-Side Leakage of Duplicate Results** | `FR-07` & `FR-20` forbid Students and Lecturers from seeing duplicate results. | Returning duplicate flags in a shared `GET /api/projects/:id` payload would leak sensitive data even if the React UI hides it. | Never include duplicate-check data in Student or Lecturer API serializers/DTOs. Serve duplicate-check endpoints exclusively under `/api/hod/duplicate-checks/*` guarded by `requireRole('HOD')`. |
| **G-11** | **Account Lifecycle & Admin Controls** | `FR-02` covers creating Lecturer and HOD accounts, and Section 17.2 mentions `User Accounts`, `Departments`, `System Settings`, and `Audit Logs`, which are absent from `FR-01`–`FR-16`. | Missing password reset, account deactivation, and registration-number correction audit trail (`Section 14.1`). | Include `is_active` toggle, password hashing (`bcryptjs`), controlled registration-number correction endpoint (Admin-only, audited), and department CRUD in the backend API. |

---

## 3. Security & Validation Checklist

1. **Authentication & Session Hygiene**
   - Passwords hashed with bcrypt (cost >= 10); never returned in API responses.
   - Signed JWT access tokens (`httpOnly` or `Authorization: Bearer`) carrying `userId`, `role`, and `departmentId`, re-validated against current DB user state (`is_active`) on protected requests.
2. **Role-Based & Object-Level Access Control (RBAC + IDOR Prevention)**
   - **Student:** Read/write only `projects` where `student_id === req.user.id`; edits blocked (`403`/`409`) whenever status is `Pending HOD Approval`, `Revision Required`, or `Approved`.
   - **Lecturer:** Read/tick only `projects` where `lecturer_id === req.user.id`. Cannot approve, reject, reopen, or query duplicate-check endpoints (`403`).
   - **HOD:** Manage/decide/reopen only `projects` where `department_id === req.user.departmentId`; view institution-wide duplicate-check results (`FR-07`).
   - **Administrator:** Create Lecturer/HOD accounts (`FR-02`), manage departments, correct registration numbers (`Section 14.1`), and inspect audit logs. Cannot self-approve projects or bypass workflow rules.
3. **Input Validation & Data Integrity**
   - Registration number regex validation (`^2[0-9]RP[0-9]{4}$` for the generic `2xRPxxxx` college format, configurable via system settings) and uniqueness enforcement.
   - `FR-13`: Reject/return action must validate a non-empty `reason` (trimmed length >= 10 characters).
   - Parameterized SQL queries throughout (`mysql2` / prepared statements) to eliminate SQL injection.
   - Strict server-side state-machine guard for every workflow transition (`FR-10`, `FR-11`, `FR-14`, `FR-15`, `FR-16`).

---

## 4. Acceptance Test Plan (Mapped to Section 12 & FR-01–FR-30)

| Test ID | Spec Reference | Scenario | Expected Result |
|---|---|---|---|
| **TC-01** | `Sec 12.1`, `FR-01`, `Sec 14.1` | Student self-registers with valid unique `2xRPxxxx` registration number (e.g., `24RP0101`). | Account created with `STUDENT` role without Admin intervention; duplicate or malformed reg number rejected (`400`/`409`). |
| **TC-02** | `Sec 12.2`, `FR-02`, `FR-03` | Administrator creates a Lecturer and a Department HOD account. | Accounts created; HOD is bound to one department; non-Admin callers receive `403`. |
| **TC-03** | `Sec 12.3`, `FR-04` | One Lecturer is assigned to 2+ student projects and opens Assigned Projects. | All assigned projects appear; lecturer can record completion ticks independently for each. |
| **TC-04** | `Sec 12.4`, `FR-09`, `FR-10` | Lecturer completes 4 of 5 required completion stages and attempts to forward to HOD. | System prevents forwarding (`409` / disabled action); status remains `Under Lecturer Review`. |
| **TC-05** | `Sec 12.5`, `FR-10`, `FR-11` | Lecturer completes the final (5th) required stage. | Project automatically transitions to `Pending HOD Approval`; student edit endpoints return `403/409` (locked). |
| **TC-06** | `Sec 12.6`, `FR-06`, `FR-07`, `FR-20` | Student submits proposal; Student, Lecturer, and HOD each inspect project endpoints and UI. | AI similarity run executes institution-wide; HOD sees ranked matches & scores; Student and Lecturer API responses and UI contain zero duplicate-check data. |
| **TC-07** | `Sec 12.7`, `FR-21`, `FR-22`, `FR-23` | HOD reviews candidate matches and records decision (`DUPLICATE`, `NOT_DUPLICATE`, `FURTHER_REVIEW`). | Decision saved with notes, timestamp, model version, and HOD ID in audit record; AI never auto-rejects. |
| **TC-08** | `Sec 12.8`, `FR-12`, `FR-13` | HOD rejects/returns a project without reason, then with reason. | Empty reason rejected (`400`); valid reason transitions project to `Revision Required`; student still cannot edit. |
| **TC-09** | `Sec 12.9`, `FR-14`, `FR-15`, `FR-16` | Student or Lecturer attempts to reopen `Revision Required` project; then HOD reopens it. | Student/Lecturer receive `403`; HOD reopen transitions status to `In Progress`, restores student editing, and resets lecturer ticks for mandatory re-verification. |
| **TC-10** | `FR-24`–`FR-30` | Render all 4 role dashboards on desktop and mobile viewports. | Dark-green (`#123B2B`) sidebar, deep-green (`#174D36`) primary actions, `#F3F6F3` workspace, collapsible mobile drawer, text+colour status badges, confirmation modals on approve/reject/reopen. |
