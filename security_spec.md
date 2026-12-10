# Security Specification — FramePull Firestore Rules

## 1. Data Invariants

1. **Identity Isolation (PII Protection)**: Every `/users/{userId}` document contains the user's email and display name and may only be read, created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Master Gate Ownership**: Every `/users/{userId}/conversions/{conversionId}` document requires the parent `/users/{userId}` document to exist, requires `request.auth.uid == userId`, and requires `ownerId == request.auth.uid`.
3. **Strict Schema & Size Bounds**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, strict string `.size()` bounds, regex checks on IDs/URLs/UUIDs, and integer bounds on `durationSeconds` and `fileSizeBytes`.
4. **Immutable Ownership & Temporal Integrity**: `uid`, `ownerId`, `videoId`, `canonicalUrl`, `quality`, and `createdAt` cannot be altered after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Secure List Queries**: `list` on `/users/{userId}/conversions` enforces `resource.data.ownerId == request.auth.uid` directly in the rule.

## 2. Dirty Dozen Attack Payloads (All Must Yield PERMISSION_DENIED)

1. Unauthenticated read of `/users/uid_1/conversions/conv_1`.
2. Cross-user read of `/users/uid_2/conversions/conv_1` while signed in as `uid_1`.
3. Unverified-email user (`email_verified: false`) writing `/users/uid_1`.
4. Spoofed `ownerId` (`ownerId: "uid_2"`) when creating `/users/uid_1/conversions/jNQXAC9IVRw_720`.
5. Shadow/ghost field injection (`isAdmin: true`) on `/users/uid_1` or `/users/uid_1/conversions/...`.
6. Oversized `title` (> 200 chars) or oversized `conversionId` (> 128 chars) resource-poisoning payload.
7. Invalid `quality` (`"4k"` or `"720; rm -rf"`) outside `['1080', '720', '480', '360']`.
8. Non-YouTube `canonicalUrl` (`https://evil.com/watch?v=jNQXAC9IVRw`) or non-`i.ytimg.com` `thumbnailUrl`.
9. Client-forged `createdAt` or `updatedAt` timestamp not equal to `request.time`.
10. Orphaned conversion write under `/users/uid_1/conversions/...` when parent `/users/uid_1` does not exist.
11. Mutating immutable `ownerId`, `videoId`, `quality`, or `createdAt` during an update.
12. Listing `/users/uid_2/conversions` as `uid_1` or listing `/users` root collection.
