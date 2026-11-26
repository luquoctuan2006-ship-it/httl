# Firestore Security Specification (`trip_member_sync`)

## 1. Data Invariants
1. Backend Admin-SDK collections (`trips`, `trip_receipts`, `users`, `user_metadata`, `system_config`, `audit_logs`, `ai_request_logs`, `ai_error_logs`, `gemini_jobs`, `gemini_job_slots`, `rate_limits`) remain strictly locked (`allow read, write: if false`).
2. `trip_member_sync/{tripId}` contains **zero PII** (no `phone`, no `email`) and can only be `get`-read by the trip owner (`ownerId`), an authorized participant in `participantUids`, or a verified admin. Collection `list` on `trip_member_sync` is forbidden (`allow list: if false`).
3. Only the trip owner (or admin) can create, delete, or modify `participantUids`, `joinCode`, `joinCodeEnabled`, and `joinCodeExpiresAt`. Participants can only update bounded member status fields (`members`, `membersTotal`, `membersOnline`, `membersStatus`, `version`, `updatedByUid`, `updatedAt`).
4. `ownerId` and `tripId` are strictly immutable after creation, `updatedByUid` must always equal `request.auth.uid`, and `updatedAt` must always equal `request.time`.
5. `join_signals/{signalUid}` requires `signalUid == request.auth.uid` on write, `actorUid == request.auth.uid`, and relational parent verification (`exists(...)` + `incoming().ownerId == parent.ownerId`). `allow list` checks `resource.data.ownerId == request.auth.uid || isAdmin()` without performing any `get()` inside `list`.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: `auth = null`, `get('/trip_member_sync/trip_1')` -> DENIED.
2. **Collection scraping (`list`)**: authenticated user calls `list('/trip_member_sync')` -> DENIED.
3. **Oversized/Poisoned Document ID**: `create('/trip_member_sync/' + 'a'.repeat(200))` or ID with spaces/slashes -> DENIED by `isValidId`.
4. **Identity Spoofing on Create**: user A tries `create('/trip_member_sync/trip_1', { ownerId: 'user_B', updatedByUid: 'user_A', ... })` -> DENIED.
5. **Ghost / Shadow Field Injection**: owner tries `update('/trip_member_sync/trip_1', { isAdmin: true })` -> DENIED by `hasOnly(...)`.
6. **Participant Privilege Escalation**: participant tries updating `joinCode`, `joinCodeEnabled`, `joinCodeExpiresAt`, or `participantUids` -> DENIED by participant `affectedKeys().hasOnly(...)`.
7. **Owner ID / Trip ID Mutation**: owner tries `update('/trip_member_sync/trip_1', { ownerId: 'user_B' })` -> DENIED by immutability check.
8. **Client-Spoofed Timestamp**: writer passes `updatedAt: '2026-01-01T00:00:00Z'` instead of `request.time` -> DENIED.
9. **Array Resource Exhaustion**: owner sends `members` or `participantUids` with 101 items or invalid `members[0]` without `id`/`name` -> DENIED.
10. **PII Injection in Members**: writer includes `phone` or `email` inside `members[0]` -> DENIED by `members[0].keys().hasOnly(...)`.
11. **Admin Email Spoofing**: attacker signs in with `{ email: 'luquoctuan2006@gmail.com', email_verified: false }` and tries to read another owner's trip -> DENIED.
12. **Orphaned / Forged Join Signal**: user tries `create('/trip_member_sync/nonexistent/join_signals/user_A')` or `signalUid: 'user_B'` or mismatched `ownerId` -> DENIED.
