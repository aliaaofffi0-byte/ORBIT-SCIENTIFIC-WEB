"use strict";

function deadlineIsFuture(value, now = Date.now()) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) && timestamp > now;
}

function deadlineHasPassed(value, now = Date.now()) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) && timestamp <= now;
}

function canOpenStandaloneDispute({
  status, objectionDeadline, existingDispute = false, now = Date.now()
}) {
  if (existingDispute) return false;
  if (["paid_escrow", "in_progress", "delivered",
       "revision_requested"].includes(status)) return true;
  return status === "completed" && deadlineIsFuture(objectionDeadline, now);
}

function canPayStandalonePayout({
  order_status, objection_deadline, has_open_dispute, amount_iqd,
  now = Date.now()
}) {
  return order_status === "completed" &&
    !Boolean(has_open_dispute) &&
    deadlineHasPassed(objection_deadline, now) &&
    Number.isSafeInteger(amount_iqd) &&
    amount_iqd > 0 && amount_iqd <= 1000000000;
}

function isAllowedResolutionStatus(status) {
  return ["completed", "refunded"].includes(status);
}

module.exports = {
  canOpenStandaloneDispute,
  canPayStandalonePayout,
  isAllowedResolutionStatus
};
