import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_KNOWN_ERRORS,
  diagnoseError,
} from '../../src/client/utils/errorTroubleshooter.js';

test('diagnoseError identifies TLS, network, timeout, and gRPC errors with fix steps', () => {
  const localCa = diagnoseError('fetch failed (UNABLE_TO_GET_ISSUER_CERT_LOCALLY: unable to get local issuer certificate)');
  assert.ok(localCa);
  assert.equal(localCa.id, 'local-issuer-cert');
  assert.ok(localCa.fixes.some((f) => f.includes('Verify SSL')));

  const selfSigned = diagnoseError('DEPTH_ZERO_SELF_SIGNED_CERT');
  assert.equal(selfSigned?.id, 'self-signed-cert');

  const refused = diagnoseError('connect ECONNREFUSED 127.0.0.1:4000');
  assert.equal(refused?.id, 'conn-refused');

  const timeout = diagnoseError('UND_ERR_CONNECT_TIMEOUT');
  assert.equal(timeout?.id, 'timeout');

  const grpc = diagnoseError('14 UNAVAILABLE: No connection established');
  assert.equal(grpc?.id, 'grpc-unavailable');

  assert.equal(diagnoseError('some completely unknown custom error'), null);
  assert.ok(ALL_KNOWN_ERRORS.length >= 10);
});
