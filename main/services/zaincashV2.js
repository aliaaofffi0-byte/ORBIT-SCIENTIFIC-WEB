const crypto = require('crypto');

function baseURL() {
  if (
    process.env.ZAINCASH_ENV === 'production' &&
    process.env.ZAINCASH_BASE_URL
  ) {
    return process.env.ZAINCASH_BASE_URL
      .replace(/\/+$/, '');
  }

  return 'https://pg-api-uat.zaincash.iq';
}

function configured() {
  return !!(
    process.env.ZAINCASH_CLIENT_ID &&
    process.env.ZAINCASH_CLIENT_SECRET &&
    process.env.ZAINCASH_API_KEY &&
    process.env.ZAINCASH_SERVICE_TYPE
  );
}

function base64urlDecode(value) {
  let s = String(value)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  while (s.length % 4) {
    s += '=';
  }

  return Buffer.from(
    s,
    'base64'
  );
}

function verifyJWT(token) {
  if (!process.env.ZAINCASH_API_KEY) {
    const err =
      new Error('zaincash_api_key_missing');

    err.code =
      'ZAINCASH_API_KEY_MISSING';

    throw err;
  }

  const parts =
    String(token || '').split('.');

  if (parts.length !== 3) {
    const err =
      new Error('invalid_zaincash_jwt');

    err.code =
      'INVALID_ZAINCASH_JWT';

    throw err;
  }

  const [
    headerPart,
    payloadPart,
    signaturePart
  ] = parts;

  const header =
    JSON.parse(
      base64urlDecode(
        headerPart
      ).toString('utf8')
    );

  if (header.alg !== 'HS256') {
    const err =
      new Error('unsupported_zaincash_jwt_alg');

    err.code =
      'UNSUPPORTED_ZAINCASH_JWT_ALG';

    throw err;
  }

  const signingInput =
    `${headerPart}.${payloadPart}`;

  const expected =
    crypto
      .createHmac(
        'sha256',
        process.env.ZAINCASH_API_KEY
      )
      .update(signingInput)
      .digest();

  const actual =
    base64urlDecode(
      signaturePart
    );

  if (
    expected.length !== actual.length ||
    !crypto.timingSafeEqual(
      expected,
      actual
    )
  ) {
    const err =
      new Error('invalid_zaincash_signature');

    err.code =
      'INVALID_ZAINCASH_SIGNATURE';

    throw err;
  }

  const payload =
    JSON.parse(
      base64urlDecode(
        payloadPart
      ).toString('utf8')
    );

  if (
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp * 1000 <= Date.now()
  ) {
    const err =
      new Error('expired_zaincash_jwt');

    err.code =
      'EXPIRED_ZAINCASH_JWT';

    throw err;
  }

  return payload;
}

async function getAccessToken() {
  if (!configured()) {
    const err =
      new Error(
        'zaincash_not_configured'
      );

    err.code =
      'ZAINCASH_NOT_CONFIGURED';

    throw err;
  }

  const body =
    new URLSearchParams({
      grant_type:
        'client_credentials',

      client_id:
        process.env
          .ZAINCASH_CLIENT_ID,

      client_secret:
        process.env
          .ZAINCASH_CLIENT_SECRET,

      scope:
        'payment:read payment:write reverse:write'
    });

  const response =
    await fetch(
      `${baseURL()}/oauth2/token`,
      {
        method: 'POST',

        headers: {
          'Content-Type':
            'application/x-www-form-urlencoded'
        },

        body
      }
    );

  const data =
    await response
      .json()
      .catch(() => ({}));

  if (
    !response.ok ||
    !data.access_token
  ) {
    const err =
      new Error(
        'zaincash_oauth_failed'
      );

    err.code =
      'ZAINCASH_OAUTH_FAILED';

    err.status =
      response.status;

    err.gateway =
      data;

    throw err;
  }

  return data.access_token;
}

async function initPayment({
  externalReferenceId,
  orderId,
  amountIQD,
  locale = 'ar',
  customerPhone = null,
  successUrl,
  failureUrl
}) {
  const token =
    await getAccessToken();

  const payload = {
    language:
      locale === 'en'
        ? 'En'
        : 'Ar',

    externalReferenceId,

    orderId,

    serviceType:
      process.env
        .ZAINCASH_SERVICE_TYPE,

    amount: {
      value:
        String(amountIQD),

      currency:
        'IQD'
    },

    redirectUrls: {
      successUrl,
      failureUrl
    }
  };

  if (customerPhone) {
    payload.customer = {
      phone:
        customerPhone
    };
  }

  const response =
    await fetch(
      `${baseURL()}/api/v2/payment-gateway/transaction/init`,
      {
        method: 'POST',

        headers: {
          Authorization:
            `Bearer ${token}`,

          'Content-Type':
            'application/json'
        },

        body:
          JSON.stringify(
            payload
          )
      }
    );

  const data =
    await response
      .json()
      .catch(() => ({}));

  if (!response.ok) {
    const err =
      new Error(
        'zaincash_init_failed'
      );

    err.code =
      'ZAINCASH_INIT_FAILED';

    err.status =
      response.status;

    err.gateway =
      data;

    throw err;
  }

  return data;
}

async function inquiry(transactionId) {
  const token =
    await getAccessToken();

  const response =
    await fetch(
      `${baseURL()}/api/v2/payment-gateway/transaction/inquiry/${encodeURIComponent(transactionId)}`,
      {
        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await response
      .json()
      .catch(() => ({}));

  if (!response.ok) {
    const err =
      new Error(
        'zaincash_inquiry_failed'
      );

    err.code =
      'ZAINCASH_INQUIRY_FAILED';

    err.status =
      response.status;

    err.gateway =
      data;

    throw err;
  }

  return data;
}

module.exports = {
  configured,
  baseURL,
  verifyJWT,
  initPayment,
  inquiry
};
