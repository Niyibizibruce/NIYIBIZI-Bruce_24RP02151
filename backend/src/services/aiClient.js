import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { recordAudit } from './audit.js';
import { notifyDepartmentHod } from './notifications.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'using', 'based',
  'system', 'project', 'will', 'are', 'can', 'their', 'which', 'have', 'has',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function buildCompositeText(project) {
  return [
    project.title,
    project.abstract,
    project.problem_statement,
    project.objectives,
    project.methodology,
    project.keywords,
  ]
    .filter((v) => v && String(v).trim().length > 0)
    .join('\n');
}

/**
 * Local lexical TF-IDF cosine fallback if the Python Sentence Transformers service
 * is offline during development or cold-starting. Explicitly tagged in audit metadata.
 */
function runLocalFallbackSimilarity(target, candidates) {
  const docs = [target, ...candidates].map((c) => tokenize(buildCompositeText(c)));
  const df = new Map();
  for (const tokens of docs) {
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }
  const n = docs.length;
  const toVec = (tokens) => {
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((n + 1) / ((df.get(term) || 0) + 1)) + 1;
      const w = (count / Math.max(tokens.length, 1)) * idf;
      vec.set(term, w);
      normSq += w * w;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  };

  const targetVec = toVec(docs[0]);
  const matches = candidates.map((cand, idx) => {
    const candVec = toVec(docs[idx + 1]);
    let dot = 0;
    for (const [term, w] of targetVec.vec.entries()) {
      if (candVec.vec.has(term)) dot += w * candVec.vec.get(term);
    }
    const score = Number(Math.min(1, Math.max(0, dot / (targetVec.norm * candVec.norm))).toFixed(4));
    return { matched_project_id: cand.id, similarity_score: score };
  });

  matches.sort((a, b) => b.similarity_score - a.similarity_score);
  return {
    model_name: 'node-tfidf-fallback',
    model_version: '1.0',
    matches: matches.slice(0, 5),
  };
}

async function getThresholds() {
  const db = getDb();
  const rows = await db.query(
    "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('high_similarity_threshold', 'moderate_similarity_threshold')"
  );
  const map = Object.fromEntries(rows.map((r) => [r.setting_key, Number(r.setting_value)]));
  return {
    high: Number.isFinite(map.high_similarity_threshold) ? map.high_similarity_threshold : 0.75,
    moderate: Number.isFinite(map.moderate_similarity_threshold) ? map.moderate_similarity_threshold : 0.55,
  };
}

/**
 * Runs an institution-wide duplicate check (FR-06, FR-17..FR-23) when a student submits a proposal.
 * Results are stored exclusively for HOD review and NEVER returned to Student or Lecturer endpoints.
 */
export async function runDuplicateCheckForProject(projectId, actorUser) {
  const db = getDb();
  const target = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
  if (!target) return null;

  // Institution-wide scope: compare against all other non-Draft projects across all departments
  const candidates = await db.query(
    "SELECT id, title, abstract, problem_statement, objectives, methodology, keywords FROM projects WHERE id != ? AND status != 'Draft'",
    [projectId]
  );

  let aiResult = null;
  if (candidates.length === 0) {
    aiResult = { model_name: 'no-prior-projects', model_version: '1.0', matches: [] };
  } else {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);
      const resp = await fetch(`${config.aiServiceUrl}/api/v1/similarity/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          target: {
            id: target.id,
            title: target.title,
            abstract: target.abstract,
            problem_statement: target.problem_statement,
            objectives: target.objectives,
            methodology: target.methodology,
            keywords: target.keywords || '',
          },
          candidates,
          top_k: 5,
        }),
      });
      clearTimeout(timer);
      if (!resp.ok) throw new Error(`AI service HTTP ${resp.status}`);
      aiResult = await resp.json();
    } catch {
      aiResult = runLocalFallbackSimilarity(target, candidates);
    }
  }

  const thresholds = await getThresholds();
  const matches = (aiResult.matches || []).filter((m) => m.similarity_score >= 0.25);
  const maxSim = matches.length > 0 ? Math.max(...matches.map((m) => m.similarity_score)) : 0;

  let riskLevel = 'LOW';
  if (maxSim >= thresholds.high) riskLevel = 'HIGH';
  else if (maxSim >= thresholds.moderate) riskLevel = 'MODERATE';

  const runInsert = await db.execute(
    `INSERT INTO duplicate_check_runs
     (project_id, submission_version, status, model_name, model_version, max_similarity, risk_level, hod_decision)
     VALUES (?, ?, 'COMPLETED', ?, ?, ?, ?, 'PENDING')`,
    [
      target.id,
      target.submission_version,
      aiResult.model_name || 'unknown',
      aiResult.model_version || '1.0',
      maxSim,
      riskLevel,
    ]
  );
  const runId = runInsert.insertId;

  for (let i = 0; i < matches.length; i += 1) {
    await db.execute(
      `INSERT INTO duplicate_matches (check_run_id, matched_project_id, similarity_score, rank_order)
       VALUES (?, ?, ?, ?)`,
      [runId, matches[i].matched_project_id, matches[i].similarity_score, i + 1]
    );
  }

  await recordAudit({
    actorUserId: actorUser?.id || null,
    actorRole: actorUser?.role || 'SYSTEM',
    action: 'AI_DUPLICATE_CHECK_RUN',
    entityType: 'duplicate_check_runs',
    entityId: runId,
    summary: `Institution-wide similarity check completed for project #${target.id} (max ${(maxSim * 100).toFixed(1)}%, risk ${riskLevel})`,
    metadata: {
      project_id: target.id,
      submission_version: target.submission_version,
      model_name: aiResult.model_name,
      model_version: aiResult.model_version,
      max_similarity: maxSim,
      risk_level: riskLevel,
      candidate_ids: matches.map((m) => ({ id: m.matched_project_id, score: m.similarity_score })),
    },
  });

  // Notify ONLY the department HOD (never Student or Lecturer per FR-07 & FR-20)
  if (riskLevel === 'HIGH' || riskLevel === 'MODERATE') {
    await notifyDepartmentHod({
      departmentId: target.department_id,
      title: `Duplicate Screening Alert (${riskLevel})`,
      message: `Proposal "${target.title}" matched existing institutional records up to ${(maxSim * 100).toFixed(1)}% similarity. Review required in HOD Duplicate Detection panel.`,
      type: 'DUPLICATE_ALERT',
      relatedProjectId: target.id,
    });
  }

  return { runId, maxSimilarity: maxSim, riskLevel, matchCount: matches.length };
}
