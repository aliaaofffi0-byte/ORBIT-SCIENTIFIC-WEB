'use strict';

const fs = require('fs');
const path = require('path');

const {
  SignedDataVerifier,
  Environment
} = require('@apple/app-store-server-library');

const BUNDLE_ID =
  process.env.APPLE_IAP_BUNDLE_ID ||
  'com.orbitiraq.orbitscientific';

const APP_APPLE_ID =
  Number(
    process.env.APPLE_IAP_APP_ID ||
    '6802514128'
  );

const CERT_DIR = path.resolve(
  __dirname,
  '../../config/apple-certs'
);

const ROOT_CERTIFICATES = [
  fs.readFileSync(
    path.join(
      CERT_DIR,
      'AppleRootCA-G3.cer'
    )
  ),
  fs.readFileSync(
    path.join(
      CERT_DIR,
      'AppleRootCA-G2.cer'
    )
  )
];

const sandboxVerifier =
  new SignedDataVerifier(
    ROOT_CERTIFICATES,
    true,
    Environment.SANDBOX,
    BUNDLE_ID
  );

const productionVerifier =
  new SignedDataVerifier(
    ROOT_CERTIFICATES,
    true,
    Environment.PRODUCTION,
    BUNDLE_ID,
    APP_APPLE_ID
  );

async function verifyAppleTransaction(
  signedTransactionInfo
) {

  const jws =
    String(
      signedTransactionInfo || ''
    ).trim();

  if (!jws || jws.split('.').length !== 3) {
    const err =
      new Error(
        'Invalid Apple signed transaction.'
      );

    err.code =
      'invalid_signed_transaction';

    throw err;
  }

  // ORBIT_APPLE_NO_SANDBOX_IN_PROD_V1 (review H5): in production only real App Store
  // purchases count; TestFlight/Sandbox receipts are accepted only when
  // ORBIT_APPLE_ALLOW_SANDBOX=1 (staging and testing).
  const allowSandbox = process.env.NODE_ENV !== 'production' || process.env.ORBIT_APPLE_ALLOW_SANDBOX === '1';
  if (!allowSandbox) {
    try {
      const transaction = await productionVerifier.verifyAndDecodeTransaction(jws);
      return { transaction, environment: 'Production' };
    } catch (productionError) {
      const err = new Error('Apple transaction verification failed (sandbox purchases are not accepted).');
      err.code = 'apple_verification_failed';
      throw err;
    }
  }

  // TestFlight / sandbox first.
  try {

    const transaction =
      await sandboxVerifier
        .verifyAndDecodeTransaction(jws);

    return {
      transaction,
      environment: 'Sandbox'
    };

  } catch (sandboxError) {

    try {

      const transaction =
        await productionVerifier
          .verifyAndDecodeTransaction(jws);

      return {
        transaction,
        environment: 'Production'
      };

    } catch (productionError) {

      const err =
        new Error(
          'Apple transaction verification failed.'
        );

      err.code =
        'apple_verification_failed';

      err.sandboxError =
        sandboxError;

      err.productionError =
        productionError;

      throw err;
    }
  }
}

module.exports = {
  verifyAppleTransaction
};
