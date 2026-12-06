const crypto = require('crypto');

// ORBIT_BUNNY_EMBED_SECURITY_V1

function clean(value) {
  return String(value || '').trim();
}

function getLibraryId() {
  return clean(process.env.BUNNY_STREAM_LIBRARY_ID);
}

function getSecurityKey() {
  return clean(process.env.BUNNY_STREAM_TOKEN_KEY);
}

function tokenEnabled() {
  return (
    String(process.env.BUNNY_STREAM_TOKEN_AUTH || '')
      .trim()
      .toLowerCase() === 'true'
  );
}

function normalizeVideoId(value) {
  if (!value) return null;

  const raw = String(value).trim();

  const uuid = raw.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
  );

  return uuid ? uuid[0] : null;
}

function signEmbed(videoId, ttlSeconds = 300) {
  const id = normalizeVideoId(videoId);
  const libraryId = getLibraryId();

  if (!id || !libraryId) {
    return null;
  }

  const base =
    `https://iframe.mediadelivery.net/embed/${libraryId}/${id}`;

  /*
   * SECURITY IS OFF BY DEFAULT.
   * Existing playback remains untouched until Bunny Token
   * Authentication is deliberately enabled later.
   */
  if (!tokenEnabled()) {
    throw new Error('BUNNY_TOKEN_AUTH_REQUIRED');
  }

  const securityKey = getSecurityKey();

  if (!securityKey) {
    throw new Error(
      'BUNNY_STREAM_TOKEN_AUTH is enabled but BUNNY_STREAM_TOKEN_KEY is missing'
    );
  }

  const ttl = Math.max(
    60,
    Math.min(Number(ttlSeconds) || 300, 900)
  );

  const expires =
    Math.floor(Date.now() / 1000) + ttl;

  const token = crypto
    .createHash('sha256')
    .update(
      securityKey +
      id +
      String(expires)
    )
    .digest('hex');

  const params = new URLSearchParams({
    token,
    expires: String(expires),
    autoplay: 'false',
    loop: 'false',
    muted: 'false',
    preload: 'true',
    responsive: 'true'
  });

  return {
    url: `${base}?${params.toString()}`,
    signed: true,
    expires
  };
}

module.exports = {
  signEmbed,
  normalizeVideoId,
  tokenEnabled
};
