const crypto = require('crypto');

/** Generates a random URL-safe token (raw, given to the client / put in an email link). */
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** One-way hash of a token for storage (session tokens, invite tokens, reset tokens). */
function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateReferralCode() {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

module.exports = { generateToken, hashToken, generateReferralCode };
