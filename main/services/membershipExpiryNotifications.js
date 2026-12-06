'use strict';

const TIME_ZONE = 'Asia/Baghdad';
const REMINDER_DAYS = [7, 3, 1];

function localDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('INVALID_DATE');
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const get = (type) => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function dayDifference(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function createMembershipExpiryNotifications({
  db,
  sendMail,
  now = () => new Date(),
  leaseMs = 5 * 60000,
  heartbeatMs = 60 * 1000
}) {
  if (!db) throw new Error('DB_REQUIRED');
  if (typeof sendMail !== 'function') throw new Error('MAILER_REQUIRED');

  const findMemberships = db.prepare(`
    SELECT
      um.id AS membership_id,
      um.user_id,
      um.expires_at,
      u.email,
      u.first_name,
      u.last_name
    FROM user_memberships um
    JOIN users u ON u.id = um.user_id
    WHERE um.status = 'active'
      AND um.expires_at IS NOT NULL
      AND TRIM(u.email) <> ''
      AND u.status = 'active'
  `);

  const cancelStale = db.prepare(`
    UPDATE notification_outbox
    SET status = 'cancelled',
        updated_at = datetime('now'),
        last_error = 'Membership expiry changed or membership is no longer active'
    WHERE notification_type = 'membership_expiry'
      AND membership_id = ?
      AND status IN ('pending', 'failed', 'sending')
      AND COALESCE(expiry_snapshot, '') <> ?
  `);

  const insertNotice = db.prepare(`
    INSERT OR IGNORE INTO notification_outbox (
      notification_type, recipient, subject, html_body,
      dedupe_key, user_id, membership_id,
      expiry_snapshot, days_before, status, next_attempt_at
    )
    VALUES (
      'membership_expiry', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?
    )
  `);

  function enqueueUpcoming() {
    const current = now();
    const today = localDate(current);
    let created = 0;
    let cancelled = 0;

    const run = db.transaction(() => {
      const memberships = findMemberships.all();

      for (const membership of memberships) {
        let expiryDate;
        try {
          expiryDate = localDate(membership.expires_at);
        } catch {
          continue;
        }

        const changed = cancelStale.run(
          membership.membership_id,
          membership.expires_at
        );
        cancelled += changed.changes;

        const expiryTimestamp = Date.parse(membership.expires_at);
        if (!Number.isFinite(expiryTimestamp) ||
            expiryTimestamp <= current.getTime()) {
          const expired = db.prepare(`
            UPDATE notification_outbox
            SET status = 'cancelled',
                locked_until = NULL,
                last_error = 'Membership expiry is in the past',
                updated_at = datetime('now')
            WHERE notification_type = 'membership_expiry'
              AND membership_id = ?
              AND expiry_snapshot = ?
              AND status IN ('pending', 'failed', 'sending')
          `).run(membership.membership_id, membership.expires_at);
          cancelled += expired.changes;
          continue;
        }

        const daysRemaining = dayDifference(today, expiryDate);
        if (!REMINDER_DAYS.includes(daysRemaining)) continue;

        const name = [
          membership.first_name,
          membership.last_name
        ].filter(Boolean).join(' ') || 'مشترك Orbit';

        const remainingText = daysRemaining === 1
          ? 'يوم واحد'
          : `${daysRemaining} أيام`;
        const subject = `تنبيه: متبقي ${remainingText} على انتهاء عضويتك في Orbit`;
        const html = `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h2>مرحباً ${escapeHtml(name)}</h2>
            <p>نود تذكيرك بأن عضويتك في منصة Orbit Scientific
            ستنتهي بتاريخ ${escapeHtml(expiryDate)}.</p>
            <p>المتبقي على انتهاء العضوية: <strong>${daysRemaining} أيام</strong>.</p>
            <p>يرجى تجديد العضوية لضمان استمرار الاستفادة من خدمات المنصة.</p>
            <p>فريق Orbit Scientific</p>
          </div>
        `;

        const dedupeKey = [
          'membership-expiry',
          membership.membership_id,
          membership.expires_at,
          daysRemaining
        ].join(':');

        const result = insertNotice.run(
          membership.email.trim(),
          subject,
          html,
          dedupeKey,
          membership.user_id,
          membership.membership_id,
          membership.expires_at,
          daysRemaining,
          current.toISOString()
        );

        created += result.changes;
      }
    });

    run();
    return { created, cancelled };
  }

  const claimOne = db.transaction((currentIso, leaseIso) => {
    const row = db.prepare(`
      SELECT o.*,
        CASE WHEN EXISTS (
          SELECT 1
          FROM user_memberships um
          JOIN users u ON u.id = um.user_id
          WHERE um.id = o.membership_id
            AND um.user_id = o.user_id
            AND um.status = 'active'
            AND u.status = 'active'
            AND um.expires_at = o.expiry_snapshot
            AND julianday(um.expires_at) > julianday(?)
            AND lower(trim(u.email)) = lower(trim(o.recipient))
        ) THEN 1 ELSE 0 END AS membership_matches
      FROM notification_outbox o
      WHERE o.notification_type = 'membership_expiry'
        AND o.attempt_count < o.max_attempts
        AND (
          (o.status IN ('pending', 'failed')
            AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= ?))
          OR
          (o.status = 'sending' AND o.locked_until <= ?)
        )
      ORDER BY o.id
      LIMIT 1
    `).get(currentIso, currentIso, currentIso);

    if (!row) return null;

    if (row.membership_matches !== 1) {
      const cancelled = db.prepare(`
        UPDATE notification_outbox
        SET status = 'cancelled',
            locked_until = NULL,
            updated_at = ?,
            last_error = 'Membership validation failed atomically before claim'
        WHERE id = ?
          AND status IN ('pending', 'failed', 'sending')
      `).run(currentIso, row.id);

      return cancelled.changes === 1
        ? { cancelled: true, row: null }
        : null;
    }

    const claimed = db.prepare(`
      UPDATE notification_outbox
      SET status = 'sending',
          attempt_count = attempt_count + 1,
          locked_until = ?,
          updated_at = ?
      WHERE id = ?
        AND attempt_count < max_attempts
        AND (
          (status IN ('pending', 'failed')
            AND (next_attempt_at IS NULL OR next_attempt_at <= ?))
          OR
          (status = 'sending' AND locked_until <= ?)
        )
        AND EXISTS (
          SELECT 1
          FROM user_memberships um
          JOIN users u ON u.id = um.user_id
          WHERE um.id = notification_outbox.membership_id
            AND um.user_id = notification_outbox.user_id
            AND um.status = 'active'
            AND u.status = 'active'
            AND um.expires_at = notification_outbox.expiry_snapshot
            AND julianday(um.expires_at) > julianday(?)
            AND lower(trim(u.email)) = lower(trim(notification_outbox.recipient))
        )
    `).run(leaseIso, currentIso, row.id, currentIso, currentIso, currentIso);

    if (claimed.changes !== 1) return null;

    const claimedRow = db.prepare(
      'SELECT * FROM notification_outbox WHERE id = ?'
    ).get(row.id);

    return claimedRow ? { cancelled: false, row: claimedRow } : null;
  });
  function membershipStillMatches(row) {
    if (!row.membership_id) return false;

    const current = db.prepare(`
      SELECT um.status, um.expires_at, u.email, u.status AS user_status
      FROM user_memberships um
      JOIN users u ON u.id = um.user_id
      WHERE um.id = ?
    `).get(row.membership_id);

    const expiryTimestamp = Date.parse(current?.expires_at || '');

    return Boolean(
      current &&
      current.status === 'active' &&
      current.user_status === 'active' &&
      current.expires_at === row.expiry_snapshot &&
      Number.isFinite(expiryTimestamp) &&
      expiryTimestamp > now().getTime() &&
      String(current.email || '').trim().toLowerCase() ===
        String(row.recipient || '').trim().toLowerCase()
    );
  }

  function markCancelled(row, reason) {
    const result = db.prepare(`
      UPDATE notification_outbox
      SET status = 'cancelled',
          locked_until = NULL,
          last_error = ?,
          updated_at = datetime('now')
      WHERE id = ? AND status = 'sending' AND locked_until = ?
    `).run(reason, row.id, row.locked_until);
    return result.changes === 1;
  }

  function markSent(row) {
    const result = db.prepare(`
      UPDATE notification_outbox
      SET status = 'sent',
          sent_at = datetime('now'),
          locked_until = NULL,
          last_error = NULL,
          updated_at = datetime('now')
      WHERE id = ? AND status = 'sending' AND locked_until = ?
    `).run(row.id, row.locked_until);
    return result.changes === 1;
  }

  function markFailed(row, error) {
    const delayMinutes = Math.min(
      360,
      5 * (2 ** Math.max(0, row.attempt_count - 1))
    );
    const nextAttempt = new Date(
      now().getTime() + delayMinutes * 60000
    ).toISOString();
    const exhausted = row.attempt_count >= row.max_attempts;

    const result = db.prepare(`
      UPDATE notification_outbox
      SET status = ?,
          next_attempt_at = ?,
          locked_until = NULL,
          last_error = ?,
          updated_at = datetime('now')
      WHERE id = ? AND status = 'sending' AND locked_until = ?
    `).run(
      exhausted ? 'failed' : 'pending',
      exhausted ? null : nextAttempt,
      String(error?.message || error || 'SEND_FAILED').slice(0, 1000),
      row.id,
      row.locked_until
    );
    return result.changes === 1;
  }

  async function processOutbox({ limit = 20 } = {}) {
    const summary = {
      sent: 0,
      cancelled: 0,
      failed: 0,
      attempted: 0
    };

    for (let i = 0; i < limit; i++) {
      const current = now();
      const currentIso = current.toISOString();
      const leaseIso = new Date(current.getTime() + leaseMs).toISOString();
      const claim = claimOne(currentIso, leaseIso);
      if (!claim) break;

      summary.attempted++;

      if (claim.cancelled) {
        summary.cancelled++;
        continue;
      }

      const row = claim.row;
      if (!row) break;

      // Revalidate after claim and immediately before mailer handoff.
      // This catches membership changes caused during the claim transaction.
      if (!membershipStillMatches(row)) {
        markCancelled(row, 'Membership changed after claim and before mailer handoff');
        summary.cancelled++;
        continue;
      }

      let leaseLost = false;
      const heartbeat = setInterval(() => {
        if (leaseLost) return;
        try {
          const nextLease = new Date(now().getTime() + leaseMs).toISOString();
          const renewed = db.prepare(`
            UPDATE notification_outbox
            SET locked_until = ?, updated_at = datetime('now')
            WHERE id = ? AND status = 'sending' AND locked_until = ?
          `).run(nextLease, row.id, row.locked_until);
          if (renewed.changes === 1) {
            row.locked_until = nextLease;
          } else {
            leaseLost = true;
          }
        } catch (_) {
          leaseLost = true;
          console.error('[NOTIFICATION_HEARTBEAT] renewal failed; ownership lost');
        }
      }, heartbeatMs);
      if (typeof heartbeat.unref === 'function') heartbeat.unref();

      try {
        await sendMail({
          to: row.recipient,
          subject: row.subject,
          html: row.html_body
        });
        if (!leaseLost && markSent(row)) summary.sent++;
      } catch (error) {
        if (!leaseLost && markFailed(row, error)) summary.failed++;
      } finally {
        clearInterval(heartbeat);
      }
    }

    return summary;
  }

  return { enqueueUpcoming, processOutbox };
}

module.exports = {
  TIME_ZONE,
  REMINDER_DAYS,
  localDate,
  addDays,
  dayDifference,
  createMembershipExpiryNotifications
};
