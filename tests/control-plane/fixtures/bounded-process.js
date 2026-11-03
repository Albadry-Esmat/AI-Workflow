'use strict';

// Test-only process ownership. This is not the production host/lease manager.
const { spawn } = require('node:child_process');

function runBoundedProcess(executable, args, { cwd, env, timeoutMs = 10000, maxOutputBytes = 65536 } = {}) {
  return new Promise((resolve, reject) => {
    const grouped = process.platform !== 'win32';
    const child = spawn(executable, args, { cwd, env, detached: grouped, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let size = 0; let reason = null; let finished = false; let drainTimer;
    const terminate = () => {
      try { if (grouped && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); }
      catch (error) { if (error.code !== 'ESRCH') child.kill('SIGKILL'); }
    };
    const finish = (code, signal, error = null) => {
      if (finished) return;
      finished = true; clearTimeout(timer); clearTimeout(drainTimer);
      child.stdout.destroy(); child.stderr.destroy();
      if (error) reject(error);
      else if (reason) reject(Object.assign(new Error(`${reason}: ${stderr.slice(-2400)} ${stdout.slice(-1000)}`), { code: reason }));
      else resolve({ code, signal, stdout, stderr });
    };
    const timer = setTimeout(() => { reason = 'PROCESS_TIMEOUT'; terminate(); }, timeoutMs);
    for (const [stream, target] of [[child.stdout, 'stdout'], [child.stderr, 'stderr']]) stream.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxOutputBytes) { reason = 'PROCESS_OUTPUT_LIMIT'; terminate(); }
      if (target === 'stdout') stdout = (stdout + chunk).slice(-maxOutputBytes);
      else stderr = (stderr + chunk).slice(-maxOutputBytes);
    });
    child.once('error', (error) => { terminate(); finish(null, null, error); });
    child.once('exit', (code, signal) => {
      // The direct child is authoritatively terminal. Reap its test-owned group
      // and bound stream draining if a descendant retained inherited handles.
      terminate();
      drainTimer = setTimeout(() => finish(code, signal), 200);
    });
    child.once('close', (code, signal) => finish(code, signal));
  });
}

module.exports = { runBoundedProcess };
