'use strict';
// Own disposable fixture state only; the parent test owns and kills this PID.
const fs = require('node:fs');
const { withLock } = require('../../../scripts/file-lock');
const [target, ready] = process.argv.slice(2);
withLock(target, () => {
  fs.writeFileSync(ready, 'ready');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10000);
});
