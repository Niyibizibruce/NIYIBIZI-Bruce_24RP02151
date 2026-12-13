import bcrypt from 'bcryptjs';
import { config } from '../config.js';

export async function ensureSqliteSchemaAndSeed(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('STUDENT', 'LECTURER', 'HOD', 'ADMIN')),
      registration_number TEXT UNIQUE,
      department_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS completion_stages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stage_order INTEGER NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      is_required INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      lecturer_id INTEGER,
      department_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      academic_year TEXT NOT NULL DEFAULT '2026-2027',
      abstract TEXT NOT NULL,
      problem_statement TEXT NOT NULL,
      objectives TEXT NOT NULL,
      methodology TEXT NOT NULL,
      keywords TEXT,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (
        status IN ('Draft', 'In Progress', 'Under Lecturer Review', 'Pending HOD Approval', 'Revision Required', 'Approved')
      ),
      is_student_editable INTEGER NOT NULL DEFAULT 1,
      submission_version INTEGER NOT NULL DEFAULT 1,
      latest_hod_reason TEXT,
      submitted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS project_stage_ticks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      stage_id INTEGER NOT NULL,
      lecturer_id INTEGER,
      is_completed INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      ticked_at TEXT,
      UNIQUE (project_id, stage_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (stage_id) REFERENCES completion_stages(id) ON DELETE CASCADE,
      FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS project_decisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      hod_id INTEGER NOT NULL,
      decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED', 'REOPENED')),
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (hod_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS duplicate_check_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      submission_version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED')),
      model_name TEXT NOT NULL DEFAULT 'pending',
      model_version TEXT NOT NULL DEFAULT '1.0',
      max_similarity REAL NOT NULL DEFAULT 0.0,
      risk_level TEXT NOT NULL DEFAULT 'LOW' CHECK (risk_level IN ('HIGH', 'MODERATE', 'LOW')),
      hod_decision TEXT NOT NULL DEFAULT 'PENDING' CHECK (hod_decision IN ('PENDING', 'DUPLICATE', 'NOT_DUPLICATE', 'FURTHER_REVIEW')),
      hod_decision_notes TEXT,
      reviewed_by_hod_id INTEGER,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by_hod_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS duplicate_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      check_run_id INTEGER NOT NULL,
      matched_project_id INTEGER NOT NULL,
      similarity_score REAL NOT NULL,
      rank_order INTEGER NOT NULL,
      FOREIGN KEY (check_run_id) REFERENCES duplicate_check_runs(id) ON DELETE CASCADE,
      FOREIGN KEY (matched_project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'INFO',
      related_project_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (related_project_id) REFERENCES projects(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      summary TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const deptCount = db.prepare('SELECT COUNT(*) AS cnt FROM departments').get().cnt;
  if (deptCount === 0) {
    const insertDept = db.prepare('INSERT INTO departments (code, name, description) VALUES (?, ?, ?)');
    insertDept.run('ICT', 'Information and Communication Technology', 'Information Technology; E-commerce.');
    insertDept.run('EEE', 'Electrical and Electronics Engineering', 'Electrical Technology; Electrical Automation Technology.');
    insertDept.run('CIV', 'Civil Engineering', 'Construction Technology; Highway Technology; Water and Sanitation Technology.');
    insertDept.run('AGR', 'Agricultural Engineering', 'Crop Production; Irrigation and Drainage Technology; Food Processing.');
    insertDept.run('HOS', 'Hospitality Management', 'Culinary Arts; Food and Beverage Operations; Room Division Management.');
  }

  const stageCount = db.prepare('SELECT COUNT(*) AS cnt FROM completion_stages').get().cnt;
  if (stageCount === 0) {
    const insertStage = db.prepare(
      'INSERT INTO completion_stages (stage_order, code, title, description, is_required) VALUES (?, ?, ?, ?, ?)'
    );
    insertStage.run(1, 'STAGE_1_TOPIC_SCOPE', 'Topic & Problem Scope Confirmed', 'Problem statement, objectives, and scope are clear and feasible for an FYP.', 1);
    insertStage.run(2, 'STAGE_2_LITERATURE_METHOD', 'Methodology & Technical Design Reviewed', 'Proposed architecture, tools, and methodology are sound and justified.', 1);
    insertStage.run(3, 'STAGE_3_PROPOSAL_DOC', 'Proposal Document & Structure Verified', 'All required proposal sections are complete and clearly written.', 1);
    insertStage.run(4, 'STAGE_4_ETHICS_FEASIBILITY', 'Resource, Data & Ethical Feasibility Checked', 'Resource needs, data access, and ethical considerations are addressed.', 1);
    insertStage.run(5, 'STAGE_5_FINAL_SUBMISSION', 'Final Supervisory Endorsement', 'Student addressed lecturer feedback; ready for HOD final review.', 1);
  }

  const settingCount = db.prepare('SELECT COUNT(*) AS cnt FROM system_settings').get().cnt;
  if (settingCount === 0) {
    const insertSetting = db.prepare('INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?)');
    insertSetting.run('reg_number_regex', '^2[0-9]RP[0-9]{4,12}$');
    insertSetting.run('high_similarity_threshold', '0.75');
    insertSetting.run('moderate_similarity_threshold', '0.55');
    insertSetting.run('academic_year', '2026-2027');
  } else {
    db.prepare(
      "UPDATE system_settings SET setting_value = '^2[0-9]RP[0-9]{4,12}$', updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'reg_number_regex' AND setting_value = '^2[0-9]RP[0-9]{4}$'"
    ).run();
  }

  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;

  if (userCount === 0 && !config.seedDemoData) {
    // Real deployment: no demo accounts. Optionally create the first administrator from env vars.
    const { email, password, name } = config.bootstrapAdmin;
    if (email && password) {
      db.prepare(
        'INSERT INTO users (full_name, email, password_hash, role, registration_number, department_id) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(name, email.trim().toLowerCase(), bcrypt.hashSync(password, 10), 'ADMIN', null, null);
    }
  }

  if (userCount === 0 && config.seedDemoData) {
    const ict = db.prepare("SELECT id FROM departments WHERE code = 'ICT'").get().id;
    const eee = db.prepare("SELECT id FROM departments WHERE code = 'EEE'").get().id;
    const agr = db.prepare("SELECT id FROM departments WHERE code = 'AGR'").get().id;

    const insertUser = db.prepare(
      'INSERT INTO users (full_name, email, password_hash, role, registration_number, department_id) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const adminHash = bcrypt.hashSync('Admin123!', 10);
    const hodHash = bcrypt.hashSync('Hod123!', 10);
    const lectHash = bcrypt.hashSync('Lecturer123!', 10);
    const studHash = bcrypt.hashSync('Student123!', 10);

    insertUser.run('System Administrator', 'admin@rpmusanze.ac.rw', adminHash, 'ADMIN', null, null);
    insertUser.run('Dr. Alice Uwimana (ICT HOD)', 'hod.ict@rpmusanze.ac.rw', hodHash, 'HOD', null, ict);
    insertUser.run('Eng. Patrick Habimana (EEE HOD)', 'hod.eee@rpmusanze.ac.rw', hodHash, 'HOD', null, eee);
    const lectIct = insertUser.run('Jean Bosco Niyonzima', 'lecturer.ict@rpmusanze.ac.rw', lectHash, 'LECTURER', null, ict).lastInsertRowid;
    const lectAgr = insertUser.run('Marie Claire Mukamana', 'lecturer.agr@rpmusanze.ac.rw', lectHash, 'LECTURER', null, agr).lastInsertRowid;

    // Generic 2xRPxxxx registration numbers strictly per Section 14
    const stud1 = insertUser.run('Sample Student One', 'student1@rpmusanze.ac.rw', studHash, 'STUDENT', '24RP0101', ict).lastInsertRowid;
    const stud2 = insertUser.run('Sample Student Two', 'student2@rpmusanze.ac.rw', studHash, 'STUDENT', '23RP0412', agr).lastInsertRowid;
    const stud3 = insertUser.run('Sample Student Three', 'student3@rpmusanze.ac.rw', studHash, 'STUDENT', '24RP0205', eee).lastInsertRowid;

    // Seed illustrative historical projects for institution-wide duplicate detection testing
    const insertProj = db.prepare(`
      INSERT INTO projects (
        student_id, lecturer_id, department_id, title, category, academic_year,
        abstract, problem_statement, objectives, methodology, keywords,
        status, is_student_editable, submission_version, submitted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);

    const p1 = insertProj.run(
      stud2,
      lectAgr,
      agr,
      'IoT-Based Automated Soil Moisture Irrigation System for Smallholder Farms',
      'Agricultural & Food Technology',
      '2025-2026',
      'An automated drip irrigation system using soil moisture sensors, ESP32 microcontrollers, and solar-powered water pumps to optimize crop water usage in Musanze.',
      'Manual irrigation wastes water and causes inconsistent crop yields during dry seasons.',
      'Measure real-time soil moisture; automate valve control; provide mobile dashboard alerts.',
      'Prototyping with ESP32, capacitive moisture sensors, relay module, and MQTT telemetry dashboard.',
      'irrigation, soil moisture, IoT, ESP32, agriculture, automation',
      'Approved',
      0,
      1
    ).lastInsertRowid;

    const p2 = insertProj.run(
      stud3,
      lectIct,
      eee,
      'Smart Campus Energy Monitoring and Automated Classroom Load Controller',
      'IoT, Embedded & Automation',
      '2025-2026',
      'A microcontroller-driven energy monitoring and occupancy-based lighting/power controller for technical college classrooms.',
      'Unoccupied classrooms often leave lighting and lab equipment powered on, increasing electricity costs.',
      'Monitor real-time current consumption; cut power automatically when rooms are empty; log usage analytics.',
      'Current transformer sensors, PIR occupancy sensors, Node.js telemetry API, and web dashboard.',
      'energy monitoring, smart campus, IoT, occupancy sensor, automation',
      'Approved',
      0,
      1
    ).lastInsertRowid;

    // Seed an active In Progress project for Sample Student One so demo users see immediate workflow state
    const p3 = insertProj.run(
      stud1,
      lectIct,
      ict,
      'Web-Based Student Industrial Attachment Tracking Portal',
      'Software & Web Systems',
      '2026-2027',
      'A centralized web application enabling supervisors and students to submit weekly industrial attachment logbooks and digital evaluations.',
      'Paper logbooks are easily lost and delay industrial supervisor assessments.',
      'Digitize weekly logbooks; support supervisor verification; generate departmental compliance summaries.',
      'React frontend, Node.js Express REST API, and MySQL relational storage with role-based access control.',
      'industrial attachment, logbook, portal, web system, supervision',
      'Under Lecturer Review',
      1,
      1
    ).lastInsertRowid;

    // Initialize stage ticks for seeded projects
    const stages = db.prepare('SELECT id FROM completion_stages ORDER BY stage_order').all();
    const insertTick = db.prepare(
      'INSERT INTO project_stage_ticks (project_id, stage_id, lecturer_id, is_completed, note, ticked_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const s of stages) {
      insertTick.run(p1, s.id, lectAgr, 1, 'Verified historical archive', new Date().toISOString());
      insertTick.run(p2, s.id, lectIct, 1, 'Verified historical archive', new Date().toISOString());
      insertTick.run(p3, s.id, s.id <= 2 ? lectIct : null, s.id <= 2 ? 1 : 0, s.id <= 2 ? 'Reviewed and confirmed' : null, s.id <= 2 ? new Date().toISOString() : null);
    }
  }
}
