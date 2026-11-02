'use strict';

const crypto = require('node:crypto');
const { providerError } = require('./provider-errors');

const ISSUER = 'https://token.actions.githubusercontent.com';
const JWKS_URL = `${ISSUER}/.well-known/jwks`;
const MAX_JWKS_BYTES = 1024 * 1024;

function fail(code, message) { throw providerError(code, message); }

function decodeSegment(segment, label) {
  if (typeof segment !== 'string' || !/^[A-Za-z0-9_-]+$/.test(segment)) fail('GITHUB_OIDC_TOKEN_INVALID', `${label} is not valid base64url`);
  let decoded;
  try { decoded = Buffer.from(segment, 'base64url'); } catch { fail('GITHUB_OIDC_TOKEN_INVALID', `${label} could not be decoded`); }
  if (decoded.toString('base64url') !== segment) fail('GITHUB_OIDC_TOKEN_INVALID', `${label} is not canonical base64url`);
  return decoded;
}

function parseObject(buffer, label) {
  let value;
  try { value = JSON.parse(buffer.toString('utf8')); } catch { fail('GITHUB_OIDC_TOKEN_INVALID', `${label} is not valid JSON`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('GITHUB_OIDC_TOKEN_INVALID', `${label} must be a JSON object`);
  return value;
}

function validateConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('GITHUB_OIDC_CONFIG_INVALID', 'GitHub OIDC configuration is required');
  if (config.enabled !== true) fail('GITHUB_OIDC_DISABLED', 'GitHub OIDC production verification is disabled');
  const required = ['audience', 'subject', 'repository', 'repositoryId', 'workflowRef', 'workflowSha', 'environment', 'issuerId'];
  for (const field of required) {
    if (typeof config[field] !== 'string' || !config[field].trim()) fail('GITHUB_OIDC_CONFIG_INVALID', `GitHub OIDC configuration requires ${field}`);
  }
  if (config.issuer !== ISSUER) fail('GITHUB_OIDC_CONFIG_INVALID', 'GitHub OIDC issuer must be the fixed GitHub Actions issuer');
  if (!/^[0-9]+$/.test(config.repositoryId)) fail('GITHUB_OIDC_CONFIG_INVALID', 'repositoryId must be a numeric immutable GitHub repository ID');
  if (!/^[0-9a-f]{40}$/.test(config.workflowSha)) fail('GITHUB_OIDC_CONFIG_INVALID', 'workflowSha must pin the 40-character workflow commit SHA');
  // GitHub can issue either legacy owner/name subjects or immutable owner/repo
  // ID subjects. Do not synthesize a subject: require the exact externally
  // verified value and bind it alongside repository + repository_id claims.
  if (config.subject.includes('*') || config.subject.includes('?')) {
    fail('GITHUB_OIDC_CONFIG_INVALID', 'subject must be exact and cannot contain wildcards');
  }
  const maxAgeSeconds = config.maxAgeSeconds ?? 300;
  const clockSkewSeconds = config.clockSkewSeconds ?? 30;
  if (!Number.isInteger(maxAgeSeconds) || maxAgeSeconds < 30 || maxAgeSeconds > 600
      || !Number.isInteger(clockSkewSeconds) || clockSkewSeconds < 0 || clockSkewSeconds > 60) {
    fail('GITHUB_OIDC_CONFIG_INVALID', 'OIDC token age and clock skew must use bounded integer seconds');
  }
  return Object.freeze({ ...config, maxAgeSeconds, clockSkewSeconds });
}

function parseJwt(token) {
  if (typeof token !== 'string' || token.length > 32768) fail('GITHUB_OIDC_TOKEN_INVALID', 'OIDC token must be a bounded compact JWT');
  const parts = token.split('.');
  if (parts.length !== 3) fail('GITHUB_OIDC_TOKEN_INVALID', 'OIDC token must have three compact JWT segments');
  const [headerPart, claimsPart, signaturePart] = parts;
  const header = parseObject(decodeSegment(headerPart, 'JWT header'), 'JWT header');
  const claims = parseObject(decodeSegment(claimsPart, 'JWT claims'), 'JWT claims');
  const signature = decodeSegment(signaturePart, 'JWT signature');
  if (header.alg !== 'RS256' || header.typ !== 'JWT' || typeof header.kid !== 'string' || !header.kid || header.crit !== undefined) {
    fail('GITHUB_OIDC_TOKEN_INVALID', 'OIDC JWT must use an identified RS256 signing key without critical extensions');
  }
  return { header, claims, signature, signingInput: Buffer.from(`${headerPart}.${claimsPart}`, 'ascii') };
}

function validateJwks(document) {
  if (!document || typeof document !== 'object' || !Array.isArray(document.keys) || document.keys.length < 1 || document.keys.length > 32) {
    fail('GITHUB_OIDC_JWKS_INVALID', 'GitHub JWKS must contain between one and 32 keys');
  }
  const byId = new Map();
  for (const jwk of document.keys) {
    if (!jwk || jwk.kty !== 'RSA' || jwk.use !== 'sig' || jwk.alg !== 'RS256'
        || typeof jwk.kid !== 'string' || !jwk.kid || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') continue;
    if (byId.has(jwk.kid)) fail('GITHUB_OIDC_JWKS_INVALID', 'GitHub JWKS contains a duplicate key identifier');
    try {
      const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength || 0) < 2048) continue;
      byId.set(jwk.kid, key);
    } catch { /* Ignore unusable public keys; the selected key must still resolve. */ }
  }
  return byId;
}

function verifyClaims(claims, config, nowSeconds) {
  if (claims.iss !== config.issuer) fail('GITHUB_OIDC_ISSUER_MISMATCH', 'OIDC issuer is not the pinned GitHub Actions issuer');
  if (claims.aud !== config.audience) fail('GITHUB_OIDC_AUDIENCE_MISMATCH', 'OIDC audience does not exactly match the configured AWS audience');
  if (claims.sub !== config.subject) fail('GITHUB_OIDC_SUBJECT_MISMATCH', 'OIDC subject does not exactly match the approved repository and environment');
  const exactClaims = {
    repository: config.repository,
    repository_id: config.repositoryId,
    workflow_ref: config.workflowRef,
    workflow_sha: config.workflowSha,
    environment: config.environment,
  };
  for (const [field, value] of Object.entries(exactClaims)) {
    if (claims[field] !== value) fail('GITHUB_OIDC_WORKFLOW_MISMATCH', `OIDC ${field} does not match the approved launcher identity`);
  }
  if (typeof claims.sha !== 'string' || !/^[0-9a-f]{40}$/.test(claims.sha)
      || typeof claims.run_id !== 'string' || !/^[0-9]+$/.test(claims.run_id)
      || typeof claims.run_attempt !== 'string' || !/^[0-9]+$/.test(claims.run_attempt)) {
    fail('GITHUB_OIDC_CLAIMS_INVALID', 'OIDC token lacks a valid source SHA or GitHub run identity');
  }
  if (!Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) || claims.exp <= claims.iat
      || claims.iat > nowSeconds + config.clockSkewSeconds
      || claims.exp < nowSeconds - config.clockSkewSeconds
      || nowSeconds - claims.iat > config.maxAgeSeconds + config.clockSkewSeconds
      || (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > nowSeconds + config.clockSkewSeconds))) {
    fail('GITHUB_OIDC_TOKEN_EXPIRED', 'OIDC token is expired, not yet valid, or outside the allowed age');
  }
  return Object.freeze({
    provider_id: 'github-actions-oidc',
    issuer: claims.iss,
    audience: claims.aud,
    subject: claims.sub,
    repository: claims.repository,
    repository_id: claims.repository_id,
    workflow_ref: claims.workflow_ref,
    workflow_sha: claims.workflow_sha,
    environment: claims.environment,
    source_sha: claims.sha,
    execution_id: `${claims.repository_id}:${claims.run_id}:${claims.run_attempt}`,
    run_id: claims.run_id,
    run_attempt: claims.run_attempt,
    issuer_id: config.issuerId,
    authenticated_at: new Date(nowSeconds * 1000).toISOString(),
  });
}

function createGitHubOidcVerifier({ config: rawConfig, fetch: fetchImpl, clock = () => Date.now() } = {}) {
  const config = validateConfig(rawConfig);
  if (typeof fetchImpl !== 'function') fail('GITHUB_OIDC_PROVIDER_UNAVAILABLE', 'an explicit JWKS fetch dependency is required; implicit network access is disabled');
  if (typeof clock !== 'function') fail('GITHUB_OIDC_CONFIG_INVALID', 'clock dependency must be a function');
  return Object.freeze({
    provider_id: 'github-actions-oidc',
    async verifyToken(token) {
      const parsed = parseJwt(token);
      let response;
      try {
        response = await fetchImpl(JWKS_URL, { method: 'GET', redirect: 'error', headers: { accept: 'application/json' } });
      } catch {
        fail('GITHUB_OIDC_PROVIDER_UNAVAILABLE', 'could not retrieve the pinned GitHub OIDC signing keys');
      }
      if (!response || response.ok !== true || (typeof response.text !== 'function' && typeof response.json !== 'function')) fail('GITHUB_OIDC_PROVIDER_UNAVAILABLE', 'GitHub JWKS endpoint did not return a successful response');
      let jwks;
      try {
        const contentLength = Number(response.headers?.get?.('content-length'));
        if (Number.isFinite(contentLength) && contentLength > MAX_JWKS_BYTES) fail('GITHUB_OIDC_JWKS_INVALID', 'GitHub JWKS response exceeds the size limit');
        const text = typeof response.text === 'function' ? await response.text() : JSON.stringify(await response.json());
        if (Buffer.byteLength(text) > MAX_JWKS_BYTES) fail('GITHUB_OIDC_JWKS_INVALID', 'GitHub JWKS response exceeds the size limit');
        jwks = JSON.parse(text);
      } catch (error) {
        if (error?.code) throw error;
        fail('GITHUB_OIDC_JWKS_INVALID', 'GitHub JWKS response is not valid JSON');
      }
      const keys = validateJwks(jwks);
      const publicKey = keys.get(parsed.header.kid);
      if (!publicKey) fail('GITHUB_OIDC_SIGNING_KEY_UNKNOWN', 'OIDC token key identifier is absent from GitHub JWKS');
      let valid = false;
      try { valid = crypto.verify('RSA-SHA256', parsed.signingInput, publicKey, parsed.signature); } catch { valid = false; }
      if (!valid) fail('GITHUB_OIDC_SIGNATURE_INVALID', 'OIDC token signature is invalid');
      const now = Number(clock());
      if (!Number.isFinite(now)) fail('GITHUB_OIDC_CONFIG_INVALID', 'clock dependency returned an invalid time');
      return verifyClaims(parsed.claims, config, Math.floor(now / 1000));
    },
  });
}

module.exports = { createGitHubOidcVerifier, ISSUER, JWKS_URL };
