# Security Specification & Payload-First TDD — WMS PUSAT (Phase 1)

## 1. Data Invariants
1. **Authentication & Verification Gate**: No unauthenticated or unverified-email (`email_verified != true`) user may read or write any operational collection.
2. **No Self-Assigned Privileges**: A standard user signing in for the first time cannot elevate their own `roleId`, `branchId`, `regionId`, or create an `/admins/{uid}` document unless they are the verified bootstrap administrator (`opsflowmg@gmail.com`) or promoted by an existing verified admin.
3. **PII Isolation**: User profiles (`/users/{userId}`) contain employee email and organizational assignments; `get` is strictly restricted to the profile owner or verified Admin, and `list` is restricted to verified Admins or the owner's own UID query.
4. **Immutable Ledgers**: `/inventory_transactions` and `/audit_logs` are strictly append-only (`update` and `delete` always return `false`, even for admins).
5. **Non-Negative Stock & Atomic Sync**: `/inventory_balances` cannot have `qtyOnHand < 0`, `qtyReserved < 0`, or `qtyDamaged < 0`, and any balance mutation must occur in the same batch/transaction as an `/inventory_transactions` ledger entry (enforced via `existsAfter` / `getAfter` or admin atomic batch).
6. **Temporal Integrity & Path Hardening**: All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, and `createdAt`/`updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoofing**: `auth = { uid: "u1", token: { email: "opsflowmg@gmail.com", email_verified: false } }` attempts to write `/admins/u1` -> **MUST FAIL (`PERMISSION_DENIED`)**.
2. **Self-Privilege Escalation on Signup**: Regular user `u2` creates `/users/u2` with `roleId: "super_admin"` -> **MUST FAIL (`PERMISSION_DENIED`)**.
3. **Role Mutation via Update**: Regular user `u2` updates `/users/u2` changing `roleId` from `"viewer"` to `"national_admin"` -> **MUST FAIL (`PERMISSION_DENIED`)**.
4. **Shadow / Ghost Field Injection**: Admin creates `/items/item_1` with an extra undeclared key `isVerified: true` -> **MUST FAIL (`PERMISSION_DENIED`)**.
5. **PII Blanket Read**: Regular user `u2` attempts `get(/users/u3)` -> **MUST FAIL (`PERMISSION_DENIED`)**.
6. **Blanket User List Scraping**: Regular user `u2` runs `list(/users)` without restricting to own UID -> **MUST FAIL (`PERMISSION_DENIED`)**.
7. **ID Poisoning (1.5KB Document ID)**: Admin creates `/branches/<1500-char-id>` -> **MUST FAIL (`PERMISSION_DENIED`)**.
8. **Negative Stock Manipulation**: Write `/inventory_balances/b1` with `qtyOnHand: -5` -> **MUST FAIL (`PERMISSION_DENIED`)**.
9. **Audit Log Tampering**: Even Super Admin attempts `update` or `delete` on `/audit_logs/log1` -> **MUST FAIL (`PERMISSION_DENIED`)**.
10. **Ledger Deletion**: Even Super Admin attempts `delete` on `/inventory_transactions/tx1` -> **MUST FAIL (`PERMISSION_DENIED`)**.
11. **Backdated Timestamp Spoofing**: Admin creates `/branches/br1` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> **MUST FAIL (`PERMISSION_DENIED`)**.
12. **Actor Impersonation in Audit Log**: User `u2` creates `/audit_logs/log2` with `actorUid: "u1"` -> **MUST FAIL (`PERMISSION_DENIED`)**.
