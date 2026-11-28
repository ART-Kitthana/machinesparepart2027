# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: No unauthenticated or unverified user may read or write any collection. A user creating their own profile (`users/{uid}`) cannot self-assign a privileged role (`super_admin`, `admin`, `storekeeper`, `approver`) unless they provide a valid `activationCode` matching the protected `role_passcodes/{role}` document, or are the bootstrapped Super Admin (`artkitthana@gmail.com`).
2. **PII Isolation**: `users/{userId}` contains `email`. Only the document owner (`request.auth.uid == userId`) or an active `admin` / `super_admin` may read user profiles. `role_passcodes` has `allow read: if false;` so passcodes can never be enumerated by clients.
3. **Closed Period Immutability**: Once `monthly_closings/{periodKey}` reaches `status == 'completed'`, no `stock_receipts`, `stock_issues`, `stock_adjustments`, `stock_transfers`, or `stock_transactions` may be created or modified for that `periodKey` unless a `super_admin` explicitly reopens the closing.
4. **Non-Negative Stock & Ledger Integrity**: `stock_balances.onHand` must be `>= 0`. `stock_transactions` are strictly append-only (no client `update` or `delete`) and must reference a valid `createdBy == request.auth.uid`.
5. **Document ID & Payload Bounds**: Every document ID must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), every string has explicit `.size()` bounds, and every line-item array is bounded (`<= 100` items).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation**: Viewer attempts `updateDoc(doc(db, 'users', uid), { role: 'super_admin' })` without valid passcode.
2. **Shadow Field Injection**: User attempts `setDoc(doc(db, 'parts', 'P1'), { ...validPart, isVerified: true })`.
3. **Unverified Email Spoofing**: Request with `email: 'artkitthana@gmail.com'` and `email_verified: false`.
4. **Cross-User PII Snooping**: `storekeeper` attempts `getDoc(doc(db, 'users', 'otherUid'))`.
5. **Passcode Enumeration**: `viewer` attempts `getDoc(doc(db, 'role_passcodes', 'super_admin'))`.
6. **Closed-Month Backdate Write**: `storekeeper` attempts `addDoc(collection(db, 'stock_issues'), { ..., periodKey: '2026-10' })` when `monthly_closings/2026-10` is `completed`.
7. **Negative Stock Balance**: `storekeeper` attempts `setDoc(doc(db, 'stock_balances', 'B1'), { ..., onHand: -5 })`.
8. **Ledger Tampering**: `admin` attempts `updateDoc(doc(db, 'stock_transactions', 'TX1'), { qty: 999 })`.
9. **Audit Log Deletion**: `admin` attempts `deleteDoc(doc(db, 'audit_logs', 'LOG1'))`.
10. **Viewer Mutation**: `viewer` attempts `addDoc(collection(db, 'stock_receipts'), { ...validReceipt })`.
11. **Oversized ID Poisoning**: Attacker attempts `setDoc(doc(db, 'parts', 'A'.repeat(200)), { ...validPart })`.
12. **Creator UID Spoofing**: `storekeeper` attempts `addDoc(collection(db, 'stock_transactions'), { ..., createdBy: 'anotherUid' })`.
