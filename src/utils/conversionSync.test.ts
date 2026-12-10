import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversionDocId,
  normalizeAccountProfilePayload,
  normalizeSavedConversionPayload,
} from './conversionSync';

test('buildConversionDocId produces deterministic safe Firestore ID', () => {
  assert.equal(buildConversionDocId('jNQXAC9IVRw', '720'), 'jNQXAC9IVRw_720');
  assert.throws(() => buildConversionDocId('../bad', '720'));
});

test('normalizeAccountProfilePayload enforces email and displayName limits', () => {
  const profile = normalizeAccountProfilePayload({
    uid: 'user_abc123',
    displayName: '   ',
    email: 'hudson@example.com',
  });
  assert.equal(profile.uid, 'user_abc123');
  assert.equal(profile.displayName, 'hudson');
  assert.equal(profile.email, 'hudson@example.com');

  assert.throws(() =>
    normalizeAccountProfilePayload({ uid: 'user_1', displayName: 'A', email: '' }),
  );
});

test('normalizeSavedConversionPayload enforces schema bounds and thumbnail fallback', () => {
  const payload = normalizeSavedConversionPayload({
    ownerId: 'user_abc123',
    videoId: 'jNQXAC9IVRw',
    title: 'A'.repeat(250),
    author: 'jawed',
    thumbnailUrl: 'https://evil.example.com/bad.jpg',
    durationSeconds: 19.8,
    quality: '720',
    fileSizeBytes: 735602,
    filename: 'Me at the zoo (720p).mp4',
    lastJobId: '40362ea9-e437-47d9-90ab-269f4ecaadde',
  });

  assert.equal(payload.id, 'jNQXAC9IVRw_720');
  assert.equal(payload.title.length, 200);
  assert.equal(payload.durationSeconds, 19);
  assert.equal(payload.thumbnailUrl, 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg');
  assert.equal(payload.canonicalUrl, 'https://www.youtube.com/watch?v=jNQXAC9IVRw');
});
