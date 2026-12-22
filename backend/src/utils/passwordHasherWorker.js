'use strict';
// fix88: worker side of passwordHasher.js (bcryptjs, same hash format as before).
const { parentPort } = require('worker_threads');
const bcrypt = require('bcryptjs');

parentPort.on('message', ({ id, op, args }) => {
  try {
    let result;
    if (op === 'hash') result = bcrypt.hashSync(args[0], args[1]);
    else if (op === 'compare') result = bcrypt.compareSync(args[0], args[1]);
    else throw new Error('unknown_op');
    parentPort.postMessage({ id, ok: true, result });
  } catch (e) {
    parentPort.postMessage({ id, ok: false, error: (e && e.message) || 'hash_failed' });
  }
});
