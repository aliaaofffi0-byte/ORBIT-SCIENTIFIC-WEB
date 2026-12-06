function provider() {
  return String(
    process.env.CARD_GATEWAY_PROVIDER || ''
  ).trim().toLowerCase();
}

function configured() {
  return !!(
    provider() &&
    process.env.CARD_GATEWAY_MERCHANT_ID &&
    process.env.CARD_GATEWAY_API_KEY
  );
}

function assertConfigured() {
  if (!configured()) {
    const err = new Error(
      'card_gateway_not_configured'
    );
    err.code =
      'CARD_GATEWAY_NOT_CONFIGURED';
    throw err;
  }
}

async function createHostedCheckout({
  reference,
  amountCents,
  currency,
  customer,
  recurring = false,
  successUrl,
  failureUrl
}) {
  assertConfigured();

  /*
    Provider-specific implementation intentionally
    disabled until real merchant credentials and
    official gateway are selected.

    IMPORTANT:
    Orbit must receive only:
      - hosted checkout URL
      - payment token/reference
      - masked brand/last4
      - transaction IDs

    Orbit must NEVER receive/store raw PAN or CVV.
  */

  const err = new Error(
    'card_provider_adapter_required'
  );

  err.code =
    'CARD_PROVIDER_ADAPTER_REQUIRED';

  err.provider = provider();

  throw err;
}

async function chargeSavedToken({
  tokenReference,
  amountCents,
  currency,
  reference
}) {
  assertConfigured();

  if (!tokenReference) {
    const err =
      new Error('payment_token_missing');

    err.code = 'PAYMENT_TOKEN_MISSING';

    throw err;
  }

  const err = new Error(
    'card_provider_adapter_required'
  );

  err.code =
    'CARD_PROVIDER_ADAPTER_REQUIRED';

  err.provider = provider();

  throw err;
}

module.exports = {
  provider,
  configured,
  createHostedCheckout,
  chargeSavedToken
};
