'use strict';

// Pending signed event bytes are recovery data, never an authority or a second
// event reducer. Only the configured protected head can select a repair chain.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const reducer = require('./run-reducer');
const protectedState = require('./protected-state');
const { copyJson } = require('./task-data');
const { canonical } = require('./compiler');
const { withLock } = require('../file-lock');
const MAX_RECORD = 8 * 1024 * 1024;
const MAX_JOURNAL = 16 * 1024 * 1024;
const ENTRY = /^(\d{12})-([a-f0-9]{64})\.json$/;
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function privateInfo(info, directory = false, stagedAliases = []) {
  const links = info.nlink === 1 || info.nlink === 2 && stagedAliases.length === 1 && stagedAliases.every((alias) => {
    try { const other = fs.lstatSync(alias); return other.isFile() && other.dev === info.dev && other.ino === info.ino; }
    catch { return false; }
  });
  return (directory ? info.isDirectory() : info.isFile() && links)
    && info.uid === process.getuid() && (info.mode & 0o777) === (directory ? 0o700 : 0o600);
}
function readPrivate(file, limit, missing = false, stagedAliases = []) {
  let fd;
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); }
  catch (error) { if (missing && error.code === 'ENOENT') return Buffer.alloc(0); throw error; }
  try {
    const info = fs.fstatSync(fd);
    if (!privateInfo(info, false, stagedAliases) || info.size > limit) fail('JOURNAL_RECOVERY_FILE_INVALID', 'journal recovery requires bounded private regular files');
    const bytes = Buffer.alloc(limit + 1); let size = 0;
    while (size < bytes.length) {
      const count = fs.readSync(fd, bytes, size, bytes.length - size, null);
      if (!count) break;
      size += count;
    }
    if (size > limit) fail('JOURNAL_RECOVERY_LIMIT', 'journal recovery file exceeds its limit');
    return bytes.subarray(0, size);
  } finally { fs.closeSync(fd); }
}
function syncDirectory(directory) {
  const fd = fs.openSync(directory, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function writePrivate(file, bytes) {
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

/** @req TASK-1033 CMP-REQ-005
 *  @req TASK-1034 CMP-REQ-006 Preserve/recover exact events without repeating effects. */
function createProtectedJournalOutbox({ journalPath, runId, provider, verifier } = {}) {
  if (!path.isAbsolute(journalPath || '') || !/^RUN-[a-f0-9]{12}$/.test(runId || '')) fail('JOURNAL_OUTBOX_CONFIG_INVALID', 'outbox requires an absolute journal and exact run identity');
  const parent = fs.realpathSync(path.dirname(journalPath));
  const parentIdentity = fs.statSync(parent);
  if (!privateInfo(parentIdentity, true)) fail('JOURNAL_OUTBOX_DIRECTORY_INVALID', 'outbox parent must be a private owned directory');
  const journal = path.join(parent, path.basename(journalPath));
  const directory = `${journal}.pending`;
  try { fs.mkdirSync(directory, { mode: 0o700 }); syncDirectory(parent); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const identity = fs.lstatSync(directory);
  if (!privateInfo(identity, true)) fail('JOURNAL_OUTBOX_DIRECTORY_INVALID', 'pending-event directory must be private, owned and not a symlink');
  syncDirectory(parent); // Also repair a prior interrupted directory publication.
  const context = { provider, verifier, run_id: runId };
  function guard() {
    const parentInfo = fs.lstatSync(parent);
    if (!privateInfo(parentInfo, true) || parentInfo.dev !== parentIdentity.dev || parentInfo.ino !== parentIdentity.ino) fail('JOURNAL_OUTBOX_DIRECTORY_CHANGED', 'journal parent identity changed');
    const info = fs.lstatSync(directory);
    if (!privateInfo(info, true) || info.dev !== identity.dev || info.ino !== identity.ino) fail('JOURNAL_OUTBOX_DIRECTORY_CHANGED', 'pending-event directory identity changed');
  }
  function nameFor(event) {
    if (event.run_id !== runId || !Number.isSafeInteger(event.sequence) || event.sequence < 0 || event.sequence > 999999999999
        || !/^[a-f0-9]{64}$/.test(event.event_hash || '')) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'pending event does not bind this run, sequence and digest');
    return `${String(event.sequence).padStart(12, '0')}-${event.event_hash}.json`;
  }
  function pendingBytes(name) {
    const file = path.join(directory, name); const info = fs.lstatSync(file);
    // Publication may die after link() and before unlink(stage). Permit only
    // that one same-inode staging alias inside this private directory. A link
    // elsewhere, a symlink or more aliases never relaxes the journal policy.
    const aliases = fs.readdirSync(directory).filter((entry) => /^\.stage-[a-f0-9]{32}$/.test(entry)).map((entry) => path.join(directory, entry)).filter((entry) => {
      try { const other = fs.lstatSync(entry); return other.isFile() && other.dev === info.dev && other.ino === info.ino; }
      catch { return false; }
    });
    return { bytes: readPrivate(file, MAX_RECORD, false, aliases), aliases, identity: info };
  }
  function entries() {
    guard(); const names = fs.readdirSync(directory);
    if (names.length > 128) fail('JOURNAL_OUTBOX_LIMIT', 'too many pending event files require explicit recovery');
    const result = []; let total = 0;
    for (const name of names) {
      if (/^\.stage-[a-f0-9]{32}$/.test(name)) continue; // Never published before provider contact.
      if (!ENTRY.test(name)) fail('JOURNAL_OUTBOX_FILE_UNKNOWN', 'unexpected pending-event file');
      const { bytes } = pendingBytes(name);
      total += bytes.length;
      if (total > MAX_JOURNAL) fail('JOURNAL_OUTBOX_LIMIT', 'pending event bytes exceed their recovery limit');
      let event;
      try { event = copyJson(JSON.parse(bytes.toString('utf8'))); }
      catch { fail('JOURNAL_OUTBOX_EVENT_INVALID', 'pending event is not bounded safe JSON'); }
      if (nameFor(event) !== name || !bytes.equals(Buffer.from(`${JSON.stringify(event)}\n`))) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'pending filename and exact event bytes differ');
      result.push({ name, event, bytes });
    }
    return result;
  }
  function stage(event) {
    guard(); event = copyJson(event);
    const name = nameFor(event); const bytes = Buffer.from(`${JSON.stringify(event)}\n`);
    const pending = entries();
    if (bytes.length > MAX_RECORD || pending.length >= 128 && !pending.some((entry) => entry.name === name)
        || pending.reduce((sum, entry) => sum + entry.bytes.length, 0) + (pending.some((entry) => entry.name === name) ? 0 : bytes.length) > MAX_JOURNAL) fail('JOURNAL_OUTBOX_LIMIT', 'pending event storage exceeds its limit');
    const temporary = path.join(directory, `.stage-${crypto.randomBytes(16).toString('hex')}`);
    try {
      writePrivate(temporary, bytes);
      try { fs.linkSync(temporary, path.join(directory, name)); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    if (!pendingBytes(name).bytes.equals(bytes)) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'pending event differs from its exact signed candidate');
    syncDirectory(directory);
  }
  function durableJournal() {
    const fd = fs.openSync(journal, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      if (!privateInfo(fs.fstatSync(fd))) fail('JOURNAL_RECOVERY_FILE_INVALID', 'journal durability requires a private regular file');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    syncDirectory(parent);
  }
  function forget(event) {
    guard(); const name = nameFor(event); const file = path.join(directory, name);
    if (fs.existsSync(file)) {
      const record = pendingBytes(name);
      if (!record.bytes.equals(Buffer.from(`${JSON.stringify(event)}\n`))) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'pending event changed before acknowledgement');
      for (const alias of record.aliases) {
        try {
          const info = fs.lstatSync(alias);
          if (info.dev !== record.identity.dev || info.ino !== record.identity.ino) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'staged alias changed before acknowledgement');
          fs.unlinkSync(alias);
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      fs.unlinkSync(file); syncDirectory(directory);
    }
  }
  function acknowledge(events, representedBy = events) {
    if (!events.length) return;
    withLock(journal, () => {
      const current = reducer.replayEvents(journal);
      for (const event of representedBy) {
        if (!current.events.some((record) => record.event_hash === event.event_hash && canonical(record) === canonical(event))) fail('JOURNAL_OUTBOX_ACKNOWLEDGEMENT_INVALID', 'pending event is not represented by the current journal');
      }
      durableJournal();
      for (const event of events) forget(event);
    });
  }
  async function append(event) {
    event = copyJson(event);
    const current = reducer.replayEvents(journal);
    const existing = current.events.find((record) => record.event_id === event.event_id && record.event_hash === event.event_hash);
    if (existing) {
      if (canonical(existing) !== canonical(copyJson(event))) fail('JOURNAL_OUTBOX_EVENT_INVALID', 'exact retry changed the accepted event');
    } else reducer.validateSignedEvents([...current.events, event], runId);
    stage(event);
    let state;
    try { state = await reducer.appendEventProtected(journal, event, context); }
    catch { state = await reducer.appendEventProtected(journal, event, context); }
    acknowledge([event]);
    return state;
  }
  async function recover() {
    const pending = entries();
    const original = readPrivate(journal, MAX_JOURNAL, true);
    const head = await protectedState.readOptionalVerifiedHead({ provider, verifier, run_id: runId });
    let local = null;
    try { local = reducer.replayEvents(journal); } catch { /* Only a fully verified replacement can repair bytes. */ }
    const last = local?.events.at(-1);
    const alreadyCurrent = head ? last && last.sequence === head.evidence.sequence && last.event_hash === head.evidence.event_hash : !original.length;
    let proposed;
    if (alreadyCurrent) {
      if (original.length && original.at(-1) !== 10) proposed = Buffer.concat([original, Buffer.from('\n')]);
    } else {
      if (!head) fail('JOURNAL_HEAD_MISMATCH', 'local data cannot replace an absent protected head');
      const boundary = original.lastIndexOf(10) + 1;
      const prefix = original.subarray(0, boundary); const tail = original.subarray(boundary);
      let prefixEvents;
      try { prefixEvents = prefix.toString('utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)); }
      catch { fail('JOURNAL_RECOVERY_PREFIX_INVALID', 'complete journal prefix is malformed'); }
      reducer.validateSignedEvents(prefixEvents, runId);
      const suffix = []; let sequence = head.evidence.sequence; let hash = head.evidence.event_hash;
      while (sequence >= prefixEvents.length) {
        const record = pending.find((entry) => entry.event.sequence === sequence && entry.event.event_hash === hash);
        if (!record) fail('JOURNAL_RECOVERY_CANDIDATE_MISSING', 'verified head requires an unavailable exact signed event');
        suffix.unshift(record); hash = record.event.previous_hash; sequence--;
      }
      if (!suffix.length || hash !== (prefixEvents.at(-1)?.event_hash || null)) fail('JOURNAL_RECOVERY_CHAIN_INVALID', 'pending events do not extend the complete journal prefix');
      if (tail.length && (tail.length > suffix[0].bytes.length || !suffix[0].bytes.subarray(0, tail.length).equals(tail))) fail('JOURNAL_RECOVERY_TAIL_CONFLICT', 'partial journal bytes differ from the exact protected event');
      proposed = Buffer.concat([prefix, ...suffix.map((entry) => entry.bytes)]);
      if (proposed.length > MAX_JOURNAL) fail('JOURNAL_RECOVERY_LIMIT', 'repaired journal exceeds its limit');
    }
    if (proposed) {
      const temporary = path.join(directory, `.stage-${crypto.randomBytes(16).toString('hex')}`);
      try {
        writePrivate(temporary, proposed);
        await reducer.replayEventsProtected(temporary, context);
        guard();
        withLock(journal, () => {
          const current = readPrivate(journal, MAX_JOURNAL, true);
          if (current.equals(proposed)) return; // Another exact repair won; never overwrite it.
          if (!current.equals(original)) fail('JOURNAL_RECOVERY_CONCURRENT_CHANGE', 'journal changed during independent repair verification');
          fs.renameSync(temporary, journal); syncDirectory(parent);
        });
      } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    }
    const state = await reducer.replayEventsProtected(journal, context);
    const represented = pending.filter((entry) => state.events.some((event) => event.event_hash === entry.event.event_hash && canonical(event) === canonical(entry.event)));
    acknowledge(represented.map((entry) => entry.event));
    return { state, repaired: Boolean(proposed), pending_count: pending.length - represented.length };
  }
  async function retireObservation(witness) {
    witness = copyJson(witness);
    if (!['INVOCATION_OBSERVED', 'RUNTIME_RECEIPT_RECORDED', 'INVOCATION_RECONCILED'].includes(witness.event_type)) fail('JOURNAL_OUTBOX_RETIREMENT_INVALID', 'only a fully embedded observed/receipt/audit witness can be retired');
    const state = await reducer.replayEventsProtected(journal, context);
    function represents(event) {
      return [event.payload.witness, event.payload.receipt_witness, ...(event.payload.superseded_audits || [])]
        .some((embedded) => embedded && (canonical(embedded) === canonical(witness)
          || embedded.event_type === 'INVOCATION_RECONCILED' && represents(embedded)));
    }
    const replacement = state.events.find((event) => event.event_type === 'INVOCATION_RECONCILED' && represents(event));
    if (!replacement) fail('JOURNAL_OUTBOX_RETIREMENT_INVALID', 'original witness is not embedded in an accepted independent reconciliation');
    acknowledge([witness], [replacement]);
  }
  return Object.freeze({ append, recover, inspectPending: () => entries().map((entry) => copyJson(entry.event)), retireObservation });
}

module.exports = { createProtectedJournalOutbox };
