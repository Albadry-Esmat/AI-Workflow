'use strict';

const crypto = require('node:crypto');

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function clone(value) { return structuredClone(value); }
function iso(value) {
  const date = value === undefined ? new Date() : new Date(value);
  if (!Number.isFinite(date.getTime())) fail('SKILL_EVENT_TIME_INVALID', 'lifecycle event time is invalid');
  return date.toISOString();
}
function digest(value) { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }
function skillSubjectHash(skillId, contentSha256) {
  return crypto.createHash('sha256').update(JSON.stringify({ skill_id: skillId, content_sha256: contentSha256 }), 'utf8').digest('hex');
}

function transitionSkill(state, event = {}) {
  if (!event || typeof event.type !== 'string') fail('SKILL_EVENT_INVALID', 'lifecycle event type is required');
  const at = iso(event.at);
  if (!state) {
    if (event.type !== 'DISCOVER' || typeof event.skill_id !== 'string' || !event.skill_id || !digest(event.content_sha256)
        || typeof event.source !== 'string' || !event.source || typeof event.submitter_id !== 'string' || !event.submitter_id) {
      fail('SKILL_DISCOVERY_INVALID', 'discovery requires skill id, content digest, source and submitter');
    }
    return { contract_type: 'skill-lifecycle', contract_version: '1.0.0', skill_id: event.skill_id, content_sha256: event.content_sha256, status: 'discovered', source: event.source, submitter_id: event.submitter_id, history: [{ type: 'DISCOVER', at }] };
  }
  const next = clone(state);
  const record = (type, reason = null) => next.history.push({ type, at, ...(reason ? { reason } : {}) });
  switch (event.type) {
    case 'QUARANTINE':
      if (next.status !== 'discovered' || typeof event.reason !== 'string' || !event.reason.trim()) fail('SKILL_TRANSITION_INVALID', 'only discovered skills may be quarantined with a reason');
      next.status = 'quarantined'; record(event.type, event.reason); break;
    case 'SCAN':
      if (next.status !== 'quarantined' || !digest(event.scan_evidence_sha256) || !['pass', 'fail'].includes(event.verdict)) fail('SKILL_SCAN_INVALID', 'quarantined skill requires a scan verdict and evidence digest');
      next.scan_evidence_sha256 = event.scan_evidence_sha256;
      next.status = event.verdict === 'pass' ? 'inspected' : 'quarantined';
      record(event.type, event.verdict); break;
    case 'APPROVE': {
      if (next.status !== 'inspected' || typeof event.decision_id !== 'string' || typeof event.execution_id !== 'string') {
        fail('SKILL_APPROVAL_DENIED', 'activation requires a gate-decision id and canonical execution binding; caller authentication flags are not authority');
      }
      const gateId = `skill-activation:${next.skill_id}`;
      const action = `activate-skill:${next.skill_id}`;
      const subjectHash = skillSubjectHash(next.skill_id, next.content_sha256);
      const decisions = require('../gate-decisions');
      const candidate = decisions.resolve(event.decision_id, { gate_id: gateId, execution_id: event.execution_id, subject_hash: subjectHash });
      if (!candidate.valid || candidate.record.decision !== 'approve'
          || !decisions.authorizeForGate(candidate.record, 'security').allowed
          || candidate.record.principal?.id === next.submitter_id) {
        fail('SKILL_APPROVAL_DENIED', 'activation approval must be an unexpired authenticated human decision, independently authored, and bound to the exact skill digest');
      }
      try {
        require('../require-gate-decision').requireGateDecision({
          decisionId: event.decision_id, gateId, gateClass: 'security', action,
          subjectHash, subjectKind: 'artifact', subjectHashAlgorithm: 'sha256', executionId: event.execution_id,
        });
      } catch (error) {
        const denied = new Error(`skill activation gate decision could not be consumed: ${error.message}`);
        denied.code = 'SKILL_APPROVAL_DENIED';
        throw denied;
      }
      next.approval = { decision_id: candidate.record.decision_id, reviewer_id: candidate.record.principal.id, subject_sha256: subjectHash };
      next.status = 'approved'; record(event.type); break;
    }
    case 'ACTIVATE':
      if (next.status !== 'approved' || event.content_sha256 !== next.content_sha256 || !next.approval) fail('SKILL_ACTIVATION_DENIED', 'activation requires prior independent approval of the exact immutable digest');
      next.status = 'active'; record(event.type); break;
    case 'REVOKE':
      if (next.status !== 'active' || typeof event.reason !== 'string' || !event.reason.trim()) fail('SKILL_TRANSITION_INVALID', 'only an active skill may be revoked with a reason');
      next.status = 'revoked'; record(event.type, event.reason); break;
    default: fail('SKILL_TRANSITION_INVALID', `unsupported lifecycle event ${event.type}`);
  }
  return next;
}

module.exports = { transitionSkill, skillSubjectHash };
