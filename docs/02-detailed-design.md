# Detailed System Design & Architecture Specification

**Project:** Final Year Project (FYP) Management System — RP Musanze College Context  
**Version:** 1.0  
**Date:** 11 December 2026  

---

## 1. Resolution of Section 11 Open Design Items

| # | Section 11 Open Item | Agreed Design Decision |
|---|---|---|
| 1 | **Lecturer Completion Stages (Exact List & Order)** | Five required stages (`completion_stages`, ordered 1–5):<br>1. `STAGE_1_TOPIC_SCOPE` — Topic & Problem Scope Confirmed<br>2. `STAGE_2_LITERATURE_METHOD` — Methodology & Technical Design Reviewed<br>3. `STAGE_3_PROPOSAL_DOC` — Proposal Document & Structure Verified<br>4. `STAGE_4_ETHICS_FEASIBILITY` — Resource, Data & Ethical Feasibility Checked<br>5. `STAGE_5_FINAL_SUBMISSION` — Final Supervisory Endorsement |
| 2 | **Proposal Fields for Similarity Check** | Non-empty values from: `title`, `abstract`, `problem_statement`, `objectives`, `methodology`, and `keywords`. Missing/blank fields are excluded without padding (`Sec 15.3`). |
| 3 | **Similarity Algorithm & Thresholds** | Cosine similarity over normalized semantic embeddings from Python Sentence Transformers (`all-MiniLM-L6-v2`), with automatic local TF-IDF cosine fallback if offline/model-unavailable:<br>• `>= 0.75` — **High Similarity** (Flagged)<br>• `0.55 – 0.74` — **Moderate Similarity** (Flagged)<br>• `< 0.55` — **Low / Clear** (top matches `>= 0.25` still recorded for HOD context) |
| 4 | **Project Categories & HOD Search Filters** | **Departments (Sec 13):** `ICT`, `EEE`, `CIV`, `AGR`, `HOS`.<br>**Categories:** `Software & Web Systems`, `AI, Data Science & Analytics`, `IoT, Embedded & Automation`, `Networking & Cybersecurity`, `Civil, Construction & Water Systems`, `Agricultural & Food Technology`, `Hospitality & Operations Management`, `E-Commerce & Digital Business`.<br>**HOD Filters:** keyword, status, category, academic year, assigned lecturer, duplicate flag level, and duplicate decision status. |
| 5 | **HOD Review Outcomes** | **Project outcomes:** `Approved` or `Revision Required` (rejected/returned with mandatory reason `>= 10` chars; locked until HOD reopens).<br>**Duplicate outcomes (`Sec 15.2`):** `PENDING`, `DUPLICATE`, `NOT_DUPLICATE`, `FURTHER_REVIEW`. |
| 6 | **Notification Channels & Events** | Role-scoped in-app notifications (`notifications` table) triggered on: proposal submission, lecturer assignment, stage verification, auto-forwarding to HOD, HOD approval/rejection, project reopening, and **HOD-only** duplicate-flag alerts. |
| 7 | **Audit-History Details** | Immutable `audit_logs` capturing `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `summary`, `metadata_json` (old/new status, stage code, reason, AI model name/version, score, candidate IDs, reg-number changes), and UTC timestamp. |

---

## 2. Project Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> Draft : Student creates proposal
    Draft --> InProgress : Student submits proposal\n(Triggers AI duplicate check)
    InProgress --> UnderLecturerReview : Lecturer starts review / ticks stage
    UnderLecturerReview --> PendingHODApproval : All 5 required ticks complete\n(Auto-forward, locks student editing)
    InProgress --> PendingHODApproval : All 5 required ticks complete\n(Auto-forward, locks student editing)
    PendingHODApproval --> Approved : HOD approves
    PendingHODApproval --> RevisionRequired : HOD rejects/returns with reason\n(Remains locked to student)
    RevisionRequired --> InProgress : HOD reopens project\n(Restores student editing & resets ticks)
```

### Editability & Lock Matrix

| Status | Student Can Edit Proposal? | Lecturer Can Tick Stages? | HOD Can Decide / Reopen? |
|---|---|---|---|
| `Draft` | Yes | No | Assign lecturer only |
| `In Progress` | Yes | Yes | Assign lecturer |
| `Under Lecturer Review` | Yes (until 5th tick completes) | Yes | Assign lecturer |
| `Pending HOD Approval` | **No (Locked - FR-11)** | No | Approve / Reject-Return |
| `Revision Required` | **No (Locked until reopened - Sec 5)** | No | **Reopen (HOD only - FR-14)** |
| `Approved` | **No (Final)** | No | Read-only |

---

## 3. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    departments ||--o{ users : contains
    departments ||--o{ projects : owns
    users ||--o{ projects : "submits (student)"
    users ||--o{ projects : "supervises (lecturer)"
    projects ||--o{ project_stage_ticks : has
    completion_stages ||--o{ project_stage_ticks : defines
    projects ||--o{ duplicate_check_runs : checked_by
    duplicate_check_runs ||--o{ duplicate_matches : produces
    projects ||--o{ duplicate_matches : matched_against
    projects ||--o{ project_decisions : receives
    users ||--o{ notifications : receives
    users ||--o{ audit_logs : triggers

    departments {
        int id PK
        string code UK
        string name
        datetime created_at
    }
    users {
        int id PK
        string full_name
        string email UK
        string password_hash
        string role "STUDENT|LECTURER|HOD|ADMIN"
        string registration_number UK "2xRPxxxx for STUDENT"
        int department_id FK
        boolean is_active
        datetime created_at
    }
    projects {
        int id PK
        int student_id FK
        int lecturer_id FK
        int department_id FK
        string title
        string category
        string academic_year
        text abstract
        text problem_statement
        text objectives
        text methodology
        string keywords
        string status
        boolean is_student_editable
        int submission_version
        text latest_hod_reason
        datetime submitted_at
        datetime created_at
        datetime updated_at
    }
    completion_stages {
        int id PK
        int stage_order UK
        string code UK
        string title
        text description
        boolean is_required
    }
    project_stage_ticks {
        int id PK
        int project_id FK
        int stage_id FK
        int lecturer_id FK
        boolean is_completed
        text note
        datetime ticked_at
    }
    duplicate_check_runs {
        int id PK
        int project_id FK
        int submission_version
        string status "PENDING|COMPLETED|FAILED"
        string model_name
        string model_version
        float max_similarity
        string risk_level "HIGH|MODERATE|LOW"
        string hod_decision "PENDING|DUPLICATE|NOT_DUPLICATE|FURTHER_REVIEW"
        text hod_decision_notes
        int reviewed_by_hod_id FK
        datetime reviewed_at
        datetime created_at
    }
    duplicate_matches {
        int id PK
        int check_run_id FK
        int matched_project_id FK
        float similarity_score
        int rank_order
    }
```

---

## 4. System Architecture

```mermaid
flowchart LR
    UI["React SPA (Vite + Tailwind / Custom CSS)<br/>Dark-Green Sidebar (#123B2B) + #F3F6F3 Workspace"]
    API["Node.js + Express REST API<br/>JWT Auth, RBAC, State Machine, Audit Logs"]
    DB[("MySQL 8+ (Primary)<br/>or Node SQLite (Local Dev Fallback)")]
    AI["Python FastAPI AI Service<br/>Sentence Transformers + Cosine Similarity<br/>(TF-IDF Fallback)"]

    UI <-->|"HTTPS / JSON + Bearer JWT"| API
    API <-->|"Parameterized SQL"| DB
    API -->|"POST /api/v1/similarity/check<br/>(Timeout-safe)"| AI
    AI -->|"Ranked candidate IDs & scores"| API
```

---

## 5. REST API Contract

### 5.1 Authentication & Profile
- `POST /api/auth/register` — Student self-registration (`FR-01`, validates `2xRPxxxx` format & uniqueness).
- `POST /api/auth/login` — Email or registration number + password login; returns JWT + user profile.
- `GET /api/auth/me` — Current authenticated user profile.
- `GET /api/departments` — Public/authenticated department list (for registration & filtering).

### 5.2 Student Endpoints (`role = STUDENT`)
- `GET /api/projects/mine` — Get student's own FYP proposal(s), stage tick progress (no duplicate data).
- `POST /api/projects` — Create `Draft` or immediately submit (`In Progress`) an FYP proposal (`FR-05`).
- `PUT /api/projects/:id` — Update proposal fields (rejected `409` if `!is_student_editable`).
- `POST /api/projects/:id/submit` — Submit `Draft` or resubmit reopened `In Progress` proposal; triggers institution-wide AI duplicate check (`FR-06`).

### 5.3 Lecturer Endpoints (`role = LECTURER`)
- `GET /api/lecturer/projects` — List projects assigned to this lecturer (`FR-04`).
- `GET /api/lecturer/projects/:id` — View assigned project & completion stage checklist (no duplicate data).
- `POST /api/lecturer/projects/:id/ticks/:stageId` — Toggle/mark completion stage (`FR-09`); when all required stages are complete, automatically sets `Pending HOD Approval`, locks student editing (`FR-10`, `FR-11`), and logs audit + HOD notification.

### 5.4 HOD Endpoints (`role = HOD`, scoped to HOD's department except read-only duplicate matches)
- `GET /api/hod/projects` — Search & filter department projects (`FR-08`) with category, status, academic year, lecturer, and keyword filters.
- `GET /api/hod/projects/:id` — Detailed project review view (includes completion ticks, decision history, and duplicate-check summary).
- `POST /api/hod/projects/:id/assign-lecturer` — Assign/reassign a department lecturer to supervise the project.
- `POST /api/hod/projects/:id/decision` — `APPROVE` or `REJECT` (`Revision Required`, requires `reason` >= 10 chars per `FR-12`, `FR-13`).
- `POST /api/hod/projects/:id/reopen` — Reopen `Revision Required` project (`FR-14`, `FR-15`, `FR-16`): restores student editing, sets status `In Progress`, resets stage ticks for re-verification.
- `GET /api/hod/duplicate-checks` — List institution-wide duplicate-check runs for department submissions (`FR-07`, `FR-20`).
- `GET /api/hod/duplicate-checks/:runId` — View ranked matched projects (institution-wide read-only comparison) and similarity scores (`FR-19`).
- `POST /api/hod/duplicate-checks/:runId/decision` — Record HOD duplicate verdict (`DUPLICATE`, `NOT_DUPLICATE`, `FURTHER_REVIEW`) with notes (`FR-22`, `FR-23`).

### 5.5 Administrator Endpoints (`role = ADMIN`)
- `GET /api/admin/users` — List accounts filtered by role/department.
- `POST /api/admin/users` — Create `LECTURER` or `HOD` account (`FR-02`, enforces department assignment for HOD per `FR-03`).
- `PATCH /api/admin/users/:id/status` — Activate/deactivate account.
- `PATCH /api/admin/users/:id/registration-number` — Controlled, audited registration-number correction (`Sec 14.1`).
- `GET /api/admin/departments` / `POST /api/admin/departments` — Manage departments.
- `GET /api/admin/audit-logs` — Searchable immutable audit log viewer (`Sec 17.2`).
- `GET /api/admin/settings` / `PUT /api/admin/settings` — View/update similarity thresholds and reg-number pattern.

### 5.6 Shared Notifications
- `GET /api/notifications` — Role-filtered notifications for current user.
- `PATCH /api/notifications/:id/read` — Mark notification read.
