import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  cancelConversionJob,
  cleanupExpiredJobs,
  ensureJobsDir,
  fetchVideoMetadata,
  getConversionJob,
  serializeJob,
  startConversionJob,
} from './server/converter.ts';
import {
  emailVerificationStore,
  isSmtpConfigured,
  normalizeEmailAddress,
  sendVerificationCodeEmail,
} from './server/emailVerification.ts';
import { extractYouTubeVideoId, isValidQualityPreset } from './src/utils/youtube.ts';

const PORT = 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

async function startServer() {
  await ensureJobsDir();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/video-info', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const videoId = extractYouTubeVideoId(rawUrl);

    if (!videoId) {
      res.status(400).json({
        error: 'Please enter a valid YouTube link (youtube.com/watch?v=..., youtu.be/..., or youtube.com/shorts/...).',
      });
      return;
    }

    const cookieHeader =
      typeof req.headers['x-youtube-cookies'] === 'string'
        ? req.headers['x-youtube-cookies']
        : undefined;

    try {
      const metadata = await fetchVideoMetadata(videoId, cookieHeader);
      res.json(metadata);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to inspect YouTube video metadata.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/convert', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawUrl = typeof body.url === 'string' ? body.url : '';
    const quality = body.quality;

    const videoId = extractYouTubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({
        error: 'Please enter a valid YouTube link before starting conversion.',
      });
      return;
    }

    if (!isValidQualityPreset(quality)) {
      res.status(400).json({
        error: 'Selected MP4 quality must be one of 1080, 720, 480, or 360.',
      });
      return;
    }

    const cookieHeader =
      typeof req.headers['x-youtube-cookies'] === 'string'
        ? req.headers['x-youtube-cookies']
        : undefined;

    const job = await startConversionJob({
      videoId,
      quality,
      title: typeof body.title === 'string' ? body.title.slice(0, 200) : undefined,
      author: typeof body.author === 'string' ? body.author.slice(0, 120) : undefined,
      thumbnailUrl:
        typeof body.thumbnailUrl === 'string' &&
        /^https:\/\/i[0-9]*\.ytimg\.com\//i.test(body.thumbnailUrl)
          ? body.thumbnailUrl
          : undefined,
      durationSeconds:
        typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
          ? body.durationSeconds
          : undefined,
      cookieHeader,
    });

    res.status(202).json(serializeJob(job));
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = getConversionJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Conversion job not found or expired.' });
      return;
    }
    res.json(serializeJob(job));
  });

  app.delete('/api/jobs/:jobId', async (req, res) => {
    const cancelled = await cancelConversionJob(req.params.jobId);
    if (!cancelled) {
      res.status(404).json({ error: 'Conversion job not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/download/:jobId', async (req, res) => {
    const job = getConversionJob(req.params.jobId);
    if (!job || job.status !== 'completed') {
      res.status(404).json({ error: 'Converted MP4 file is not ready or has expired.' });
      return;
    }

    try {
      const stat = await fsp.stat(job.outputPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${job.filename}"`);
      res.setHeader('Cache-Control', 'no-store');

      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }

      const stream = fs.createReadStream(job.outputPath);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to read MP4 file.' });
        }
      });
      stream.pipe(res);
    } catch {
      res.status(404).json({ error: 'MP4 file could not be located on disk.' });
    }
  });

  app.post('/api/auth/send-verification-code', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const normalizedEmail = normalizeEmailAddress(rawEmail);

    if (!normalizedEmail) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    if (!isSmtpConfigured()) {
      res.status(503).json({
        error:
          'Email code delivery requires SMTP credentials on the server (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in Secrets). You can also use Continue with Google.',
        smtpConfigured: false,
      });
      return;
    }

    const issued = emailVerificationStore.issueChallenge(normalizedEmail);
    if (!issued.ok) {
      res.status(429).json({
        error: `Please wait ${issued.retryAfterSeconds}s before requesting another verification code.`,
        retryAfterSeconds: issued.retryAfterSeconds,
      });
      return;
    }

    try {
      await sendVerificationCodeEmail({
        toEmail: normalizedEmail,
        displayName,
        code: issued.code,
      });
      res.json({
        ok: true,
        expiresInSeconds: issued.expiresInSeconds,
        cooldownSeconds: issued.cooldownSeconds,
      });
    } catch {
      emailVerificationStore.deleteChallenge(normalizedEmail);
      res.status(502).json({
        error: 'Could not send the verification email. Check your SMTP settings and email address.',
      });
    }
  });

  app.post('/api/auth/verify-email-code', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const normalizedEmail = normalizeEmailAddress(rawEmail);

    if (!normalizedEmail) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const result = emailVerificationStore.verifyCode(normalizedEmail, code);
    if (!result.ok) {
      res.status(400).json({
        error: result.message,
        reason: result.reason,
        attemptsRemaining: result.attemptsRemaining,
      });
      return;
    }

    res.json({ ok: true });
  });

  // Periodic cleanup of expired conversion jobs
  const cleanupTimer = setInterval(() => {
    void cleanupExpiredJobs();
  }, 5 * 60 * 1000);
  cleanupTimer.unref();

  const httpServer = http.createServer(app);

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR);
  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const code = transformed.code.replace(
          /transport\.connect\(createHMRHandler\(handleMessage\)\);?/g,
          '/* HMR WebSocket disabled */',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(code);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Youtube to MP4 Converter server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
