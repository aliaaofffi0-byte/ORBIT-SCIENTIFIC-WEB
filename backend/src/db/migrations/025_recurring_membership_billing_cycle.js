'use strict';

// Nullable by design: never infer billing periods for legacy records.
module.exports.up = function up(db) {
  const exists = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='recurring_memberships'"
  ).get();
  if (!exists) throw new Error('025 requires recurring_memberships; verify payment core migration order');
  const columns = db.prepare('PRAGMA table_info(recurring_memberships)').all();
  if (!columns.some(column => column.name === 'billing_cycle')) {
    db.exec('ALTER TABLE recurring_memberships ADD COLUMN billing_cycle TEXT');
  }
};
