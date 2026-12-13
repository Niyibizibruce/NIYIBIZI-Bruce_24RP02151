-- Final Year Project Management System — MySQL 8+ Schema
-- Context: RP Musanze College

CREATE DATABASE IF NOT EXISTS fyp_management CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fyp_management;

CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('STUDENT', 'LECTURER', 'HOD', 'ADMIN') NOT NULL,
  registration_number VARCHAR(32) NULL UNIQUE,
  department_id INT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS completion_stages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  stage_order INT NOT NULL UNIQUE,
  code VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  is_required TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  lecturer_id INT NULL,
  department_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(120) NOT NULL,
  academic_year VARCHAR(16) NOT NULL DEFAULT '2026-2027',
  abstract TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  objectives TEXT NOT NULL,
  methodology TEXT NOT NULL,
  keywords VARCHAR(500) NULL,
  status ENUM(
    'Draft',
    'In Progress',
    'Under Lecturer Review',
    'Pending HOD Approval',
    'Revision Required',
    'Approved'
  ) NOT NULL DEFAULT 'Draft',
  is_student_editable TINYINT(1) NOT NULL DEFAULT 1,
  submission_version INT NOT NULL DEFAULT 1,
  latest_hod_reason TEXT NULL,
  submitted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_projects_lecturer FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_projects_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS project_stage_ticks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  stage_id INT NOT NULL,
  lecturer_id INT NULL,
  is_completed TINYINT(1) NOT NULL DEFAULT 0,
  note TEXT NULL,
  ticked_at DATETIME NULL,
  UNIQUE KEY uq_project_stage (project_id, stage_id),
  CONSTRAINT fk_ticks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_ticks_stage FOREIGN KEY (stage_id) REFERENCES completion_stages(id) ON DELETE CASCADE,
  CONSTRAINT fk_ticks_lecturer FOREIGN KEY (lecturer_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS project_decisions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  hod_id INT NOT NULL,
  decision ENUM('APPROVED', 'REJECTED', 'REOPENED') NOT NULL,
  reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_decisions_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_decisions_hod FOREIGN KEY (hod_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS duplicate_check_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  project_id INT NOT NULL,
  submission_version INT NOT NULL DEFAULT 1,
  status ENUM('PENDING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  model_name VARCHAR(120) NOT NULL DEFAULT 'pending',
  model_version VARCHAR(64) NOT NULL DEFAULT '1.0',
  max_similarity DECIMAL(5, 4) NOT NULL DEFAULT 0.0000,
  risk_level ENUM('HIGH', 'MODERATE', 'LOW') NOT NULL DEFAULT 'LOW',
  hod_decision ENUM('PENDING', 'DUPLICATE', 'NOT_DUPLICATE', 'FURTHER_REVIEW') NOT NULL DEFAULT 'PENDING',
  hod_decision_notes TEXT NULL,
  reviewed_by_hod_id INT NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dcr_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_dcr_hod FOREIGN KEY (reviewed_by_hod_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS duplicate_matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  check_run_id INT NOT NULL,
  matched_project_id INT NOT NULL,
  similarity_score DECIMAL(5, 4) NOT NULL,
  rank_order INT NOT NULL,
  CONSTRAINT fk_dm_run FOREIGN KEY (check_run_id) REFERENCES duplicate_check_runs(id) ON DELETE CASCADE,
  CONSTRAINT fk_dm_project FOREIGN KEY (matched_project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(64) NOT NULL DEFAULT 'INFO',
  related_project_id INT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_project FOREIGN KEY (related_project_id) REFERENCES projects(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_user_id INT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id INT NULL,
  summary VARCHAR(255) NOT NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
