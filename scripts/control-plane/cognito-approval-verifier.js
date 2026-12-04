'use strict';

// Cognito User Pool ID-token verifier. Network access, token custody, and the
// signature authority for the exact approval envelope are injected by the
// caller. No local fallback or production activation is provided here.
const crypto = require('node:crypto');

const PROVIDER_ID = 'amazon-cognito-user-pool';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function decodeSegment(segment, label) {
  if (typeof segment !== 'string' || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    fail('COGNITO_TOKEN_INVALID', `Cognito token ${label} is malformed`);
  }
  try {
    return Buffer.from(segment, 'base64url');
  } catch {
    fail('COGNITO_TOKEN_INVALID', `Cognito token ${label} is malformed`);
  }
}

function decodeJson(segment, label) {
  try {
    return JSON.parse(decodeSegment(segment, label).toString('utf8'));
  } catch (error) {
    if (error?.code) throw error;
    fail('COGNITO_TOKEN_INVALID', `Cognito token ${label} is not valid JSON`);
  }
}

function listClaim(value, claimName) {
  if (typeof value === 'string' && value.length > 0) return [value];
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'string' || !item)) {
    fail('COGNITO_CLAIM_INVALID', `Cognito token claim '${claimName}' must be a non-empty string array`);
  }
  return [...new Set(value)];
}

function sameSet(left, right) {
  return left.length === right.length && left.every((value) => right.includes(value));
}

function assertTimeClaims(payload, { nowSeconds, clockSkewSeconds, maxTokenAgeSeconds, maxAuthAgeSeconds }) {
  if (!Number.isSafeInteger(payload.exp) || !Number.isSafeInteger(payload.iat)
      || !Number.isSafeInteger(payload.auth_time)) {
    fail('COGNITO_TIME_INVALID', 'Cognito token must contain integer exp, iat, and auth_time claims');
  }
  if (payload.exp <= nowSeconds - clockSkewSeconds) fail('COGNITO_TOKEN_EXPIRED', 'Cognito token has expired');
  if (payload.iat > nowSeconds + clockSkewSeconds || payload.auth_time > nowSeconds + clockSkewSeconds) {
    fail('COGNITO_TIME_INVALID', 'Cognito token issuance time is in the future');
  }
  if (payload.iat < nowSeconds - maxTokenAgeSeconds - clockSkewSeconds) {
    fail('COGNITO_TOKEN_TOO_OLD', 'Cognito token exceeds the configured maximum age');
  }
  if (payload.auth_time < nowSeconds - maxAuthAgeSeconds - clockSkewSeconds) {
    fail('COGNITO_AUTH_TOO_OLD', 'Cognito authentication exceeds the configured maximum age');
  }
  if (payload.nbf !== undefined && (!Number.isSafeInteger(payload.nbf) || payload.nbf > nowSeconds + clockSkewSeconds)) {
    fail('COGNITO_TIME_INVALID', 'Cognito token is not yet valid');
  }
}

function validateConfig(config = {}) {
  const required = ['issuer', 'clientId'];
  for (const key of required) {
    if (typeof config[key] !== 'string' || !config[key]) fail('COGNITO_CONFIG_INVALID', `Cognito verifier requires '${key}'`);
  }
  let issuer;
  try { issuer = new URL(config.issuer); } catch { fail('COGNITO_CONFIG_INVALID', 'Cognito issuer must be an absolute URL'); }
  if (issuer.protocol !== 'https:' || issuer.search || issuer.hash || issuer.username || issuer.password) {
    fail('COGNITO_CONFIG_INVALID', 'Cognito issuer must be a clean HTTPS URL');
  }
  if (typeof config.getJwks !== 'function') fail('TRUST_PROVIDER_UNAVAILABLE', 'Cognito JWKS provider is unavailable');
  if (typeof config.resolveToken !== 'function') fail('TRUST_PROVIDER_UNAVAILABLE', 'Cognito token resolver is unavailable');
  if (typeof config.verifyApprovalSignature !== 'function') fail('TRUST_PROVIDER_UNAVAILABLE', 'approval-envelope signature verifier is unavailable');
  const allowedGroups = [...new Set(config.allowedGroups || [])];
  const requiredAuthenticationContext = [...new Set(config.requiredAuthenticationContext || [])];
  if (!allowedGroups.length || allowedGroups.some((value) => typeof value !== 'string' || !value)) {
    fail('COGNITO_CONFIG_INVALID', 'Cognito verifier requires at least one allowed approver group');
  }
  if (!requiredAuthenticationContext.length || requiredAuthenticationContext.some((value) => typeof value !== 'string' || !value)) {
    fail('COGNITO_CONFIG_INVALID', 'Cognito verifier requires an explicit authentication-context policy');
  }
  return {
    providerId: config.providerId || PROVIDER_ID,
    issuer: config.issuer,
    clientId: config.clientId,
    getJwks: config.getJwks,
    resolveToken: config.resolveToken,
    verifyApprovalSignature: config.verifyApprovalSignature,
    allowedGroups,
    requiredAuthenticationContext,
    groupClaim: config.groupClaim || 'cognito:groups',
    authenticationContextClaim: config.authenticationContextClaim || 'amr',
    now: config.now || (() => Date.now()),
    clockSkewSeconds: config.clockSkewSeconds ?? 60,
    maxTokenAgeSeconds: config.maxTokenAgeSeconds ?? 900,
    maxAuthAgeSeconds: config.maxAuthAgeSeconds ?? 300,
  };
}

function createCognitoApprovalVerifier(config = {}) {
  const options = validateConfig(config);
  return Object.freeze({
    provider_id: options.providerId,
    async verify({ kind, evidence, expected = {} } = {}) {
      if (kind !== 'approval' || !evidence || typeof evidence !== 'object') {
        fail('COGNITO_EVIDENCE_INVALID', 'Cognito verifier accepts approval evidence only');
      }

      let token;
      try { token = await options.resolveToken({ assertion_id: evidence.assertion_id, evidence: structuredClone(evidence) }); }
      catch (error) { if (error?.code) throw error; fail('COGNITO_TOKEN_UNAVAILABLE', 'Cognito identity assertion could not be resolved'); }
      if (typeof token !== 'string' || token.length > 16384) fail('COGNITO_TOKEN_INVALID', 'Cognito identity token is absent or exceeds the size limit');

      const parts = token.split('.');
      if (parts.length !== 3) fail('COGNITO_TOKEN_INVALID', 'Cognito identity token must contain three JWT segments');
      const [encodedHeader, encodedPayload, encodedSignature] = parts;
      const header = decodeJson(encodedHeader, 'header');
      const payload = decodeJson(encodedPayload, 'payload');
      if (header.alg !== 'RS256' || header.typ !== 'JWT' || typeof header.kid !== 'string' || !header.kid
          || header.crit !== undefined || header.jku !== undefined || header.x5u !== undefined) {
        fail('COGNITO_ALGORITHM_INVALID', 'Cognito token must use a keyed RS256 JWT');
      }

      let jwks;
      try { jwks = await options.getJwks({ issuer: options.issuer }); }
      catch (error) { if (error?.code) throw error; fail('COGNITO_JWKS_UNAVAILABLE', 'Cognito signing keys are unavailable'); }
      if (!jwks || !Array.isArray(jwks.keys)) fail('COGNITO_JWKS_INVALID', 'Cognito JWKS response is malformed');
      const matches = jwks.keys.filter((key) => key?.kid === header.kid);
      if (matches.length !== 1) fail('COGNITO_KEY_UNKNOWN', 'Cognito token signing key is unknown or ambiguous');
      const jwk = matches[0];
      if (jwk.kty !== 'RSA' || jwk.use !== 'sig' || (jwk.alg !== undefined && jwk.alg !== 'RS256')) {
        fail('COGNITO_KEY_INVALID', 'Cognito JWKS key is not an RS256 signing key');
      }

      let publicKey;
      try { publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' }); }
      catch { fail('COGNITO_KEY_INVALID', 'Cognito JWKS signing key is malformed'); }
      if (publicKey.asymmetricKeyType !== 'rsa' || (publicKey.asymmetricKeyDetails?.modulusLength || 0) < 2048) {
        fail('COGNITO_KEY_INVALID', 'Cognito RSA signing key is weaker than 2048 bits');
      }
      const signature = decodeSegment(encodedSignature, 'signature');
      const signedBytes = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'ascii');
      if (!crypto.verify('RSA-SHA256', signedBytes, publicKey, signature)) {
        fail('COGNITO_SIGNATURE_INVALID', 'Cognito token signature does not verify');
      }

      if (evidence.provider_id !== options.providerId) {
        fail('COGNITO_PROVIDER_MISMATCH', 'approval evidence provider does not match the configured Cognito verifier');
      }
      if (payload.iss !== options.issuer || evidence.issuer !== options.issuer) {
        fail('COGNITO_ISSUER_INVALID', 'Cognito token issuer does not match the configured User Pool');
      }
      if (payload.token_use !== 'id' || payload.aud !== options.clientId) {
        fail('COGNITO_AUDIENCE_INVALID', 'Cognito token must be an ID token for the configured app client');
      }
      if (typeof payload.sub !== 'string' || !payload.sub || payload.sub !== evidence.subject) {
        fail('COGNITO_SUBJECT_MISMATCH', 'Cognito subject does not match the approval principal');
      }
      if (typeof payload.jti !== 'string' || payload.jti !== evidence.assertion_id) {
        fail('COGNITO_ASSERTION_ID_MISMATCH', 'Cognito token ID does not match the approval assertion ID');
      }

      const nowSeconds = Math.floor(options.now() / 1000);
      assertTimeClaims(payload, { nowSeconds, clockSkewSeconds: options.clockSkewSeconds,
        maxTokenAgeSeconds: options.maxTokenAgeSeconds, maxAuthAgeSeconds: options.maxAuthAgeSeconds });
      const groups = listClaim(payload[options.groupClaim], options.groupClaim);
      if (!groups.some((group) => options.allowedGroups.includes(group))) {
        fail('COGNITO_GROUP_DENIED', 'Cognito principal is not in an eligible approver group');
      }
      const authenticationContext = listClaim(payload[options.authenticationContextClaim], options.authenticationContextClaim);
      if (!options.requiredAuthenticationContext.every((context) => authenticationContext.includes(context))) {
        fail('COGNITO_AUTH_CONTEXT_DENIED', 'Cognito authentication context does not satisfy approval policy');
      }
      if (!sameSet(groups, evidence.groups) || !sameSet(authenticationContext, evidence.authentication_context)) {
        fail('COGNITO_EVIDENCE_MISMATCH', 'approval evidence groups or authentication context differ from the verified token');
      }
      const evidenceIssued = Date.parse(evidence.issued_at);
      const evidenceExpires = Date.parse(evidence.expires_at);
      if (!Number.isFinite(evidenceIssued) || !Number.isFinite(evidenceExpires)
          || evidenceIssued < payload.iat * 1000 - options.clockSkewSeconds * 1000
          || evidenceExpires > payload.exp * 1000
          || evidenceExpires <= options.now()) {
        fail('COGNITO_EVIDENCE_TIME_INVALID', 'approval evidence lifetime is not contained in the verified Cognito token lifetime');
      }

      let approvalSignature;
      try {
        approvalSignature = await options.verifyApprovalSignature({
          evidence: structuredClone(evidence), expected: structuredClone(expected), claims: structuredClone(payload),
        });
      } catch (error) {
        if (error?.code) throw error;
        fail('APPROVAL_SIGNATURE_UNVERIFIED', 'approval envelope signature could not be verified');
      }
      if (!approvalSignature || approvalSignature.verified !== true
          || typeof approvalSignature.provider_id !== 'string' || !approvalSignature.provider_id
          || typeof approvalSignature.verification_id !== 'string' || !approvalSignature.verification_id) {
        fail('APPROVAL_SIGNATURE_UNVERIFIED', 'approval envelope signature is not verified');
      }

      return {
        verified: true,
        provider_id: options.providerId,
        verification_id: `${payload.jti}:${approvalSignature.verification_id}`,
        verified_at: new Date(options.now()).toISOString(),
        subject: payload.sub,
        issuer: payload.iss,
        groups,
        authentication_context: authenticationContext,
        approval_signature_provider_id: approvalSignature.provider_id || null,
      };
    },
  });
}

module.exports = { createCognitoApprovalVerifier };
