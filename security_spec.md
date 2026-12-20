# Ledgerline Security Specification (Phase 0 TDD)

## Data Invariants
1. **Strict User Isolation**: Every document under `/users/{userId}`, `/users/{userId}/accounts/{accountId}`, and `/users/{userId}/entries/{entryId}` is readable, listable, writable, and deletable strictly by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **No PII Stored**: User profiles store only `userId`, `currency`, `seededDemo`, `createdAt`, and `updatedAt`. Emails, phones, and addresses are never stored in Firestore.
3. **Referential Integrity**: A `LedgerEntry` cannot be created unless its `accountId` references an existing `Account` document under the same `userId`.
4. **Immutable Ownership & Timestamps**: `userId` and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Types & Strict Keys**: Every write validates exact key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), string lengths, enum allowlists, finite numeric ranges, and regex patterns on IDs, dates, and hex colors.
6. **Ledger Integrity**: Purchases must carry a non-positive signed amount (`amount <= 0`), income must carry a non-negative amount (`amount >= 0`), and `previousBalance + amount` stays within strict numeric bounds.
7. **Time-Constrained Budget Integrity**: Every `TimeBudget` under `/users/{userId}/budgets/{budgetId}` enforces positive `amount`, valid ISO dates with `endDate >= startDate`, `accountId` equal to `'all'` or an existing user-owned account, and allowed `status` (`'active'` | `'archived'`).
8. **Account Goal Targets**: Optional `Account.goalTarget`, when present and non-null, must be a finite number between `0` and `1,000,000,000`.

## Dirty Dozen Attack Payloads (All Expected: PERMISSION_DENIED)
1. **Cross-user account read**: User A calls `get('/users/userB/accounts/acc1')`.
2. **Cross-user list query**: User A calls `list('/users/userB/entries')` or queries without `where('userId', '==', auth.uid)`.
3. **Unverified email write**: User A with `email_verified: false` attempts to create an `Account`.
4. **Shadow field injection on Account create**: `{ ...validAccount, isAdmin: true }`.
5. **Owner UID spoofing on Entry create**: `{ ...validEntry, userId: 'victim_uid' }`.
6. **Orphaned Entry create**: `{ ...validEntry, accountId: 'nonexistent_account' }`.
7. **Invalid threshold percentage**: Account with `thresholdPercent: 150` or `-5`.
8. **Malformed document ID poisoning**: Create account with 200-char ID or ID containing spaces/symbols.
9. **Client timestamp forgery**: Entry create with `createdAt: Timestamp.fromMillis(0)` instead of `serverTimestamp()`.
10. **Immutable field tampering on Account update**: Update `userId` or `createdAt` on an existing account.
11. **Value poisoning on whitelisted key**: Update `Account.name` to a 500-char string or a number.
12. **Wrong sign on purchase/income**: Create `LedgerEntry` with `kind: 'purchase'` and `amount: 500` (positive) or `kind: 'income'` and `amount: -50`.
13. **Invalid budget window or orphaned account**: Create `TimeBudget` with `endDate < startDate`, `amount: 0`, or `accountId: 'nonexistent_acc'`.
