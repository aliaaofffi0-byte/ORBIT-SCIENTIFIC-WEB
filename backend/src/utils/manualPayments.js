// fix73: payments are P2P only (like Binance). The old manual bank/ZainCash transfer with an
// uploaded receipt is closed for NEW requests. ORBIT_MANUAL_PAYMENTS=1 in .env reopens it
// (emergency only). Pending requests made before the switch stay reviewable by the admin.
function manualPaymentsOpen() { return String(process.env.ORBIT_MANUAL_PAYMENTS || '0') === '1'; }
function manualPaymentsGuard(req, res, next) {
  if (manualPaymentsOpen()) return next();
  return res.status(410).json({
    error: 'manual_payments_closed',
    message: 'الدفع صار من رصيد أوربت فقط. اشحن رصيدك من وكلاء أوربت (P2P) وبعدها ادفع منه ويتفعّل فوراً.',
    p2p_url: '/p2p.html'
  });
}
function manualOrBalanceGuard(req, res, next) {
  if (String((req.body || {}).paymentMethod || '').trim().toLowerCase() === 'orbit_balance') return next();
  if (manualPaymentsOpen()) return next();
  if (req.file) { try { require('fs').unlinkSync(req.file.path); } catch (e) {} }
  return manualPaymentsGuard(req, res, next);
}
module.exports = { manualPaymentsOpen, manualPaymentsGuard, manualOrBalanceGuard };
