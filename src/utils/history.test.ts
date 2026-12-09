import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStoredHistory, removeHistoryItem, upsertHistoryItem } from './history';
import type { HistoryItem } from '../types/converter';

const sampleItem: HistoryItem = {
  jobId: '11111111-1111-1111-1111-111111111111',
  videoId: 'jNQXAC9IVRw',
  canonicalUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
  title: 'Me at the zoo',
  author: 'jawed',
  thumbnailUrl: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg',
  durationSeconds: 19,
  quality: '720',
  fileSizeBytes: 735602,
  filename: 'Me at the zoo (720p).mp4',
  completedAt: 1733780000000,
};

test('parseStoredHistory validates JSON and discards malformed entries', () => {
  assert.deepEqual(parseStoredHistory(null), []);
  assert.deepEqual(parseStoredHistory('{invalid'), []);
  assert.deepEqual(parseStoredHistory(JSON.stringify([{ bad: true }])), []);
  assert.deepEqual(parseStoredHistory(JSON.stringify([sampleItem])), [sampleItem]);
});

test('upsertHistoryItem deduplicates same video+quality and prepends newest', () => {
  const updated = { ...sampleItem, jobId: '22222222-2222-2222-2222-222222222222', completedAt: 1733780100000 };
  const other = { ...sampleItem, jobId: '33333333-3333-3333-3333-333333333333', quality: '360' as const };

  const list = upsertHistoryItem([other, sampleItem], updated);
  assert.equal(list.length, 2);
  assert.equal(list[0].jobId, updated.jobId);
  assert.equal(list[1].jobId, other.jobId);
});

test('removeHistoryItem removes matching jobId only', () => {
  const other = { ...sampleItem, jobId: '33333333-3333-3333-3333-333333333333' };
  const result = removeHistoryItem([sampleItem, other], sampleItem.jobId);
  assert.equal(result.length, 1);
  assert.equal(result[0].jobId, other.jobId);
});
