import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyToolStateSnapshot,
  decodeToolStateFromBase64,
  encodeToolStateToBase64,
  getToolState,
  getToolStateSnapshot,
  setToolState,
} from '../../src/client/state/toolStateStore.js';

test('toolStateStore persists state across navigation and round-trips Base64 URL sharing', () => {
  setToolState('diff', 'mode', 'json');
  setToolState('diff', 'left', '{"hello":"world","count":42}');
  setToolState('diff', 'right', '{"hello":"devforge","count":42}');

  const snap = getToolStateSnapshot('diff');
  assert.equal(snap.mode, 'json');
  assert.equal(snap.left, '{"hello":"world","count":42}');

  const encoded = encodeToolStateToBase64(snap);
  assert.ok(encoded.length > 0);

  const decoded = decodeToolStateFromBase64(encoded);
  assert.ok(decoded);
  assert.equal(decoded.mode, 'json');
  assert.equal(decoded.right, '{"hello":"devforge","count":42}');

  // Simulate another user hydrating from URL
  setToolState('diff', 'left', '');
  applyToolStateSnapshot('diff', decoded);
  assert.equal(getToolState('diff', 'left', ''), '{"hello":"world","count":42}');
});
