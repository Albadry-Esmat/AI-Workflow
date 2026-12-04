'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-plane-trust-'));
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const keyId = 'fixture-ed25519';
const issuerId = 'control-plane-dispatcher';
const principals = [issuerId, 'fixture-checkpoint-authority', 'system:test', 'agent:test', 'caller:forged', 'agent:forged', 'agent:planner', 'agent:builder', 'human:fixture-approver'];
const trustPath = path.join(fixtureRoot, 'trust.json');
const privatePath = path.join(fixtureRoot, 'signing-key.pem');
fs.writeFileSync(trustPath, JSON.stringify({
  version: 1,
  keys: { [keyId]: { public_key: publicKey.export({ type: 'spki', format: 'pem' }), purposes: ['grant', 'event', 'checkpoint'], principals, event_types: ['*'] } },
}), { mode: 0o644 });
fs.writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
fs.chmodSync(privatePath, 0o600);
process.env.AIW_CONTROL_PLANE_TRUST_STORE = trustPath;
process.env.AIW_CONTROL_PLANE_SIGNING_KEY_FILE = privatePath;
process.env.AIW_CONTROL_PLANE_SIGNING_KEY_ID = keyId;
process.on('exit', () => fs.rmSync(fixtureRoot, { recursive: true, force: true }));

function signedGrant(grant, signer = issuerId) {
  const trust = require('../../scripts/control-plane/trust-store');
  grant.issuer_id = signer;
  grant.issuer_key_id = keyId;
  grant.issuer_signature = '';
  const { issuer_signature, ...body } = grant;
  grant.issuer_signature = trust.sign(body, 'grant', signer).signature;
  return grant;
}

function signedCheckpointProof(proof, signer = 'fixture-checkpoint-authority') {
  const trust = require('../../scripts/control-plane/trust-store');
  proof.issuer_id = signer;
  proof.issuer_key_id = keyId;
  proof.signature = '';
  const { signature, ...body } = proof;
  proof.signature = trust.sign(body, 'checkpoint', signer).signature;
  return proof;
}

module.exports = { keyId, issuerId, signedGrant, signedCheckpointProof, fixtureRoot, trustPath };
