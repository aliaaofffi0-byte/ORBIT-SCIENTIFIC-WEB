'use strict';

const db = require('../db/connection');

function disableLegacyRecurringRows() {
  const table = db.prepare(`
    SELECT 1 FROM sqlite_master
    WHERE type = 'table' AND name = 'recurring_memberships'
  `).get();

  if (!table) return 0;

  return db.prepare(`
    UPDATE recurring_memberships
    SET auto_renew = 0,
        next_charge_at = NULL,
        updated_at = datetime('now')
    WHERE auto_renew <> 0 OR next_charge_at IS NOT NULL
  `).run().changes;
}

async function processMembershipRenewal(membership) {
  disableLegacyRecurringRows();
  return {
    ok: false,
    reason: 'manual_proof_payment_only',
    membershipId: membership?.id || null
  };
}

async function processDueMemberships() {
  disableLegacyRecurringRows();
  return [];
}

module.exports = {
  processMembershipRenewal,
  processDueMemberships
};
