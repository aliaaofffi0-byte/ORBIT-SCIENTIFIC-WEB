const fs = require('node:fs');
const crypto = require('node:crypto');
const db = require('../db/connection');

function cleanup(file) {
  if (!file?.path) return;
  try {
    fs.unlinkSync(file.path);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

function protectPaymentProof(handler) {
  return function(req, res, next) {
    if (!req.file) return handler(req, res, next);

    let response = null;
    const originalJson = res.json;
    const originalStatus = res.statusCode;

    try {
      const hash = crypto.createHash('sha256')
        .update(fs.readFileSync(req.file.path))
        .digest('hex');

      const run = db.transaction(() => {
        const existing = db.prepare(`
          SELECT sha256 FROM payment_proof_registry
          WHERE sha256=?
        `).get(hash);

        if (existing) {
          const error = new Error('duplicate_payment_proof');
          error.code = 'DUPLICATE_PROOF';
          throw error;
        }

        db.prepare(`
          INSERT INTO payment_proof_registry
          (sha256,user_id,route,filename)
          VALUES (?,?,?,?)
        `).run(
          hash,
          req.user.id,
          req.originalUrl.split('?')[0],
          req.file.filename
        );

        res.json = function(body) {
          if (response) throw new Error('multiple_responses');
          response = {status: res.statusCode, body};
          return res;
        };

        const result = handler(req,res,next);

        if (result && typeof result.then === 'function') {
          throw new Error('async_handler_not_supported');
        }

        if (!response || response.status >= 400) {
          const error = new Error('request_rejected');
          error.code = 'REQUEST_REJECTED';
          throw error;
        }
      });

      run.immediate();

      res.json = originalJson;
      return res.status(response.status).json(response.body);

    } catch (e) {
      res.json = originalJson;
      res.statusCode = originalStatus;

      cleanup(req.file);

      if (e.code === 'DUPLICATE_PROOF') {
        return res.status(409).json({
          error: 'duplicate_payment_proof',
          message: 'تم استخدام إثبات الدفع سابقاً.'
        });
      }

      if (e.code === 'REQUEST_REJECTED' && response) {
        return res.status(response.status).json(response.body);
      }

      console.error('PAYMENT_PROOF_ERROR',e.message);

      return res.status(503).json({
        error: 'payment_proof_processing_failed'
      });
    }
  };
}

module.exports = { protectPaymentProof };
