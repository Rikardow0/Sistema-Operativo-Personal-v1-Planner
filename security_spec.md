# S.O.P. V6 — Security Specification & Dirty Dozen Payloads

## 1. Data Invariants
1. **Identity Isolation (PII Gate):** `/users/{userId}` contains `email` and personal metadata; only the authenticated, email-verified user whose `request.auth.uid == userId` may `get`, `create`, `update`, or `delete` their document. `allow list` is denied (`false`) so user directories cannot be enumerated.
2. **Master Gate (Relational Sync):** `/users/{userId}/sop/{docId}` requires `docId == 'estado'`, valid IDs, verified email, and `get(/databases/$(database)/documents/users/$(userId)).data.ownerId == request.auth.uid`. Revoking or deleting the parent profile immediately blocks subcollection access.
3. **Immutable Ownership & Timestamps:** `ownerId`, `addedBy`, and `createdAt` must match `request.auth.uid` and `request.time` on `create`, and must remain unchanged on `update`. `updatedAt` must always equal `request.time`.
4. **Strict Key Allowlists & Type/Size Bounds:** No shadow/ghost keys allowed (`keys().hasAll(...) && keys().hasOnly(...)` on `create`; `affectedKeys().hasOnly(...)` on `update`), every string has explicit `.size()` bounds, and `anioBase` is bounded to `2020..2100`.
5. **Native Maps Only:** State is stored as a native Firestore `map` (`data.state is map`), never as an unvalidated string blob.
6. **Admin-Gated AI Allowlist (`/ai_allowlist/{emailKey}`):** Only the verified administrator (`ricardo.lab0n0@gmail.com`) can `list`, `create`, `update`, or `delete` allowlist entries. Any other verified user may only `get` the exact document whose `emailKey` matches their own verified lowercase email (`email.lower().replace('[^a-z0-9]', '_')`) to check their own permission status — preventing cross-user email probing or privilege escalation.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Profile Read:** `GET /users/uidA` with `auth: null`.
2. **Cross-User PII Read:** `GET /users/uidA` authenticated as `uidB` (verified).
3. **User Enumeration (List):** `LIST /users` authenticated as `uidA`.
4. **Unverified Email Write:** `CREATE /users/uidA` with `auth: { uid: 'uidA', token: { email_verified: false } }`.
5. **Identity Spoofing on Create:** `CREATE /users/uidA` as `uidA` with `{ ownerId: 'uidB', ... }`.
6. **Shadow / Ghost Field Injection:** `CREATE /users/uidA` with extra field `isAdmin: true` or `role: 'admin'`.
7. **Timestamp Forgery on Create:** `CREATE /users/uidA` with client-forged `createdAt` (`!= request.time`).
8. **Immutable Field Mutation (`ownerId` / `createdAt`):** `UPDATE /users/uidA` attempting to change `ownerId` or `createdAt`.
9. **Value Poisoning (Oversized String):** `UPDATE /users/uidA` setting `displayName` to a 500-character string (`> 120`).
10. **Orphaned Subcollection Write (Master Gate Bypass):** `CREATE /users/uidA/sop/estado` when `/users/uidA` does not exist.
11. **Invalid Subcollection Doc ID Poisoning:** `CREATE /users/uidA/sop/evil_doc` (must only allow `docId == 'estado'`).
12. **Subcollection State Type Poisoning:** `UPDATE /users/uidA/sop/estado` setting `state` to a string instead of a native `map`, or `anioBase: 9999`.
13. **AI Allowlist Privilege Escalation (Self-Grant):** Non-admin user attempting `CREATE /ai_allowlist/user_gmail_com` with `{ active: true }`.
14. **AI Allowlist Spoofed Admin Email (Unverified):** Auth token claiming `ricardo.lab0n0@gmail.com` with `email_verified: false` attempting `LIST` or `CREATE` on `/ai_allowlist`.
15. **AI Allowlist Cross-User Email Probing:** Non-admin `bob@gmail.com` attempting `GET /ai_allowlist/alice_gmail_com` or `LIST /ai_allowlist`.
