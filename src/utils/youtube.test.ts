import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  buildCanonicalYouTubeUrl,
  formatDuration,
  formatBytes,
  sanitizeDownloadFilename,
  isValidQualityPreset,
} from './youtube';

test('extractYouTubeVideoId handles standard watch, short, shorts, live, and embed URLs', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/jNQXAC9IVRw?si=abc123'), 'jNQXAC9IVRw');
  assert.equal(extractYouTubeVideoId('https://m.youtube.com/watch?v=jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(extractYouTubeVideoId('https://youtube.com/shorts/aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/embed/jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/live/jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(extractYouTubeVideoId('youtube.com/watch?v=jNQXAC9IVRw'), 'jNQXAC9IVRw');
});

test('extractYouTubeVideoId rejects non-YouTube URLs, local hosts, unsafe schemes, and invalid IDs', () => {
  assert.equal(extractYouTubeVideoId(''), null);
  assert.equal(extractYouTubeVideoId('   '), null);
  assert.equal(extractYouTubeVideoId('https://example.com/watch?v=jNQXAC9IVRw'), null);
  assert.equal(extractYouTubeVideoId('http://localhost:3000/watch?v=jNQXAC9IVRw'), null);
  assert.equal(extractYouTubeVideoId('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeVideoId('https://youtube.com/watch?v=too_short'), null);
  assert.equal(extractYouTubeVideoId('https://evil-youtube.com/watch?v=jNQXAC9IVRw'), null);
});

test('buildCanonicalYouTubeUrl enforces strict 11-char ID format', () => {
  assert.equal(buildCanonicalYouTubeUrl('jNQXAC9IVRw'), 'https://www.youtube.com/watch?v=jNQXAC9IVRw');
  assert.throws(() => buildCanonicalYouTubeUrl('../etc/passwd'));
});

test('formatDuration formats seconds into mm:ss and hh:mm:ss', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(19), '0:19');
  assert.equal(formatDuration(245), '4:05');
  assert.equal(formatDuration(3723), '1:02:03');
  assert.equal(formatDuration(-5), '0:00');
});

test('formatBytes formats byte sizes cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(629172), '614 KB');
  assert.equal(formatBytes(15728640), '15.0 MB');
  assert.equal(formatBytes(1572864000), '1.46 GB');
});

test('sanitizeDownloadFilename strips unsafe path and header characters', () => {
  assert.equal(
    sanitizeDownloadFilename('Me at the zoo', '720'),
    'Me at the zoo (720p).mp4',
  );
  assert.equal(
    sanitizeDownloadFilename('../../evil\r\nContent-Type: text/html', '1080'),
    'evil Content-Type text html (1080p).mp4',
  );
  assert.equal(
    sanitizeDownloadFilename('   ???   ', '480'),
    'youtube-video (480p).mp4',
  );
});

test('isValidQualityPreset validates allowlisted presets only', () => {
  assert.equal(isValidQualityPreset('1080'), true);
  assert.equal(isValidQualityPreset('720'), true);
  assert.equal(isValidQualityPreset('480'), true);
  assert.equal(isValidQualityPreset('360'), true);
  assert.equal(isValidQualityPreset('4k'), false);
  assert.equal(isValidQualityPreset('720; rm -rf /'), false);
});
