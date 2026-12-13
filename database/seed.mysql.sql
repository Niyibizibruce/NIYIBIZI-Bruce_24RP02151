-- Seed Data: RP Musanze College Departments, Completion Stages & Settings
-- Note: All test student registration numbers strictly follow the generic 2xRPxxxx pattern.

USE fyp_management;

INSERT IGNORE INTO departments (code, name, description) VALUES
  ('ICT', 'Information and Communication Technology', 'Information Technology; E-commerce.'),
  ('EEE', 'Electrical and Electronics Engineering', 'Electrical Technology; Electrical Automation Technology.'),
  ('CIV', 'Civil Engineering', 'Construction Technology; Highway Technology; Water and Sanitation Technology.'),
  ('AGR', 'Agricultural Engineering', 'Crop Production; Irrigation and Drainage Technology; Food Processing.'),
  ('HOS', 'Hospitality Management', 'Culinary Arts; Food and Beverage Operations; Room Division Management.');

INSERT IGNORE INTO completion_stages (stage_order, code, title, description, is_required) VALUES
  (1, 'STAGE_1_TOPIC_SCOPE', 'Topic & Problem Scope Confirmed', 'Problem statement, objectives, and scope are clear and feasible for an FYP.', 1),
  (2, 'STAGE_2_LITERATURE_METHOD', 'Methodology & Technical Design Reviewed', 'Proposed architecture, tools, and methodology are sound and justified.', 1),
  (3, 'STAGE_3_PROPOSAL_DOC', 'Proposal Document & Structure Verified', 'All required proposal sections are complete and clearly written.', 1),
  (4, 'STAGE_4_ETHICS_FEASIBILITY', 'Resource, Data & Ethical Feasibility Checked', 'Resource needs, data access, and ethical considerations are addressed.', 1),
  (5, 'STAGE_5_FINAL_SUBMISSION', 'Final Supervisory Endorsement', 'Student addressed lecturer feedback; ready for HOD final review.', 1);

INSERT IGNORE INTO system_settings (setting_key, setting_value) VALUES
  ('reg_number_regex', '^2[0-9]RP[0-9]{4,12}$'),
  ('high_similarity_threshold', '0.75'),
  ('moderate_similarity_threshold', '0.55'),
  ('academic_year', '2026-2027');
