'use strict';

const crypto = require('crypto');

function requestIdMiddleware(req, res, next) {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  req.id = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
}

function normalizePath(rawUrl) {
  const raw = String(rawUrl || '/');
  const queryIndex = raw.indexOf('?');
  const rawPath = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
  const query = queryIndex >= 0 ? raw.slice(queryIndex) : '';

  if (!rawPath.startsWith('/')) {
    throw new Error('invalid_request_target');
  }

  if (/%(?![0-9a-f]{2})/i.test(rawPath)) {
    throw new Error('malformed_percent_encoding');
  }

  // Encoded separators can change route boundaries after decoding.
  if (/%2f|%5c/i.test(rawPath)) {
    throw new Error('encoded_path_separator');
  }

  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch (_) {
    throw new Error('malformed_percent_encoding');
  }

  if (/[\\\u0000-\u001f\u007f]/.test(decoded)) {
    throw new Error('invalid_path_character');
  }

  // Do not allow encoded query/fragment delimiters to become URL syntax.
  if (/[?#]/.test(decoded)) {
    throw new Error('encoded_path_delimiter');
  }

  const segments = decoded.split('/');
  if (segments.some(segment => segment === '.' || segment === '..')) {
    throw new Error('dot_segment_not_allowed');
  }

  let canonical = decoded.replace(/\/{2,}/g, '/');
  if (canonical.length > 1) {
    canonical = canonical.replace(/\/+$/, '');
  }
  if (!canonical) canonical = '/';

  // Re-encode the canonical path so spaces and Unicode remain valid
  // request-target characters. The original query string is preserved.
  const encodedPath = encodeURI(canonical)
    .replace(/\?/g, '%3F')
    .replace(/#/g, '%23');

  return encodedPath + query;
}

function normalizePathMiddleware(req, res, next) {
  try {
    req.url = normalizePath(req.url);
    next();
  } catch (error) {
    return res.status(400).json({
      error: 'invalid_request_path',
      reason: error.message,
      requestId: req.requestId || null
    });
  }
}

module.exports = {
  requestIdMiddleware,
  normalizePathMiddleware,
  normalizePath
};
