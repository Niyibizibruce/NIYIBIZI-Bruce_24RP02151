import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDbForTests } from '../src/db/index.js';
import { createApp } from '../src/app.js';

let server;
let baseUrl;

async function api(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('FYP Management System Acceptance Tests (TC-01 to TC-09)', () => {
  let adminToken;
  let hodToken;
  let lecturerToken;
  let studentToken;
  let ictDeptId;
  let eeeDeptId;
  let createdLecturerId;
  let workflowProjectId;
  let duplicateRunId;

  before(async () => {
    await resetDbForTests(':memory:');
    const app = createApp();
    server = app.listen(0);
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    const depts = await api('/api/departments');
    ictDeptId = depts.data.departments.find((d) => d.code === 'ICT').id;
    eeeDeptId = depts.data.departments.find((d) => d.code === 'EEE').id;

    adminToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin@rpmusanze.ac.rw', password: 'Admin123!' },
    })).data.token;

    hodToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'hod.ict@rpmusanze.ac.rw', password: 'Hod123!' },
    })).data.token;
  });

  after(async () => {
    server?.close();
  });

  it('TC-01: Student self-registers with valid 2xRPxxxx format without admin intervention', async () => {
    const bad = await api('/api/auth/register', {
      method: 'POST',
      body: {
        full_name: 'Invalid Reg Student',
        email: 'badreg@rpmusanze.ac.rw',
        password: 'Password123',
        registration_number: 'INVALID99',
        department_id: ictDeptId,
      },
    });
    assert.equal(bad.status, 400);

    const ok = await api('/api/auth/register', {
      method: 'POST',
      body: {
        full_name: 'Test Student Four',
        email: 'student4@rpmusanze.ac.rw',
        password: 'Password123',
        registration_number: '25RP039912',
        department_id: ictDeptId,
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.user.role, 'STUDENT');
    assert.equal(ok.data.user.registration_number, '25RP039912');
    studentToken = ok.data.token;
  });

  it('TC-02: Only Admin can create Lecturer and HOD accounts', async () => {
    const forbidden = await api('/api/admin/users', {
      method: 'POST',
      token: studentToken,
      body: {
        full_name: 'Unauthorized Lecturer',
        email: 'unauth@rpmusanze.ac.rw',
        password: 'Password123',
        role: 'LECTURER',
        department_id: ictDeptId,
      },
    });
    assert.equal(forbidden.status, 403);

    const created = await api('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      body: {
        full_name: 'Dr. Test Supervisor',
        email: 'test.lect@rpmusanze.ac.rw',
        password: 'Password123',
        role: 'LECTURER',
        department_id: ictDeptId,
      },
    });
    assert.equal(created.status, 201);
    createdLecturerId = created.data.user.id;

    lecturerToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'test.lect@rpmusanze.ac.rw', password: 'Password123' },
    })).data.token;
  });

  it('TC-03 & TC-06: Student submits proposal; institution-wide AI duplicate check runs and is visible ONLY to HOD', async () => {
    // Proposal intentionally similar to seeded AGR IoT soil moisture project to verify cross-department search
    const created = await api('/api/projects', {
      method: 'POST',
      token: studentToken,
      body: {
        title: 'IoT Automated Soil Moisture Irrigation Portal for Smallholder Farmers',
        category: 'IoT, Embedded & Automation',
        abstract: 'Automated drip irrigation system using ESP32 soil moisture sensors and solar pumps to optimize farm water usage.',
        problem_statement: 'Manual irrigation wastes water during dry seasons.',
        objectives: 'Measure real-time soil moisture and automate valve control.',
        methodology: 'ESP32 microcontroller, capacitive soil moisture sensors, and web telemetry dashboard.',
        keywords: 'irrigation, soil moisture, IoT, ESP32, agriculture',
        submit_immediately: true,
      },
    });
    assert.equal(created.status, 201);
    workflowProjectId = created.data.project.id;
    assert.equal(created.data.project.status, 'In Progress');
    // FR-07 & FR-20: Student payload must NEVER contain duplicate check info
    assert.equal(created.data.project.duplicate_summary, undefined);
    assert.equal(created.data.project.duplicate_matches, undefined);

    // Student & Lecturer blocked from HOD duplicate-check endpoints
    const studDup = await api('/api/hod/duplicate-checks', { token: studentToken });
    assert.equal(studDup.status, 403);
    const lectDup = await api('/api/hod/duplicate-checks', { token: lecturerToken });
    assert.equal(lectDup.status, 403);

    // HOD sees institution-wide match (cross-department AGR match)
    const hodDup = await api('/api/hod/duplicate-checks', { token: hodToken });
    assert.equal(hodDup.status, 200);
    const run = hodDup.data.runs.find((r) => r.project_id === workflowProjectId);
    assert.ok(run, 'Duplicate check run should exist for submitted project');
    assert.ok(run.max_similarity > 0.4, 'Cross-department match should register substantial similarity');
    duplicateRunId = run.id;

    const runDetails = await api(`/api/hod/duplicate-checks/${duplicateRunId}`, { token: hodToken });
    assert.equal(runDetails.status, 200);
    assert.ok(runDetails.data.matches.some((m) => m.matched_department_code === 'AGR'));
  });

  it('TC-07: HOD records final duplicate decision; AI never auto-rejects', async () => {
    const verdict = await api(`/api/hod/duplicate-checks/${duplicateRunId}/decision`, {
      method: 'POST',
      token: hodToken,
      body: { hod_decision: 'NOT_DUPLICATE', notes: 'Different web analytics scope verified by HOD.' },
    });
    assert.equal(verdict.status, 200);
    assert.equal(verdict.data.run.hod_decision, 'NOT_DUPLICATE');
  });

  it('TC-04 & TC-05: Lecturer cannot forward incomplete ticks; completing all 5 auto-forwards & locks student editing', async () => {
    // Assign lecturer
    const assign = await api(`/api/hod/projects/${workflowProjectId}/assign-lecturer`, {
      method: 'POST',
      token: hodToken,
      body: { lecturer_id: createdLecturerId },
    });
    assert.equal(assign.status, 200);

    // Lecturer completes 4 of 5 stages
    for (let s = 1; s <= 4; s += 1) {
      const tick = await api(`/api/lecturer/projects/${workflowProjectId}/ticks/${s}`, {
        method: 'POST',
        token: lecturerToken,
        body: { is_completed: true, note: `Stage ${s} verified` },
      });
      assert.equal(tick.status, 200);
      assert.equal(tick.data.auto_forwarded, false);
    }

    // Attempt premature manual forward (FR-10)
    const premature = await api(`/api/lecturer/projects/${workflowProjectId}/forward`, {
      method: 'POST',
      token: lecturerToken,
    });
    assert.equal(premature.status, 409);

    // Complete final 5th stage -> auto-forward & lock student editing (FR-10, FR-11)
    const finalTick = await api(`/api/lecturer/projects/${workflowProjectId}/ticks/5`, {
      method: 'POST',
      token: lecturerToken,
      body: { is_completed: true, note: 'All stages verified' },
    });
    assert.equal(finalTick.status, 200);
    assert.equal(finalTick.data.auto_forwarded, true);
    assert.equal(finalTick.data.project.status, 'Pending HOD Approval');
    assert.equal(finalTick.data.project.is_student_editable, false);

    // Student edit must now fail (FR-11)
    const lockedEdit = await api(`/api/projects/${workflowProjectId}`, {
      method: 'PUT',
      token: studentToken,
      body: { title: 'Trying to edit after forwarding' },
    });
    assert.equal(lockedEdit.status, 409);
  });

  it('TC-08 & TC-09: HOD rejects with reason (stays locked); only HOD can reopen, restoring edits & resetting ticks', async () => {
    // Reject without reason fails (FR-13)
    const noReason = await api(`/api/hod/projects/${workflowProjectId}/decision`, {
      method: 'POST',
      token: hodToken,
      body: { decision: 'REJECTED', reason: '' },
    });
    assert.equal(noReason.status, 400);

    // Reject with reason
    const rejected = await api(`/api/hod/projects/${workflowProjectId}/decision`, {
      method: 'POST',
      token: hodToken,
      body: { decision: 'REJECTED', reason: 'Clarify microcontroller power budget and crop sensor calibration.' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.project.status, 'Revision Required');
    assert.equal(rejected.data.project.is_student_editable, false);

    // Student and Lecturer cannot reopen (FR-14)
    assert.equal((await api(`/api/hod/projects/${workflowProjectId}/reopen`, { method: 'POST', token: studentToken })).status, 403);
    assert.equal((await api(`/api/hod/projects/${workflowProjectId}/reopen`, { method: 'POST', token: lecturerToken })).status, 403);

    // HOD reopens -> student editing restored & ticks reset (FR-15, FR-16)
    const reopened = await api(`/api/hod/projects/${workflowProjectId}/reopen`, {
      method: 'POST',
      token: hodToken,
      body: { note: 'Reopened for revision' },
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.project.status, 'In Progress');
    assert.equal(reopened.data.project.is_student_editable, true);
    assert.ok(reopened.data.project.stages.every((st) => st.is_completed === false), 'All ticks must reset on reopen');

    // Student can now edit and resubmit
    const edited = await api(`/api/projects/${workflowProjectId}`, {
      method: 'PUT',
      token: studentToken,
      body: { methodology: 'Updated methodology with solar regulator power budget and sensor calibration.' },
    });
    assert.equal(edited.status, 200);

    const resubmitted = await api(`/api/projects/${workflowProjectId}/submit`, {
      method: 'POST',
      token: studentToken,
    });
    assert.equal(resubmitted.status, 200);
    assert.equal(resubmitted.data.project.status, 'Under Lecturer Review');

    // Lecturer re-verifies all 5 stages and HOD gives final approval
    for (let s = 1; s <= 5; s += 1) {
      await api(`/api/lecturer/projects/${workflowProjectId}/ticks/${s}`, {
        method: 'POST',
        token: lecturerToken,
        body: { is_completed: true },
      });
    }
    const approved = await api(`/api/hod/projects/${workflowProjectId}/decision`, {
      method: 'POST',
      token: hodToken,
      body: { decision: 'APPROVED', reason: 'Revisions verified and approved.' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.project.status, 'Approved');
  });

  it('FR-03 & Sec 8: HOD cannot approve or inspect projects in another department', async () => {
    const eeeHodToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'hod.eee@rpmusanze.ac.rw', password: 'Hod123!' },
    })).data.token;

    const crossDept = await api(`/api/hod/projects/${workflowProjectId}`, { token: eeeHodToken });
    assert.equal(crossDept.status, 403);
    assert.ok(eeeDeptId !== ictDeptId);
  });
  it('Hardening: unknown API routes return JSON 404, security headers are set, x-powered-by is hidden', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /application\/json/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('Hardening: repeated failed logins are throttled (429) and do not lock out other accounts', async () => {
    const target = 'throttle.target@rpmusanze.ac.rw';
    for (let i = 0; i < 10; i += 1) {
      const r = await api('/api/auth/login', { method: 'POST', body: { identifier: target, password: 'wrong-password' } });
      assert.equal(r.status, 401);
    }
    const blocked = await api('/api/auth/login', { method: 'POST', body: { identifier: target, password: 'wrong-password' } });
    assert.equal(blocked.status, 429);

    // A different, legitimate account from the same IP can still sign in.
    const ok = await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'admin@rpmusanze.ac.rw', password: 'Admin123!' },
    });
    assert.equal(ok.status, 200);
  });
});
