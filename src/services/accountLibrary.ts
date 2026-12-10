import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ConversionJobState } from '../types/converter';
import {
  normalizeAccountProfilePayload,
  normalizeSavedConversionPayload,
  type SavedConversionRecord,
} from '../utils/conversionSync';
import { isValidQualityPreset } from '../utils/youtube';

export async function ensureUserAccountDoc(user: User): Promise<void> {
  const docPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const profile = normalizeAccountProfilePayload({
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
  });

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existing = snap.data();
    if (
      existing.displayName !== profile.displayName ||
      existing.email !== profile.email
    ) {
      await updateDoc(ref, {
        displayName: profile.displayName,
        email: profile.email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function saveUserConversion(
  user: User,
  job: ConversionJobState,
): Promise<void> {
  const normalized = normalizeSavedConversionPayload({
    ownerId: user.uid,
    videoId: job.videoId,
    title: job.title,
    author: job.author,
    thumbnailUrl: job.thumbnailUrl,
    durationSeconds: job.durationSeconds,
    quality: job.quality,
    fileSizeBytes: job.fileSizeBytes ?? 0,
    filename: job.filename,
    lastJobId: job.jobId,
  });

  const docPath = `users/${user.uid}/conversions/${normalized.id}`;
  const ref = doc(db, 'users', user.uid, 'conversions', normalized.id);

  try {
    await ensureUserAccountDoc(user);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...normalized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: normalized.title,
        author: normalized.author,
        thumbnailUrl: normalized.thumbnailUrl,
        durationSeconds: normalized.durationSeconds,
        fileSizeBytes: normalized.fileSizeBytes,
        filename: normalized.filename,
        lastJobId: normalized.lastJobId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteUserConversion(
  uid: string,
  conversionId: string,
): Promise<void> {
  const docPath = `users/${uid}/conversions/${conversionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'conversions', conversionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeUserConversions(
  uid: string,
  onItems: (items: SavedConversionRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const colPath = `users/${uid}/conversions`;
  const q = query(
    collection(db, 'users', uid, 'conversions'),
    where('ownerId', '==', uid),
    limit(50),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records: SavedConversionRecord[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        if (
          typeof data.id !== 'string' ||
          typeof data.ownerId !== 'string' ||
          typeof data.videoId !== 'string' ||
          typeof data.canonicalUrl !== 'string' ||
          typeof data.title !== 'string' ||
          typeof data.author !== 'string' ||
          typeof data.thumbnailUrl !== 'string' ||
          typeof data.durationSeconds !== 'number' ||
          !isValidQualityPreset(data.quality) ||
          typeof data.fileSizeBytes !== 'number' ||
          typeof data.filename !== 'string' ||
          typeof data.lastJobId !== 'string'
        ) {
          continue;
        }
        const createdAtMs =
          data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedAtMs =
          data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();

        records.push({
          id: data.id,
          ownerId: data.ownerId,
          videoId: data.videoId,
          canonicalUrl: data.canonicalUrl,
          title: data.title,
          author: data.author,
          thumbnailUrl: data.thumbnailUrl,
          durationSeconds: data.durationSeconds,
          quality: data.quality,
          fileSizeBytes: data.fileSizeBytes,
          filename: data.filename,
          lastJobId: data.lastJobId,
          createdAtMs,
          updatedAtMs,
        });
      }

      records.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onItems(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}
