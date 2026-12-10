export type AuthMode = 'login' | 'signup';

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogInInput(input: {
  email: string;
  password: string;
}): string | null {
  const email = input.email.trim();
  if (!email) {
    return 'Enter your email address.';
  }
  if (!BASIC_EMAIL_REGEX.test(email) || email.length > 254) {
    return 'Enter a valid email address.';
  }
  if (!input.password) {
    return 'Enter your password.';
  }
  return null;
}

export function validateSignUpInput(input: {
  displayName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  const name = input.displayName.trim();
  if (name.length < 2) {
    return 'Enter your name (at least 2 characters).';
  }
  if (name.length > 120) {
    return 'Name must be 120 characters or fewer.';
  }

  const email = input.email.trim();
  if (!email) {
    return 'Enter your email address.';
  }
  if (!BASIC_EMAIL_REGEX.test(email) || email.length > 254) {
    return 'Enter a valid email address.';
  }

  if (input.password.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  if (input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }

  return null;
}

export function validateVerificationCodeInput(code: string): string | null {
  const digits = code.trim();
  if (!digits) {
    return 'Enter the 6-digit verification code sent to your email.';
  }
  if (!/^\d{6}$/.test(digits)) {
    return 'Verification code must be 6 digits.';
  }
  return null;
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Log In instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 6 characters).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Check your details and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-up is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Email/Password). You can use Continue with Google right away.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Try again.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Unable to complete authentication. Please try again.';
  }
}
