import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFirebaseAuthError,
  validateLogInInput,
  validateSignUpInput,
  validateVerificationCodeInput,
} from './authForm';

test('validateLogInInput enforces valid email and non-empty password', () => {
  assert.equal(validateLogInInput({ email: '', password: 'secret' }), 'Enter your email address.');
  assert.equal(validateLogInInput({ email: 'not-an-email', password: 'secret' }), 'Enter a valid email address.');
  assert.equal(validateLogInInput({ email: 'alex@example.com', password: '' }), 'Enter your password.');
  assert.equal(validateLogInInput({ email: 'alex@example.com', password: 'secret' }), null);
});

test('validateSignUpInput checks name, email, password length, and confirmation', () => {
  assert.equal(
    validateSignUpInput({
      displayName: 'A',
      email: 'alex@example.com',
      password: 'password1',
      confirmPassword: 'password1',
    }),
    'Enter your name (at least 2 characters).',
  );
  assert.equal(
    validateSignUpInput({
      displayName: 'Alex Mercer',
      email: 'alex@example.com',
      password: '123',
      confirmPassword: '123',
    }),
    'Password must be at least 6 characters long.',
  );
  assert.equal(
    validateSignUpInput({
      displayName: 'Alex Mercer',
      email: 'alex@example.com',
      password: 'password1',
      confirmPassword: 'password2',
    }),
    'Passwords do not match.',
  );
  assert.equal(
    validateSignUpInput({
      displayName: 'Alex Mercer',
      email: 'alex@example.com',
      password: 'password1',
      confirmPassword: 'password1',
    }),
    null,
  );
});

test('validateVerificationCodeInput requires exactly 6 digits', () => {
  assert.equal(
    validateVerificationCodeInput(''),
    'Enter the 6-digit verification code sent to your email.',
  );
  assert.equal(validateVerificationCodeInput('12345'), 'Verification code must be 6 digits.');
  assert.equal(validateVerificationCodeInput('12ab56'), 'Verification code must be 6 digits.');
  assert.equal(validateVerificationCodeInput(' 482913 '), null);
});

test('formatFirebaseAuthError returns friendly messages for common Firebase Auth codes', () => {
  assert.match(
    formatFirebaseAuthError({ code: 'auth/email-already-in-use' }),
    /Switch to Log In/i,
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }),
    /Email\/password sign-up is not enabled/i,
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/invalid-credential' }),
    /Incorrect email or password/i,
  );
});
