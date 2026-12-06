'use strict';
const db = require('../db/connection');
const { createGuard } = require('../shared-proof');
module.exports = {
  protectPaymentProof: createGuard(
    require('better-sqlite3'),
    db,
    'main',
    process.env.ORBIT_SHARED_PROOF_DB
  )
};
