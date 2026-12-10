import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EmailVerificationStore,
  normalizeEmailAddress,
} from './emailVerification';

test('normalizeEmailAddress normalizes valid emails and rejects invalid ones', () => {
  assert.equal(normalizeEmailAddress('  Alex@Example.COM '), 'alex@example.com');
  assert.equal(normalizeEmailAddress('bad-email'), null);
  assert.equal(normalizeEmailAddress(''), null);
});

test('EmailVerificationStore issues 6-digit code, validates it, and consumes single-use challenge', () => {
  const store = new EmailVerificationStore('unit-test-secret-value');
  const now = 1_700_000_000_000;

  const issued = store.issueChallenge('alex@example.com', now);
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  assert.match(issued.code, /^\d{6}$/);

  const verified = store.verifyCode('alex@example.com', issued.code, now + 1000);
  assert.deepEqual(verified, { ok: true });

  // Single-use: second verification of same code must fail
  const replay = store.verifyCode('alex@example.com', issued.code, now + 2000);
  assert.equal(replay.ok, false);
  if (!replay.ok) {
    assert.equal(replay.reason, 'not_found');
  }
});

test('EmailVerificationStore enforces resend cooldown, expiry, and max attempts', () => {
  const store = new EmailVerificationStore('unit-test-secret-value');
  const now = 1_700_000_000_000;

  const first = store.issueChallenge('user@example.com', now);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  const cooldown = store.issueChallenge('user@example.com', now + 5000);
  assert.equal(cooldown.ok, false);
  if (!cooldown.ok) {
    assert.ok(cooldown.retryAfterSeconds >= 25);
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const wrong = store.verifyCode('user@example.com', '000000', now + 6000 + attempt);
    assert.equal(wrong.ok, false);
    if (!wrong.ok) {
      assert.equal(wrong.reason, 'wrong_code');
    }
  }

  const fifthWrong = store.verifyCode('user@example.com', '000000', now + 7000);
  assert.equal(fifthWrong.ok, false);
  if (!fifthWrong.ok) {
    assert.equal(fifthWrong.reason, 'too_many_attempts');
  }

  // Subsequent attempt with real code after lockout must fail
  const afterLockout = store.verifyCode('user@example.com', first.code, now + 8000);
  assert.equal(afterLockout.ok, false);

  // Expiry check
  const fresh = store.issueChallenge('expiring@example.com', now);
  assert.equal(fresh.ok, true);
  if (!fresh.ok) return;
  const expired = store.verifyCode('expiring@example.com', fresh.code, now + 11 * 60 * 1000);
  assert.equal(expired.ok, false);
  if (!expired.ok) {
    assert.equal(expired.reason, 'expired');
  }
});
