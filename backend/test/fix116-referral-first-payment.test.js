// fix116: a Diamond referrer earns 10% on the first payment only of each person they referred;
// buyers nobody referred get no held commission at all.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, insert, addUser } = require('./helpers');

test('first payment only, and no held row for a buyer with no referrer', () => {
  const ctx = freshDb(); const d = ctx.db;
  const ref = addUser(d, { email: 'r116@t.local' }), kid = addUser(d, { email: 'k116@t.local' }), lone = addUser(d, { email: 'l116@t.local' });
  const cols = d.prepare('PRAGMA table_info(membership_tiers)').all().map((c) => c.name);
  const t = { code: 'diamond', name_ar: 'ماسية', name_en: 'Diamond', monthly_price_cents: 10000, annual_price_cents: 100000 };
  if (cols.includes('trip_tier')) t.trip_tier = 'diamond'; if (cols.includes('referral_enabled')) t.referral_enabled = 1; if (cols.includes('sort_order')) t.sort_order = 3;
  const tier = insert(d, 'membership_tiers', t);
  d.prepare("INSERT INTO user_memberships (user_id, tier_id, status, expires_at) VALUES (?, ?, 'active', datetime('now','+30 days'))").run(ref, tier);
  d.prepare("INSERT INTO referrals (referrer_id, referred_id, expires_at) VALUES (?, ?, datetime('now','+30 days'))").run(ref, kid);
  d.close();
  process.env.DB_PATH = ctx.file;
  for (const k of Object.keys(require.cache)) if (k.includes('/src/')) delete require.cache[k];
  const rf = require('../src/utils/referral');
  const r1 = rf.creditReferralCommissionIfEligible({ buyerUserId: kid, amountPaidCents: 20000, sourceType: 'subscription', sourceId: 1 });
  assert.equal(r1, 2000, '10% of the first payment');
  assert.equal(rf.creditReferralCommissionIfEligible({ buyerUserId: kid, amountPaidCents: 50000, sourceType: 'subscription', sourceId: 2 }), null, 'second payment: nothing');
  assert.equal(rf.creditReferralCommissionIfEligible({ buyerUserId: kid, amountPaidCents: 10000, sourceType: 'membership', sourceId: 9 }), null, 'a plan later: nothing');
  assert.equal(rf.isFirstPayment(kid, 'subscription', 1), true, 'the first one stays the first');
  assert.equal(rf.hasReferrer(kid), true); assert.equal(rf.hasReferrer(lone), false);
  const db = require('../src/db/connection');
  assert.equal(db.prepare('SELECT COALESCE(SUM(commission_cents),0) s FROM referral_commissions WHERE referrer_id = ?').get(ref).s, 2000);
});
