# Firestore Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Admin Authority**: Only verified users (`request.auth.token.email_verified == true`) whose email matches the bootstrapped owner email (`imranmani77988h@gmail.com`) or whose UID exists in `/admins/{uid}` may read or write draft collections (`/settings/*`, `/categories/*`, `/items/*`, `/media/*`, `/backups/*`, `/admins/*`) or publish to `/published/*`, `/published_categories/*`, `/published_items/*`.
2. **Public Menu Read-Only**: Unauthenticated customers and non-admin users may ONLY read `/published/restaurant`, `/published/homepage`, `/published/config`, `/published_categories/*`, `/published_items/*`, and `/test/connection` (connectivity check). They can NEVER write, update, or delete any document in any collection.
3. **Draft & Backup Isolation**: Unauthenticated customers and non-admin users can NEVER read `/settings/*`, `/categories/*`, `/items/*`, `/media/*`, `/backups/*`, or `/admins/*`.
4. **Menu Item Parent Integrity**: Every item created or updated in `/items/{itemId}` or `/published_items/{itemId}` must reference a valid `categoryId` matching `^[a-zA-Z0-9_-]+$` (and for `/items/{itemId}` creation/update, the parent category must exist in `/categories`).
5. **Immutable Creation Metadata**: `id`, `uploadedBy` / `createdByUid`, and `createdAt` must match the document ID / `request.auth.uid` / `request.time` (or preserved published snapshot timestamp) and cannot be mutated to arbitrary values on update.
6. **Strict Schema & Volumetric Caps**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)`, strict `.size()` limits on all strings and bounded arrays (`cards <= 12`, `labels <= 8`, `dietary <= 6`, `allergens <= 10`, `variations <= 12`, `addons <= 15`), and path variable validation via `isValidId()`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write to Published Menu**: Unauthenticated `setDoc(/published_items/hack1, {...})` -> `PERMISSION_DENIED`.
2. **Non-Admin Customer Reading Draft Items or Backups**: Signed-in non-admin user `getDocs(/items)` or `getDocs(/backups)` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoofing Admin**: Token with `email: "imranmani77988h@gmail.com"` and `email_verified: false` writing `/categories/cat1` -> `PERMISSION_DENIED`.
4. **Privilege Escalation (Self-Adding to `/admins`)**: Non-admin authenticated user writing `/admins/{theirUid}` with `{ role: "owner" }` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Admin sending `{ ...validCategory, isSystemBypass: true }` to `/categories/cat1` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Admin writing `/items/` with a 200-char or `/` or `$` containing ID -> `PERMISSION_DENIED`.
7. **Denial-of-Wallet Oversized String**: Admin sending a 10,000-char `name` on `/categories/cat1` -> `PERMISSION_DENIED`.
8. **Unbounded Array Injection**: Admin sending 50 `labels` on `/items/item1` -> `PERMISSION_DENIED`.
9. **Negative Price Corruption**: Admin sending `{ price: -500 }` on `/items/item1` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Admin updating `createdAt` on an existing `/items/item1` -> `PERMISSION_DENIED`.
11. **Media Ownership Spoofing**: Admin writing `/media/m1` with `uploadedBy` != `request.auth.uid` -> `PERMISSION_DENIED`.
12. **Public User Modifying Published Homepage or Config**: Signed-in customer updating `/published/homepage` or `/published/config` -> `PERMISSION_DENIED`.
