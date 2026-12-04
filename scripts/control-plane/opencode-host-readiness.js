'use strict';

const READY_TOOL_ID = 'aiw_boundary_ready';

function hostError(code, message, cause) {
  const error = new Error(message);
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

function validateBaseUrl(value) {
  let url;
  try { url = new URL(value); }
  catch (cause) { throw hostError('OPENCODE_HOST_URL_INVALID', 'OpenCode host URL is invalid', cause); }
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw hostError('OPENCODE_HOST_URL_INVALID', 'managed OpenCode must use a plain HTTP loopback origin');
  }
  return url.origin;
}

class OpenCodeHostReadiness {
  constructor({ baseUrl, password, expectedVersion, fetchImpl = globalThis.fetch } = {}) {
    this.baseUrl = validateBaseUrl(baseUrl);
    if (typeof password !== 'string' || password.length < 24) {
      throw hostError('OPENCODE_HOST_CREDENTIAL_REQUIRED', 'managed OpenCode requires a per-process server password');
    }
    if (typeof expectedVersion !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(expectedVersion)) {
      throw hostError('OPENCODE_HOST_VERSION_REQUIRED', 'an explicitly reviewed OpenCode version is required');
    }
    if (typeof fetchImpl !== 'function') throw hostError('OPENCODE_FETCH_UNAVAILABLE', 'HTTP fetch is unavailable');
    this.password = password;
    this.expectedVersion = expectedVersion;
    this.fetchImpl = fetchImpl;
  }

  async #request(path) {
    let response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'GET',
        redirect: 'error',
        headers: {
          accept: 'application/json',
          authorization: `Basic ${Buffer.from(`opencode:${this.password}`).toString('base64')}`,
        },
        signal: AbortSignal.timeout(2500),
      });
    } catch (cause) {
      throw hostError('OPENCODE_HOST_UNAVAILABLE', 'managed OpenCode readiness check failed; dispatch remains blocked', cause);
    }
    if (!response.ok) throw hostError('OPENCODE_HOST_HTTP_ERROR', `managed OpenCode returned HTTP ${response.status}`);
    try { return await response.json(); }
    catch (cause) { throw hostError('OPENCODE_HOST_RESPONSE_INVALID', 'managed OpenCode returned invalid JSON', cause); }
  }

  async assertBoundaryReady() {
    const health = await this.#request('/global/health');
    if (health?.healthy !== true || health?.version !== this.expectedVersion) {
      throw hostError('OPENCODE_HOST_VERSION_MISMATCH', 'managed OpenCode health or pinned version did not match; dispatch remains blocked');
    }
    const listed = await this.#request('/experimental/tool/ids');
    const toolIds = Array.isArray(listed) ? listed : listed?.tool_ids;
    if (!Array.isArray(toolIds) || toolIds.some((id) => typeof id !== 'string')) {
      throw hostError('OPENCODE_HOST_RESPONSE_INVALID', 'managed OpenCode tool ID response has an unknown shape');
    }
    if (!toolIds.includes(READY_TOOL_ID)) {
      throw hostError('OPENCODE_BOUNDARY_NOT_READY', 'AI Workflow boundary plugin is not registered; no prompt may be submitted');
    }
    // This is only a plugin-registration signal. It creates no session, sends
    // no prompt, and is not a grant, permission decision, or authorization.
    return Object.freeze({ host_version: health.version, readiness_tool_id: READY_TOOL_ID });
  }
}

module.exports = { OpenCodeHostReadiness, READY_TOOL_ID };
