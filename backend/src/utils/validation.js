export const DEFAULT_REG_NUMBER_REGEX = '^2[0-9]RP[0-9]{4,12}$';

export function validateRegistrationNumber(regNo, pattern = DEFAULT_REG_NUMBER_REGEX) {
  if (!regNo || typeof regNo !== 'string') return false;
  const trimmed = regNo.trim().toUpperCase();
  return new RegExp(pattern).test(trimmed);
}

export function normalizeRegistrationNumber(regNo) {
  return String(regNo || '').trim().toUpperCase();
}

export function validateEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Sanitize user objects before returning to clients (never expose password_hash;
 * redact registration_number when the caller is not authorized per Section 14.1).
 */
export function sanitizeUser(user, { includeRegNumber = true } = {}) {
  if (!user) return null;
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    registration_number: includeRegNumber ? user.registration_number : undefined,
    department_id: user.department_id,
    department_code: user.department_code ?? undefined,
    department_name: user.department_name ?? undefined,
    is_active: Boolean(user.is_active),
    created_at: user.created_at,
  };
}

/**
 * Format project DTO strictly by role.
 * Never includes duplicate-check fields for STUDENT or LECTURER (FR-07, FR-20).
 */
export function formatProjectForRole(project, role, viewerUserId) {
  const isOwnerStudent = role === 'STUDENT' && project.student_id === viewerUserId;
  const isAssignedLecturer = role === 'LECTURER' && project.lecturer_id === viewerUserId;
  const canViewRegNo = role === 'ADMIN' || role === 'HOD' || isOwnerStudent || isAssignedLecturer;

  return {
    id: project.id,
    student_id: project.student_id,
    student_name: project.student_name,
    student_registration_number: canViewRegNo ? project.student_registration_number : undefined,
    lecturer_id: project.lecturer_id,
    lecturer_name: project.lecturer_name || null,
    department_id: project.department_id,
    department_code: project.department_code,
    department_name: project.department_name,
    title: project.title,
    category: project.category,
    academic_year: project.academic_year,
    abstract: project.abstract,
    problem_statement: project.problem_statement,
    objectives: project.objectives,
    methodology: project.methodology,
    keywords: project.keywords || '',
    status: project.status,
    is_student_editable: Boolean(project.is_student_editable),
    submission_version: project.submission_version,
    latest_hod_reason: project.latest_hod_reason || null,
    submitted_at: project.submitted_at,
    created_at: project.created_at,
    updated_at: project.updated_at,
    stages: project.stages || [],
  };
}
