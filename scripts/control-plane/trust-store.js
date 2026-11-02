'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const { canonical } = require('./compiler');

function reject(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function trustStore() {
  const file = process.env.AIW_CONTROL_PLANE_TRUST_STORE;
  if (!file) reject('TRUST_STORE_UNAVAILABLE', 'control-plane trust registry is not configured');
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) reject('TRUST_STORE_INVALID', 'control-plane trust registry must be a regular file');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed.version !== 1 || !parsed.keys || typeof parsed.keys !== 'object') throw new Error('unsupported trust registry shape');
    return parsed;
  } catch (error) {
    reject('TRUST_STORE_INVALID', `control-plane trust registry unavailable: ${error.message}`);
  }
}

function signingKey(purpose, principal, operation = null) {
  const keyId = process.env.AIW_CONTROL_PLANE_SIGNING_KEY_ID;
  const file = process.env.AIW_CONTROL_PLANE_SIGNING_KEY_FILE;
  if (!keyId || !file) reject('SIGNING_KEY_UNAVAILABLE', 'control-plane signing key is not configured');
  let privateKey;
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0) reject('SIGNING_KEY_PERMISSIONS', 'control-plane private key must be a regular file readable only by its owner');
    privateKey = crypto.createPrivateKey(fs.readFileSync(fd));
  } catch (error) {
    if (error.code) throw error;
    reject('SIGNING_KEY_UNAVAILABLE', `control-plane private key unavailable: ${error.message}`);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
  const record = trustStore().keys[keyId];
  if (!record || !record.purposes?.includes(purpose) || !record.principals?.includes(principal)
      || (operation && purpose === 'event' && !record.event_types?.includes('*') && !record.event_types?.includes(operation))) {
    reject('SIGNING_KEY_UNTRUSTED', `key ${keyId} is not trusted for ${purpose} as ${principal}`);
  }
  const publicFromPrivate = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
  const configuredPublic = crypto.createPublicKey(record.public_key).export({ type: 'spki', format: 'pem' });
  if (publicFromPrivate !== configuredPublic) reject('SIGNING_KEY_MISMATCH', 'private signing key does not match configured trust registry');
  return { keyId, privateKey };
}

function sign(value, purpose, principal, operation = null) {
  const { keyId, privateKey } = signingKey(purpose, principal, operation);
  return { key_id: keyId, signature: crypto.sign(null, Buffer.from(canonical(value)), privateKey).toString('base64') };
}

function verify(value, keyId, signature, purpose, principal, operation = null) {
  const record = trustStore().keys[keyId];
  if (!record || !record.purposes?.includes(purpose) || !record.principals?.includes(principal)
      || (operation && purpose === 'event' && !record.event_types?.includes('*') && !record.event_types?.includes(operation))) {
    reject('SIGNATURE_UNTRUSTED', `key ${keyId} is not trusted for ${purpose} as ${principal}`);
  }
  let valid = false;
  try { valid = crypto.verify(null, Buffer.from(canonical(value)), crypto.createPublicKey(record.public_key), Buffer.from(signature, 'base64')); }
  catch { valid = false; }
  if (!valid) reject('SIGNATURE_INVALID', `${purpose} signature is invalid`);
  return true;
}

module.exports = { sign, verify, trustStore };
