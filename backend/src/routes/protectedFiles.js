const express = require('express');
const path = require('path');
const fs = require('fs');

const db = require('../db/connection');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const PROOF_DIR = path.join(
  __dirname,
  '..',
  '..',
  'uploads',
  'proofs'
);

function safeFilename(value) {
  const name = path.basename(String(value || ''));

  if (
    !/^[a-zA-Z0-9._-]{1,180}$/.test(name) ||
    name === '.' ||
    name === '..'
  ) {
    return null;
  }

  return name;
}

function storedPath(filename) {
  return `/uploads/proofs/${filename}`;
}

function ownsProof(userId, proofPath) {

  const subscription = db.prepare(`
    SELECT 1
    FROM subscriptions
    WHERE user_id = ?
      AND proof_image_url = ?
    LIMIT 1
  `).get(userId, proofPath);

  if (subscription) return true;

  const membership = db.prepare(`
    SELECT 1
    FROM user_memberships
    WHERE user_id = ?
      AND proof_image_url = ?
    LIMIT 1
  `).get(userId, proofPath);

  if (membership) return true;

  const expertApplication = db.prepare(`
    SELECT 1
    FROM research_expert_applications
    WHERE user_id = ?
      AND activation_payment_proof = ?
    LIMIT 1
  `).get(userId, proofPath);

  if (expertApplication) return true;

  const researchOrder = db.prepare(`
    SELECT 1
    FROM research_orders
    WHERE student_id = ?
      AND payment_proof = ?
    LIMIT 1
  `).get(userId, proofPath);

  return !!researchOrder;
}

router.get('/proofs/:filename', requireAuth, (req, res) => {

  const filename = safeFilename(req.params.filename);

  if (!filename) {
    return res.status(400).json({
      error: 'invalid_filename'
    });
  }

  const proofPath = storedPath(filename);

  if (
    req.user.role !== 'admin' &&
    !ownsProof(req.user.id, proofPath)
  ) {
    return res.status(403).json({
      error: 'forbidden',
      message: 'غير مسموح بالوصول إلى هذا الملف'
    });
  }

  const fullPath = path.join(PROOF_DIR, filename);

  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({
      error: 'not_found'
    });
  }

  res.setHeader(
    'Cache-Control',
    'private, no-store, no-cache, must-revalidate'
  );

  res.setHeader(
    'X-Content-Type-Options',
    'nosniff'
  );

  res.setHeader(
    'Content-Disposition',
    'inline'
  );

  return res.sendFile(fullPath);
});

module.exports = router;
