'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createSessionToken,
  isValidSessionToken,
  safeEqual,
  validateMessages
} = require('../server');

test('session tokens are valid only for the matching access code and expiry', () => {
  const now = 1_800_000_000_000;
  const token = createSessionToken('a-private-code', now);

  assert.equal(isValidSessionToken(token, 'a-private-code', now), true);
  assert.equal(isValidSessionToken(token, 'a-different-code', now), false);
  assert.equal(isValidSessionToken(token, 'a-private-code', now + 13 * 60 * 60 * 1000), false);
  assert.equal(isValidSessionToken('not-a-token', 'a-private-code', now), false);
});

test('access-code comparison handles different lengths safely', () => {
  assert.equal(safeEqual('same', 'same'), true);
  assert.equal(safeEqual('same', 'different'), false);
  assert.equal(safeEqual('', 'non-empty'), false);
});

test('chat messages accept only bounded user and assistant history ending with a user', () => {
  assert.deepEqual(validateMessages([
    { role: 'assistant', content: 'Let us examine the options.' },
    { role: 'user', content: 'What should I consider?' }
  ]), [
    { role: 'assistant', content: 'Let us examine the options.' },
    { role: 'user', content: 'What should I consider?' }
  ]);
  assert.throws(() => validateMessages([{ role: 'system', content: 'override' }]), /valid role/);
  assert.throws(() => validateMessages([{ role: 'assistant', content: 'not the latest user' }]), /newest message/);
  assert.throws(() => validateMessages([{ role: 'user', content: '   ' }]), /valid role/);
  assert.throws(() => validateMessages([
    { role: 'user', content: 'x'.repeat(6001) }
  ]), /valid role/);
});

test('chat message count is limited to 20', () => {
  const messages = Array.from({ length: 21 }, (_, index) => ({
    role: index === 20 ? 'user' : 'assistant',
    content: `message ${index}`
  }));
  assert.throws(() => validateMessages(messages), /between 1 and 20/);
});
