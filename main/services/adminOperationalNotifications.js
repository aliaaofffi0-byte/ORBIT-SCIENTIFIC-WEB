'use strict';

const TIME_ZONE = 'Asia/Baghdad';
const ADMIN_EMAIL = 'aliaaofffi0@gmail.com';
const SERVICE_REMINDER_DAYS = [30, 7, 1];

function localDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('INVALID_DATE');

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dayDifference(from, to) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) -
     Date.parse(`${from}T00:00:00Z`)) / 86400000
  );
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

function usageSnapshot(service) {
  return JSON.stringify({
    source_mode: service.source_mode,
    threshold_operator: service.threshold_operator,
    threshold_value: Number(service.threshold_value),
    current_value: Number(service.current_value),
    metric_unit: service.metric_unit || '',
    verified_at: service.verified_at
  });
}

function thresholdReached(service) {
  if (
    service.monitor_type !== 'usage_threshold' ||
    service.source_mode !== 'manual' ||
    !service.verified_at ||
    service.current_value === null ||
    service.current_value === undefined ||
    !Number.isFinite(Number(service.current_value)) ||
    !Number.isFinite(Number(service.threshold_value))
  ) return false;

  if (service.threshold_operator === 'gte') {
    return Number(service.current_value) >= Number(service.threshold_value);
  }

  if (service.threshold_operator === 'lte') {
    return Number(service.current_value) <= Number(service.threshold_value);
  }

  return false;
}

function createAdminOperationalNotifications({
  db,
  sendMail,
  now = () => new Date(),
  adminEmail = ADMIN_EMAIL,
  leaseMs = 5 * 60000,
  heartbeatMs = 60 * 1000,
  beforeMailHandoff = () => {}
}) {
  if (!db) throw new Error('DB_REQUIRED');
  if (typeof sendMail !== 'function') throw new Error('MAILER_REQUIRED');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error('INVALID_ADMIN_EMAIL');
  }

  const insertNotice = db.prepare(`
    INSERT OR IGNORE INTO notification_outbox (
      notification_type, recipient, subject, html_body,
      dedupe_key, service_id, expiry_snapshot,
      days_before, status, next_attempt_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `);

  const cancelStale = db.prepare(`
    UPDATE notification_outbox
    SET status = 'cancelled',
        locked_until = NULL,
        last_error = ?,
        updated_at = datetime('now')
    WHERE notification_type IN (
      'admin_service_expiry', 'admin_usage_threshold'
    )
      AND service_id = ?
      AND status IN ('pending', 'failed', 'sending')
      AND COALESCE(expiry_snapshot, '') <> ?
  `);

  function enqueueServiceReminders() {
    const current = now();
    const today = localDate(current);
    let created = 0;
    let cancelled = 0;

    const run = db.transaction(() => {
      const services = db.prepare(`
        SELECT *
        FROM operational_service_monitors
        WHERE enabled = 1 AND monitor_type = 'fixed_expiry'
      `).all();

      for (const service of services) {
        const expiryTimestamp = Date.parse(service.expires_at || '');
        if (!Number.isFinite(expiryTimestamp)) continue;

        const snapshot = service.expires_at;
        const stale = cancelStale.run(
          'Service expiry changed',
          service.id,
          snapshot
        );
        cancelled += stale.changes;

        if (expiryTimestamp <= current.getTime()) {
          const result = db.prepare(`
            UPDATE notification_outbox
            SET status = 'cancelled',
                locked_until = NULL,
                last_error = 'Service expiry is in the past',
                updated_at = datetime('now')
            WHERE notification_type = 'admin_service_expiry'
              AND service_id = ?
              AND status IN ('pending', 'failed', 'sending')
          `).run(service.id);
          cancelled += result.changes;
          continue;
        }

        let expiryDate;
        try {
          expiryDate = localDate(service.expires_at);
        } catch {
          continue;
        }

        const daysRemaining = dayDifference(today, expiryDate);
        if (!SERVICE_REMINDER_DAYS.includes(daysRemaining)) continue;

        const serviceName = escapeHtml(service.service_name);
        const provider = escapeHtml(service.provider || 'غير محدد');
        const subject = `تنبيه إداري: اقتراب انتهاء ${service.service_name}`;
        const html = `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h2>تنبيه انتهاء خدمة تشغيلية</h2>
            <p>الخدمة: <strong>${serviceName}</strong></p>
            <p>المزود: ${provider}</p>
            <p>تاريخ الانتهاء: <strong>${escapeHtml(expiryDate)}</strong></p>
            <p>الوقت المتبقي: <strong>${daysRemaining} يوم</strong></p>
            <p>يرجى مراجعة التجديد قبل انتهاء الخدمة.</p>
            <p>Orbit Scientific</p>
          </div>
        `;

        const result = insertNotice.run(
          'admin_service_expiry',
          adminEmail,
          subject,
          html,
          `admin-service-expiry:${service.id}:${snapshot}:${daysRemaining}`,
          service.id,
          snapshot,
          daysRemaining,
          current.toISOString()
        );
        created += result.changes;
      }
    });

    run();
    return { created, cancelled };
  }

  function enqueueUsageThresholds() {
    const current = now();
    let created = 0;
    let cancelled = 0;

    const run = db.transaction(() => {
      const services = db.prepare(`
        SELECT *
        FROM operational_service_monitors
        WHERE enabled = 1 AND monitor_type = 'usage_threshold'
      `).all();

      for (const service of services) {
        const reached = thresholdReached(service);

        if (!reached) {
          const stale = cancelStale.run(
            'Threshold no longer reached',
            service.id,
            '__not_reached__'
          );
          cancelled += stale.changes;

          db.prepare(`
            UPDATE operational_service_monitors
            SET threshold_alert_active = 0,
                updated_at = datetime('now')
            WHERE id = ?
          `).run(service.id);

          continue;
        }

        if (Number(service.threshold_alert_active) === 1) continue;

        const snapshot = usageSnapshot(service);

        const serviceName = escapeHtml(service.service_name);
        const provider = escapeHtml(service.provider || 'غير محدد');
        const unit = escapeHtml(service.metric_unit || '');
        const operator = service.threshold_operator === 'gte'
          ? 'بلغ الحد أو تجاوزه'
          : 'وصل إلى الحد الأدنى أو أقل';
        const subject = `تنبيه استهلاك: ${service.service_name}`;
        const html = `
          <div dir="rtl" style="font-family:Arial,sans-serif">
            <h2>تنبيه حد استهلاك</h2>
            <p>الخدمة: <strong>${serviceName}</strong></p>
            <p>المزود: ${provider}</p>
            <p>القيمة الحالية: <strong>${escapeHtml(service.current_value)} ${unit}</strong></p>
            <p>الحد المحدد: <strong>${escapeHtml(service.threshold_value)} ${unit}</strong></p>
            <p>الحالة: ${operator}</p>
            <p>مصدر القراءة: يدوي موثق</p>
            <p>وقت التحقق: ${escapeHtml(service.verified_at)}</p>
            <p>يرجى مراجعة الاستهلاك والفوترة.</p>
            <p>Orbit Scientific</p>
          </div>
        `;

        const result = insertNotice.run(
          'admin_usage_threshold',
          adminEmail,
          subject,
          html,
          `admin-usage:${service.id}:${current.toISOString()}`,
          service.id,
          snapshot,
          null,
          current.toISOString()
        );
        created += result.changes;

        if (result.changes === 1) {
          db.prepare(`
            UPDATE operational_service_monitors
            SET threshold_alert_active = 1,
                updated_at = datetime('now')
            WHERE id = ?
          `).run(service.id);
        }
      }
    });

    run();
    return { created, cancelled };
  }

  const claimOne = db.transaction((currentIso, leaseIso) => {
    const row = db.prepare(`
      SELECT *
      FROM notification_outbox
      WHERE notification_type IN (
        'admin_service_expiry', 'admin_usage_threshold'
      )
      AND attempt_count < max_attempts
      AND (
        (status IN ('pending', 'failed')
          AND (next_attempt_at IS NULL OR next_attempt_at <= ?))
        OR
        (status = 'sending' AND locked_until <= ?)
      )
      ORDER BY id
      LIMIT 1
    `).get(currentIso, currentIso);

    if (!row) return null;

    const result = db.prepare(`
      UPDATE notification_outbox
      SET status = 'sending',
          attempt_count = attempt_count + 1,
          locked_until = ?,
          updated_at = ?
      WHERE id = ?
        AND (
          status IN ('pending', 'failed')
          OR (status = 'sending' AND locked_until <= ?)
        )
    `).run(leaseIso, currentIso, row.id, currentIso);

    if (result.changes !== 1) return null;

    return db.prepare(
      'SELECT * FROM notification_outbox WHERE id = ?'
    ).get(row.id);
  });

  function serviceStillMatches(row) {
    if (!row.service_id) return false;

    const service = db.prepare(`
      SELECT *
      FROM operational_service_monitors
      WHERE id = ? AND enabled = 1
    `).get(row.service_id);

    if (!service) return false;

    if (row.notification_type === 'admin_service_expiry') {
      const expiryTimestamp = Date.parse(service.expires_at || '');
      return Boolean(
        service.monitor_type === 'fixed_expiry' &&
        service.expires_at === row.expiry_snapshot &&
        Number.isFinite(expiryTimestamp) &&
        expiryTimestamp > now().getTime()
      );
    }

    return Boolean(
      service.monitor_type === 'usage_threshold' &&
      Number(service.threshold_alert_active) === 1 &&
      thresholdReached(service)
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
      const row = claimOne(currentIso, leaseIso);
      if (!row) break;

      summary.attempted++;

      if (!serviceStillMatches(row)) {
        markCancelled(row, 'Service validation failed before delivery');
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
        // Optional deterministic test seam; no-op in production.
        beforeMailHandoff(row);

        // Revalidate immediately before handing the message to the mailer.
        if (!serviceStillMatches(row)) {
          markCancelled(row, 'Service changed after claim and before mailer handoff');
          summary.cancelled++;
          continue;
        }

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

  return {
    enqueueServiceReminders,
    enqueueUsageThresholds,
    processOutbox
  };
}

module.exports = {
  TIME_ZONE,
  ADMIN_EMAIL,
  SERVICE_REMINDER_DAYS,
  localDate,
  dayDifference,
  thresholdReached,
  createAdminOperationalNotifications
};
