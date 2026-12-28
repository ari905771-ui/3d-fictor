# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
- Every document in `/users/{userId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`, with `data.uid == userId`. No public or cross-user reads are permitted because `email` is stored on the profile.
- Every document in `/studioPresets/{presetId}` belongs strictly to `data.ownerId == request.auth.uid`, with verified email (`request.auth.token.email_verified == true`), bounded string lengths, native maps (`boneOverrides`, `bonePosOverrides`) capped at `<= 40` keys, and bounded `activeAddons` list (`<= 6` allowlisted add-on IDs).
- `ownerId`, `uid`, and `createdAt` are immutable once created (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
- Timestamps (`createdAt` on create, `updatedAt` on create & update) must strictly equal `request.time`.
- Queries (`list`) on `/studioPresets` enforce `resource.data.ownerId == request.auth.uid`. Blanket `list` on `/users` is denied.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/u1` or `/studioPresets/p1`.
2. Unverified email user creating `/studioPresets/p1` (`email_verified: false`).
3. Identity spoofing: `u1` creating `/studioPresets/p1` with `ownerId: "u2"`.
4. Shadow/ghost field injection: creating `/studioPresets/p1` with extra key `isAdmin: true` or `role: "superadmin"`.
5. Path ID poisoning: creating `/studioPresets/bad$id!` or `> 128` chars ID.
6. Value poisoning: creating `/studioPresets/p1` with `name` > 64 chars or empty `""`.
7. Type/enum poisoning: setting `pose: "hacked"` or `animSpeed: 999`.
8. Timestamp spoofing: sending client `createdAt` or `updatedAt` not equal to `request.time`.
9. Cross-user read: `u2` calling `get` on `u1`'s `/users/u1` or `/studioPresets/p1`.
10. Blanket query scrape: `u2` listing `/studioPresets` without `where('ownerId', '==', 'u2')`, or listing `/users`.
11. Owner/createdAt tampering on update: `u1` trying to mutate `ownerId` or `createdAt`, or update unlisted fields.
12. Unbounded list/map DoS: sending `activeAddons` with 7 items or invalid add-on string, or `boneOverrides` with > 40 entries.
