"use strict";

const MAX_IQD = 1000000000;

function deadlineIsFuture(value, now = Date.now()) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) && timestamp > now;
}

function deadlineHasPassed(value, now = Date.now()) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) && timestamp <= now;
}

function canOpenDispute({
  status, objectionDeadline, existingDispute = false, now = Date.now()
}) {
  if (existingDispute) return false;
  if (!["paid_escrow", "in_progress", "delivered",
        "revision_requested", "expert_payable"].includes(status)) return false;
  if (status === "expert_payable") {
    return deadlineIsFuture(objectionDeadline, now);
  }
  return true;
}

function canPayPayout({
  order_status, objection_deadline, has_open_dispute, amount_iqd,
  now = Date.now()
}) {
  return order_status === "expert_payable" &&
    !Boolean(has_open_dispute) &&
    deadlineHasPassed(objection_deadline, now) &&
    Number.isSafeInteger(amount_iqd) &&
    amount_iqd > 0 && amount_iqd <= MAX_IQD;
}

function parseIqd(value) {
  if (value === undefined || value === null || value === "") return 0;
  let amount;
  if (typeof value === "number") {
    amount = value;
  } else if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    amount = Number(value.trim());
  } else {
    return null;
  }
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_IQD) {
    return null;
  }
  return amount;
}

function validateSettlement({ refund, award, gross, expertNet }) {
  const values = [refund, award, Number(gross), Number(expertNet)];
  if (!values.every(v => Number.isSafeInteger(v) && v >= 0 && v <= MAX_IQD)) {
    return false;
  }
  return refund <= Number(gross) &&
    award <= Number(expertNet) &&
    refund + award <= Number(gross);
}

module.exports = {
  canOpenDispute, canPayPayout, parseIqd, validateSettlement
};
