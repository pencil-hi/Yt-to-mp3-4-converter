import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_PENDING_CHALLENGES = 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_REGEX = /^\d{6}$/;

const FALLBACK_HMAC_SECRET = crypto.randomBytes(32);

export interface VerificationChallengeRecord {
  codeHash: Buffer;
  expiresAt: number;
  lastSentAt: number;
  attemptsLeft: number;
}

export interface ChallengeCreationResult {
  ok: true;
  code: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}

export interface ChallengeCreationCooldown {
  ok: false;
  retryAfterSeconds: number;
}

export type VerifyChallengeResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'not_found' | 'expired' | 'invalid_format' | 'wrong_code' | 'too_many_attempts';
      message: string;
      attemptsRemaining?: number;
    };

function getHmacSecret(): Buffer | string {
  const configured = process.env.AUTH_CODE_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : FALLBACK_HMAC_SECRET;
}

export function normalizeEmailAddress(rawEmail: string): string | null {
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !EMAIL_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function hashVerificationCode(
  normalizedEmail: string,
  code: string,
  secret: Buffer | string = getHmacSecret(),
): Buffer {
  return crypto
    .createHmac('sha256', secret)
    .update(`${normalizedEmail}:${code}`)
    .digest();
}

export class EmailVerificationStore {
  private readonly challenges = new Map<string, VerificationChallengeRecord>();
  private readonly secret: Buffer | string;

  constructor(secret: Buffer | string = getHmacSecret()) {
    this.secret = secret;
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.challenges.entries()) {
      if (entry.expiresAt <= now) {
        this.challenges.delete(key);
      }
    }
    if (this.challenges.size > MAX_PENDING_CHALLENGES) {
      const oldest = Array.from(this.challenges.entries())
        .sort((a, b) => a[1].lastSentAt - b[1].lastSentAt)
        .slice(0, this.challenges.size - MAX_PENDING_CHALLENGES);
      for (const [key] of oldest) {
        this.challenges.delete(key);
      }
    }
  }

  issueChallenge(
    normalizedEmail: string,
    now: number = Date.now(),
  ): ChallengeCreationResult | ChallengeCreationCooldown {
    this.pruneExpired(now);

    const existing = this.challenges.get(normalizedEmail);
    if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
      const remainingMs = RESEND_COOLDOWN_MS - (now - existing.lastSentAt);
      return {
        ok: false,
        retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      };
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashVerificationCode(normalizedEmail, code, this.secret);

    this.challenges.set(normalizedEmail, {
      codeHash,
      expiresAt: now + CODE_TTL_MS,
      lastSentAt: now,
      attemptsLeft: MAX_VERIFY_ATTEMPTS,
    });

    return {
      ok: true,
      code,
      expiresInSeconds: Math.floor(CODE_TTL_MS / 1000),
      cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
    };
  }

  deleteChallenge(normalizedEmail: string): void {
    this.challenges.delete(normalizedEmail);
  }

  verifyCode(
    normalizedEmail: string,
    submittedCode: string,
    now: number = Date.now(),
  ): VerifyChallengeResult {
    const trimmedCode = submittedCode.trim();
    if (!CODE_REGEX.test(trimmedCode)) {
      return {
        ok: false,
        reason: 'invalid_format',
        message: 'Enter the 6-digit numeric verification code from your email.',
      };
    }

    const entry = this.challenges.get(normalizedEmail);
    if (!entry) {
      return {
        ok: false,
        reason: 'not_found',
        message: 'No active verification code found for this email. Request a new code.',
      };
    }

    if (entry.expiresAt <= now) {
      this.challenges.delete(normalizedEmail);
      return {
        ok: false,
        reason: 'expired',
        message: 'This verification code has expired. Request a new code.',
      };
    }

    if (entry.attemptsLeft <= 0) {
      this.challenges.delete(normalizedEmail);
      return {
        ok: false,
        reason: 'too_many_attempts',
        message: 'Too many incorrect attempts. Request a new verification code.',
      };
    }

    entry.attemptsLeft -= 1;

    const candidateHash = hashVerificationCode(normalizedEmail, trimmedCode, this.secret);
    const matches =
      candidateHash.length === entry.codeHash.length &&
      crypto.timingSafeEqual(candidateHash, entry.codeHash);

    if (matches) {
      this.challenges.delete(normalizedEmail);
      return { ok: true };
    }

    if (entry.attemptsLeft <= 0) {
      this.challenges.delete(normalizedEmail);
      return {
        ok: false,
        reason: 'too_many_attempts',
        message: 'Too many incorrect attempts. Request a new verification code.',
        attemptsRemaining: 0,
      };
    }

    return {
      ok: false,
      reason: 'wrong_code',
      message: `Incorrect verification code. ${entry.attemptsLeft} ${entry.attemptsLeft === 1 ? 'attempt' : 'attempts'} remaining.`,
      attemptsRemaining: entry.attemptsLeft,
    };
  }
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendVerificationCodeEmail(params: {
  toEmail: string;
  displayName: string;
  code: string;
}): Promise<void> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const rawPort = Number.parseInt(process.env.SMTP_PORT?.trim() || '587', 10);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 587;
  const fromAddress = sanitizeHeaderText(
    process.env.SMTP_FROM?.trim() || user || 'no-reply@example.com',
  );

  if (!host || !user || !pass) {
    throw new Error('SMTP delivery is not configured.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });

  const safeName = sanitizeHeaderText(params.displayName || 'there').slice(0, 80);

  await transporter.sendMail({
    from: `Youtube to MP4 Converter <${fromAddress}>`,
    to: params.toEmail,
    subject: `${params.code} is your Youtube to MP4 Converter verification code`,
    text: `Hi ${safeName},\n\nYour verification code for Youtube to MP4 Converter is: ${params.code}\n\nEnter this 6-digit code in the Sign Up window to finish creating your account. This code expires in 10 minutes.\n\nIf you did not request this code, you can ignore this email.`,
  });
}

export const emailVerificationStore = new EmailVerificationStore();
