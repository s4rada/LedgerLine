import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
  onSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { roundMoney, todayIsoDate } from './format';
import {
  VALIDATION_LIMITS,
  type Account,
  type AccountType,
  type BudgetBehaviorSettings,
  type BudgetStatus,
  type CurrencyCode,
  type EntryKind,
  type LedgerEntry,
  type ThresholdMode,
  type TimeBudget,
  type UserPreferences,
} from '../types/budget';

export function makeId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export async function ensureUserPreferences(uid: string): Promise<UserPreferences> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserPreferences;
    }
    const payload = {
      userId: uid,
      currency: 'USD' as CurrencyCode,
      seededDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const created = await getDoc(ref);
    return created.data() as UserPreferences;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserCurrency(uid: string, currency: CurrencyCode): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      currency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserBudgetBehavior(
  uid: string,
  settings: BudgetBehaviorSettings,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      incomeRestoresBudget: settings.incomeRestoresBudget,
      adjustmentsAffectBudget: settings.adjustmentsAffectBudget,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeAccounts(
  uid: string,
  onData: (accounts: Account[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/accounts`;
  const q = query(collection(db, path), where('userId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Account[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Account, 'id'>),
      }));
      items.sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeEntries(
  uid: string,
  onData: (entries: LedgerEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/entries`;
  let activeUnsub: Unsubscribe | null = null;
  let cancelled = false;

  const sortEntries = (items: LedgerEntry[], pendingIds: Set<string>) => {
    items.sort((a, b) => {
      const dateCmp = b.entryDate.localeCompare(a.entryDate);
      if (dateCmp !== 0) return dateCmp;
      const tA = pendingIds.has(a.id) ? Number.MAX_SAFE_INTEGER : (a.createdAt?.toMillis?.() ?? 0);
      const tB = pendingIds.has(b.id) ? Number.MAX_SAFE_INTEGER : (b.createdAt?.toMillis?.() ?? 0);
      return tB - tA;
    });
    return items;
  };

  const attach = (useOrderedQuery: boolean) => {
    if (cancelled) return;
    const q = useOrderedQuery
      ? query(
          collection(db, path),
          where('userId', '==', uid),
          orderBy('entryDate', 'desc'),
          limit(500),
        )
      : query(collection(db, path), where('userId', '==', uid), limit(500));

    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        const pendingIds = new Set<string>();
        const items: LedgerEntry[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<LedgerEntry, 'id'>;
          if (d.metadata.hasPendingWrites && !data.createdAt) {
            pendingIds.add(d.id);
          }
          return {
            id: d.id,
            ...data,
          };
        });
        onData(sortEntries(items, pendingIds));
      },
      (error) => {
        // Fallback gracefully if a composite index is not yet built on this database
        const msg = error instanceof Error ? error.message : String(error);
        const code = (error as { code?: string })?.code ?? '';
        if (
          useOrderedQuery &&
          (code === 'failed-precondition' || msg.toLowerCase().includes('requires an index'))
        ) {
          activeUnsub?.();
          attach(false);
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      },
    );
  };

  attach(true);

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export interface CreateAccountInput {
  name: string;
  institution: string;
  type: AccountType;
  startingBalance: number;
  trackStartingTotal?: boolean;
  thresholdPercent: number;
  thresholdMode: ThresholdMode;
  goalTarget?: number | null;
  color: string;
  includeInTotal?: boolean;
}

function sanitizeNumber(value: number, min: number, max: number, label: string): number {
  if (!Number.isFinite(value)) throw new Error(`${label} must be a valid number.`);
  if (value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
  return roundMoney(value);
}

function sanitizeOptionalGoal(goalTarget?: number | null): number | null {
  if (goalTarget === undefined || goalTarget === null || goalTarget === 0) return null;
  return sanitizeNumber(goalTarget, 0, VALIDATION_LIMITS.MAX_AMOUNT, 'Goal target');
}

export async function createAccount(uid: string, input: CreateAccountInput): Promise<string> {
  const name = input.name.trim().slice(0, VALIDATION_LIMITS.NAME_MAX);
  if (name.length < VALIDATION_LIMITS.NAME_MIN) throw new Error('Account name is required.');
  const institution = input.institution.trim().slice(0, VALIDATION_LIMITS.INSTITUTION_MAX);
  const startingBalance = sanitizeNumber(
    input.startingBalance,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Starting balance',
  );
  const thresholdPercent = sanitizeNumber(
    input.thresholdPercent,
    VALIDATION_LIMITS.MIN_THRESHOLD,
    VALIDATION_LIMITS.MAX_THRESHOLD,
    'Threshold percentage',
  );
  const goalTarget = sanitizeOptionalGoal(input.goalTarget);
  const color = VALIDATION_LIMITS.COLOR_PATTERN.test(input.color) ? input.color : '#0F172A';
  const accountId = makeId('acc');
  const path = `users/${uid}/accounts/${accountId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'accounts', accountId), {
      userId: uid,
      name,
      institution,
      type: input.type,
      startingBalance,
      currentBalance: startingBalance,
      trackStartingTotal: input.trackStartingTotal !== false,
      thresholdPercent,
      thresholdMode: input.thresholdMode,
      goalTarget,
      color,
      includeInTotal: input.includeInTotal !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return accountId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface UpdateAccountInput {
  name: string;
  institution: string;
  type: AccountType;
  startingBalance: number;
  trackStartingTotal?: boolean;
  currentBalance?: number;
  previousCurrentBalance?: number;
  adjustmentAffectsBudget?: boolean;
  thresholdPercent: number;
  thresholdMode: ThresholdMode;
  goalTarget?: number | null;
  color: string;
  includeInTotal?: boolean;
  resetCurrentToStarting?: boolean;
}

export async function updateAccount(
  uid: string,
  accountId: string,
  input: UpdateAccountInput,
): Promise<void> {
  const name = input.name.trim().slice(0, VALIDATION_LIMITS.NAME_MAX);
  if (name.length < VALIDATION_LIMITS.NAME_MIN) throw new Error('Account name is required.');
  const institution = input.institution.trim().slice(0, VALIDATION_LIMITS.INSTITUTION_MAX);
  const startingBalance = sanitizeNumber(
    input.startingBalance,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Starting balance',
  );
  const thresholdPercent = sanitizeNumber(
    input.thresholdPercent,
    VALIDATION_LIMITS.MIN_THRESHOLD,
    VALIDATION_LIMITS.MAX_THRESHOLD,
    'Threshold percentage',
  );
  const goalTarget = sanitizeOptionalGoal(input.goalTarget);
  const color = VALIDATION_LIMITS.COLOR_PATTERN.test(input.color) ? input.color : '#0F172A';
  const trackStartingTotal = input.trackStartingTotal !== false;
  const path = `users/${uid}/accounts/${accountId}`;

  try {
    const accountRef = doc(db, 'users', uid, 'accounts', accountId);
    const updateData: Record<string, unknown> = {
      name,
      institution,
      type: input.type,
      startingBalance,
      trackStartingTotal,
      thresholdPercent,
      thresholdMode: input.thresholdMode,
      goalTarget,
      color,
      includeInTotal: input.includeInTotal !== false,
      updatedAt: serverTimestamp(),
    };

    if (!trackStartingTotal && input.currentBalance !== undefined) {
      const nextCurrent = sanitizeNumber(
        input.currentBalance,
        VALIDATION_LIMITS.MIN_AMOUNT,
        VALIDATION_LIMITS.MAX_AMOUNT,
        'Current total',
      );
      let prevCurrent = input.previousCurrentBalance;
      if (prevCurrent === undefined) {
        const snap = await getDoc(accountRef);
        prevCurrent = snap.exists() ? (snap.data() as Account).currentBalance : nextCurrent;
      }
      prevCurrent = roundMoney(prevCurrent);
      const delta = roundMoney(nextCurrent - prevCurrent);

      updateData.currentBalance = nextCurrent;
      if (Math.abs(delta) >= 0.005) {
        const batch = writeBatch(db);
        const entryId = makeId('adj');
        batch.update(accountRef, updateData);
        const entryData: Record<string, unknown> = {
          userId: uid,
          accountId,
          kind: 'adjustment' as EntryKind,
          amount: delta,
          previousBalance: prevCurrent,
          resultingBalance: nextCurrent,
          category: 'Balance Update',
          note: 'Edited current total',
          entryDate: todayIsoDate(),
          createdAt: serverTimestamp(),
        };
        if (typeof input.adjustmentAffectsBudget === 'boolean') {
          entryData.affectsBudget = input.adjustmentAffectsBudget;
        }
        batch.set(doc(db, 'users', uid, 'entries', entryId), entryData);
        await batch.commit();
        return;
      }
    } else if (trackStartingTotal && input.resetCurrentToStarting) {
      updateData.currentBalance = startingBalance;
    }

    await updateDoc(accountRef, updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAccountIncludeInTotal(
  uid: string,
  accountId: string,
  includeInTotal: boolean,
): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'accounts', accountId), {
      includeInTotal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountWithEntries(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    const entriesRef = collection(db, 'users', uid, 'entries');
    const q = query(
      entriesRef,
      where('userId', '==', uid),
      where('accountId', '==', accountId),
      limit(500),
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'users', uid, 'accounts', accountId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface LogEntryInput {
  accountId: string;
  kind: 'purchase' | 'income';
  amount: number; // positive input amount; signed inside this helper
  category: string;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
}

export interface LoggedEntryResult {
  id: string;
  accountId: string;
  kind: 'purchase' | 'income';
  amount: number; // signed delta
  previousBalance: number;
  resultingBalance: number;
  category: string;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
}

export interface QueuedLogEntry {
  result: LoggedEntryResult;
  commit: Promise<void>;
}

/**
 * Validates and queues an atomic writeBatch (account balance increment + entry create).
 * Applies optimistically to local Firestore cache the instant batch.commit() is invoked,
 * so the UI reflects the change immediately without waiting for a server round-trip.
 */
export function queueLogEntry(
  uid: string,
  input: LogEntryInput,
  knownAccount: Pick<Account, 'currentBalance' | 'includeInTotal'>,
): QueuedLogEntry {
  const positiveAmount = sanitizeNumber(input.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 'Amount');
  const signedDelta = input.kind === 'purchase' ? -positiveAmount : positiveAmount;
  const category = input.category.trim().slice(0, VALIDATION_LIMITS.CATEGORY_MAX) || 'Other';
  const note = input.note.trim().slice(0, VALIDATION_LIMITS.NOTE_MAX);
  const entryDate = VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.entryDate)
    ? input.entryDate
    : todayIsoDate();

  const previousBalance = roundMoney(knownAccount.currentBalance);
  const resultingBalance = sanitizeNumber(
    previousBalance + signedDelta,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Resulting balance',
  );

  const entryId = makeId('ent');
  const accountRef = doc(db, 'users', uid, 'accounts', input.accountId);
  const entryRef = doc(db, 'users', uid, 'entries', entryId);

  const batch = writeBatch(db);
  const accountUpdate: Record<string, unknown> = {
    currentBalance: increment(signedDelta),
    updatedAt: serverTimestamp(),
  };
  if (knownAccount.includeInTotal === undefined) {
    accountUpdate.includeInTotal = true;
  }
  batch.update(accountRef, accountUpdate);
  const entryPayload: Record<string, unknown> = {
    userId: uid,
    accountId: input.accountId,
    kind: input.kind as EntryKind,
    amount: signedDelta,
    previousBalance,
    resultingBalance,
    category,
    note,
    entryDate,
    createdAt: serverTimestamp(),
  };
  if (typeof input.affectsBudget === 'boolean') {
    entryPayload.affectsBudget = input.affectsBudget;
  }
  batch.set(entryRef, entryPayload);

  const commit = batch.commit().catch((error) => {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/entries/${entryId}`);
  });

  return {
    result: {
      id: entryId,
      accountId: input.accountId,
      kind: input.kind,
      amount: signedDelta,
      previousBalance,
      resultingBalance,
      category,
      note,
      entryDate,
      ...(typeof input.affectsBudget === 'boolean' ? { affectsBudget: input.affectsBudget } : {}),
    },
    commit,
  };
}

export async function logEntry(
  uid: string,
  input: LogEntryInput,
  knownAccount?: Pick<Account, 'currentBalance' | 'includeInTotal'>,
): Promise<LoggedEntryResult> {
  let accountData = knownAccount;
  if (!accountData) {
    const snap = await getDoc(doc(db, 'users', uid, 'accounts', input.accountId));
    if (!snap.exists()) throw new Error('Selected account no longer exists.');
    const raw = snap.data() as Omit<Account, 'id'>;
    accountData = { currentBalance: raw.currentBalance, includeInTotal: raw.includeInTotal };
  }
  const { result, commit } = queueLogEntry(uid, input, accountData);
  await commit;
  return result;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number; // positive amount
  note: string;
  entryDate: string;
}

export interface QueuedTransfer {
  outEntry: Omit<LoggedEntryResult, 'kind'> & { kind: 'adjustment' };
  inEntry: Omit<LoggedEntryResult, 'kind'> & { kind: 'adjustment' };
  commit: Promise<void>;
}

/**
 * Atomically transfers funds between two accounts using paired adjustment entries
 * with `affectsBudget: false` so internal transfers never distort spending budgets
 * or cashflow analytics. Fully compatible with existing Firestore security rules.
 */
export function queueTransfer(
  uid: string,
  input: TransferInput,
  fromAccount: Pick<Account, 'id' | 'name' | 'currentBalance' | 'includeInTotal'>,
  toAccount: Pick<Account, 'id' | 'name' | 'currentBalance' | 'includeInTotal'>,
): QueuedTransfer {
  if (fromAccount.id === toAccount.id) {
    throw new Error('Choose two different accounts for a transfer.');
  }
  const amount = sanitizeNumber(input.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 'Transfer amount');
  const entryDate = VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.entryDate)
    ? input.entryDate
    : todayIsoDate();
  const customNote = input.note.trim();
  const outNote = (customNote ? `To ${toAccount.name} · ${customNote}` : `Transfer to ${toAccount.name}`).slice(
    0,
    VALIDATION_LIMITS.NOTE_MAX,
  );
  const inNote = (customNote ? `From ${fromAccount.name} · ${customNote}` : `Transfer from ${fromAccount.name}`).slice(
    0,
    VALIDATION_LIMITS.NOTE_MAX,
  );

  const fromPrev = roundMoney(fromAccount.currentBalance);
  const fromNext = sanitizeNumber(
    fromPrev - amount,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Source resulting balance',
  );
  const toPrev = roundMoney(toAccount.currentBalance);
  const toNext = sanitizeNumber(
    toPrev + amount,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Destination resulting balance',
  );

  const outId = makeId('trf_out');
  const inId = makeId('trf_in');
  const batch = writeBatch(db);

  const fromUpdate: Record<string, unknown> = {
    currentBalance: increment(-amount),
    updatedAt: serverTimestamp(),
  };
  if (fromAccount.includeInTotal === undefined) fromUpdate.includeInTotal = true;
  batch.update(doc(db, 'users', uid, 'accounts', fromAccount.id), fromUpdate);

  const toUpdate: Record<string, unknown> = {
    currentBalance: increment(amount),
    updatedAt: serverTimestamp(),
  };
  if (toAccount.includeInTotal === undefined) toUpdate.includeInTotal = true;
  batch.update(doc(db, 'users', uid, 'accounts', toAccount.id), toUpdate);

  batch.set(doc(db, 'users', uid, 'entries', outId), {
    userId: uid,
    accountId: fromAccount.id,
    kind: 'adjustment' as EntryKind,
    amount: -amount,
    previousBalance: fromPrev,
    resultingBalance: fromNext,
    category: 'Transfer Out',
    note: outNote,
    entryDate,
    affectsBudget: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'entries', inId), {
    userId: uid,
    accountId: toAccount.id,
    kind: 'adjustment' as EntryKind,
    amount,
    previousBalance: toPrev,
    resultingBalance: toNext,
    category: 'Transfer In',
    note: inNote,
    entryDate,
    affectsBudget: false,
    createdAt: serverTimestamp(),
  });

  const commit = batch.commit().catch((error) => {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/entries/${outId}`);
  });

  return {
    outEntry: {
      id: outId,
      accountId: fromAccount.id,
      kind: 'adjustment',
      amount: -amount,
      previousBalance: fromPrev,
      resultingBalance: fromNext,
      category: 'Transfer Out',
      note: outNote,
      entryDate,
      affectsBudget: false,
    },
    inEntry: {
      id: inId,
      accountId: toAccount.id,
      kind: 'adjustment',
      amount,
      previousBalance: toPrev,
      resultingBalance: toNext,
      category: 'Transfer In',
      note: inNote,
      entryDate,
      affectsBudget: false,
    },
    commit,
  };
}

export interface SetBalanceDirectInput {
  accountId: string;
  newBalance: number;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
}

export interface QueuedBalanceUpdate {
  changed: boolean;
  entryId?: string;
  previousBalance: number;
  newBalance: number;
  delta: number;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
  commit: Promise<void>;
}

export function queueAccountBalanceDirect(
  uid: string,
  input: SetBalanceDirectInput,
  knownAccount: Pick<Account, 'currentBalance' | 'includeInTotal'>,
): QueuedBalanceUpdate {
  const newBalance = sanitizeNumber(
    input.newBalance,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'New balance',
  );
  const note = input.note.trim().slice(0, VALIDATION_LIMITS.NOTE_MAX) || 'Direct balance update';
  const entryDate = VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.entryDate)
    ? input.entryDate
    : todayIsoDate();

  const previousBalance = roundMoney(knownAccount.currentBalance);
  const delta = roundMoney(newBalance - previousBalance);
  if (Math.abs(delta) < 0.005) {
    return {
      changed: false,
      previousBalance,
      newBalance,
      delta: 0,
      note,
      entryDate,
      commit: Promise.resolve(),
    };
  }

  const entryId = makeId('adj');
  const accountRef = doc(db, 'users', uid, 'accounts', input.accountId);
  const entryRef = doc(db, 'users', uid, 'entries', entryId);

  const batch = writeBatch(db);
  const accountUpdate: Record<string, unknown> = {
    currentBalance: newBalance,
    updatedAt: serverTimestamp(),
  };
  if (knownAccount.includeInTotal === undefined) {
    accountUpdate.includeInTotal = true;
  }
  batch.update(accountRef, accountUpdate);
  const entryPayload: Record<string, unknown> = {
    userId: uid,
    accountId: input.accountId,
    kind: 'adjustment' as EntryKind,
    amount: delta,
    previousBalance,
    resultingBalance: newBalance,
    category: 'Balance Update',
    note,
    entryDate,
    createdAt: serverTimestamp(),
  };
  if (typeof input.affectsBudget === 'boolean') {
    entryPayload.affectsBudget = input.affectsBudget;
  }
  batch.set(entryRef, entryPayload);

  const commit = batch.commit().catch((error) => {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/accounts/${input.accountId}`);
  });

  return {
    changed: true,
    entryId,
    previousBalance,
    newBalance,
    delta,
    note,
    entryDate,
    ...(typeof input.affectsBudget === 'boolean' ? { affectsBudget: input.affectsBudget } : {}),
    commit,
  };
}

export async function setAccountBalanceDirect(
  uid: string,
  input: SetBalanceDirectInput,
  knownAccount?: Pick<Account, 'currentBalance' | 'includeInTotal'>,
): Promise<boolean> {
  let accountData = knownAccount;
  if (!accountData) {
    const snap = await getDoc(doc(db, 'users', uid, 'accounts', input.accountId));
    if (!snap.exists()) throw new Error('Account no longer exists.');
    const raw = snap.data() as Omit<Account, 'id'>;
    accountData = { currentBalance: raw.currentBalance, includeInTotal: raw.includeInTotal };
  }
  const queued = queueAccountBalanceDirect(uid, input, accountData);
  await queued.commit;
  return queued.changed;
}

export function queueDeleteEntryAndRevertBalance(
  uid: string,
  entry: LedgerEntry,
  accountExistsInCache = true,
): Promise<void> {
  const accountRef = doc(db, 'users', uid, 'accounts', entry.accountId);
  const entryRef = doc(db, 'users', uid, 'entries', entry.id);

  const batch = writeBatch(db);
  if (accountExistsInCache) {
    batch.update(accountRef, {
      currentBalance: increment(-entry.amount),
      updatedAt: serverTimestamp(),
    });
  }
  batch.delete(entryRef);

  return batch.commit().catch((error) => {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/entries/${entry.id}`);
  });
}

export async function deleteEntryAndRevertBalance(
  uid: string,
  entry: LedgerEntry,
  accountExistsInCache?: boolean,
): Promise<void> {
  let existsFlag = accountExistsInCache;
  if (existsFlag === undefined) {
    const snap = await getDoc(doc(db, 'users', uid, 'accounts', entry.accountId));
    existsFlag = snap.exists();
  }
  await queueDeleteEntryAndRevertBalance(uid, entry, existsFlag);
}

export interface EditEntryInput {
  accountId: string;
  kind: EntryKind;
  amount: number; // positive magnitude for purchase/income, signed or magnitude for adjustment
  category: string;
  note: string;
  entryDate: string;
  affectsBudget?: boolean;
}

export interface EditedEntryResult {
  updatedFields: {
    accountId: string;
    kind: EntryKind;
    amount: number;
    previousBalance: number;
    resultingBalance: number;
    category: string;
    note: string;
    entryDate: string;
    affectsBudget?: boolean;
  };
  oldAccountDelta: number;
  newAccountDelta: number;
}

export interface QueuedEditEntry {
  result: EditedEntryResult;
  commit: Promise<void>;
}

export function queueEditEntry(
  uid: string,
  oldEntry: LedgerEntry,
  input: EditEntryInput,
  accountLookup: {
    oldAccountExists: boolean;
    targetAccountCurrentBalance: number;
    targetAccountIncludeInTotal?: boolean;
  },
): QueuedEditEntry {
  const signedDelta =
    input.kind === 'purchase'
      ? -sanitizeNumber(input.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 'Amount')
      : input.kind === 'income'
        ? sanitizeNumber(input.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 'Amount')
        : sanitizeNumber(
            input.amount,
            VALIDATION_LIMITS.MIN_AMOUNT,
            VALIDATION_LIMITS.MAX_AMOUNT,
            'Adjustment amount',
          );

  const category =
    input.kind === 'adjustment'
      ? input.category.trim().slice(0, VALIDATION_LIMITS.CATEGORY_MAX) || 'Balance Update'
      : input.category.trim().slice(0, VALIDATION_LIMITS.CATEGORY_MAX) || 'Other';
  const note = input.note.trim().slice(0, VALIDATION_LIMITS.NOTE_MAX);
  const entryDate = VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.entryDate)
    ? input.entryDate
    : oldEntry.entryDate || todayIsoDate();

  const sameAccount = input.accountId === oldEntry.accountId;
  const previousBalance = sameAccount
    ? roundMoney(oldEntry.previousBalance)
    : roundMoney(accountLookup.targetAccountCurrentBalance);
  const resultingBalance = sanitizeNumber(
    previousBalance + signedDelta,
    VALIDATION_LIMITS.MIN_AMOUNT,
    VALIDATION_LIMITS.MAX_AMOUNT,
    'Resulting balance',
  );

  const oldAccountDelta = sameAccount
    ? roundMoney(signedDelta - oldEntry.amount)
    : roundMoney(-oldEntry.amount);
  const newAccountDelta = sameAccount ? oldAccountDelta : roundMoney(signedDelta);

  const batch = writeBatch(db);
  const entryRef = doc(db, 'users', uid, 'entries', oldEntry.id);

  const updatedFields: EditedEntryResult['updatedFields'] = {
    accountId: input.accountId,
    kind: input.kind,
    amount: signedDelta,
    previousBalance,
    resultingBalance,
    category,
    note,
    entryDate,
  };
  if (typeof input.affectsBudget === 'boolean') {
    updatedFields.affectsBudget = input.affectsBudget;
  }

  batch.update(entryRef, updatedFields);

  if (sameAccount) {
    if (accountLookup.oldAccountExists && Math.abs(oldAccountDelta) >= 0.005) {
      batch.update(doc(db, 'users', uid, 'accounts', oldEntry.accountId), {
        currentBalance: increment(oldAccountDelta),
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    if (accountLookup.oldAccountExists && Math.abs(oldAccountDelta) >= 0.005) {
      batch.update(doc(db, 'users', uid, 'accounts', oldEntry.accountId), {
        currentBalance: increment(oldAccountDelta),
        updatedAt: serverTimestamp(),
      });
    }
    const targetAccountUpdate: Record<string, unknown> = {
      currentBalance: increment(newAccountDelta),
      updatedAt: serverTimestamp(),
    };
    if (accountLookup.targetAccountIncludeInTotal === undefined) {
      targetAccountUpdate.includeInTotal = true;
    }
    batch.update(doc(db, 'users', uid, 'accounts', input.accountId), targetAccountUpdate);
  }

  const commit = batch.commit().catch((error) => {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/entries/${oldEntry.id}`);
  });

  return {
    result: {
      updatedFields,
      oldAccountDelta,
      newAccountDelta,
    },
    commit,
  };
}

export async function editEntry(
  uid: string,
  oldEntry: LedgerEntry,
  input: EditEntryInput,
): Promise<EditedEntryResult> {
  const sameAccount = input.accountId === oldEntry.accountId;
  const oldSnap = await getDoc(doc(db, 'users', uid, 'accounts', oldEntry.accountId));
  const targetSnap = sameAccount
    ? oldSnap
    : await getDoc(doc(db, 'users', uid, 'accounts', input.accountId));
  if (!targetSnap.exists()) throw new Error('Selected account no longer exists.');
  const targetRaw = targetSnap.data() as Omit<Account, 'id'>;
  const queued = queueEditEntry(uid, oldEntry, input, {
    oldAccountExists: oldSnap.exists(),
    targetAccountCurrentBalance: targetRaw.currentBalance,
    targetAccountIncludeInTotal: targetRaw.includeInTotal,
  });
  await queued.commit;
  return queued.result;
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Explicit user-triggered sample seeding (9 documents total, strictly <= 10 docs)
export async function seedSampleBudgetData(uid: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const acc1 = makeId('acc');
  const acc2 = makeId('acc');
  const acc3 = makeId('acc');

  const batch = writeBatch(db);

  batch.update(userRef, {
    seededDemo: true,
    updatedAt: serverTimestamp(),
  });

  // 3 accounts
  batch.set(doc(db, 'users', uid, 'accounts', acc1), {
    userId: uid,
    name: 'Everyday Checking',
    institution: 'Chase',
    type: 'checking',
    startingBalance: 4500,
    currentBalance: 3824.5,
    thresholdPercent: 20,
    thresholdMode: 'spend',
    color: '#0F172A',
    includeInTotal: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'accounts', acc2), {
    userId: uid,
    name: 'High-Yield Savings',
    institution: 'Ally Bank',
    type: 'savings',
    startingBalance: 12000,
    currentBalance: 12650,
    goalTarget: 15000,
    thresholdPercent: 10,
    thresholdMode: 'loss',
    color: '#15803D',
    includeInTotal: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'accounts', acc3), {
    userId: uid,
    name: 'Trading Reserve',
    institution: 'Fidelity',
    type: 'investment',
    startingBalance: 8000,
    currentBalance: 7340,
    thresholdPercent: 10,
    thresholdMode: 'loss',
    color: '#1D4ED8',
    includeInTotal: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 6 entries (total 9 doc writes <= 10 limit)
  const sampleEntries: Array<{
    accountId: string;
    kind: EntryKind;
    amount: number;
    prev: number;
    next: number;
    category: string;
    note: string;
    daysAgo: number;
  }> = [
    {
      accountId: acc1,
      kind: 'purchase',
      amount: -184.5,
      prev: 4500,
      next: 4315.5,
      category: 'Groceries',
      note: 'Whole Foods weekly run',
      daysAgo: 12,
    },
    {
      accountId: acc1,
      kind: 'purchase',
      amount: -320,
      prev: 4315.5,
      next: 3995.5,
      category: 'Bills & Utilities',
      note: 'Electric and fiber internet',
      daysAgo: 9,
    },
    {
      accountId: acc1,
      kind: 'purchase',
      amount: -171,
      prev: 3995.5,
      next: 3824.5,
      category: 'Dining',
      note: 'Dinner & coffee shop week',
      daysAgo: 4,
    },
    {
      accountId: acc2,
      kind: 'income',
      amount: 650,
      prev: 12000,
      next: 12650,
      category: 'Salary',
      note: 'Automated savings transfer',
      daysAgo: 7,
    },
    {
      accountId: acc3,
      kind: 'adjustment',
      amount: -410,
      prev: 8000,
      next: 7590,
      category: 'Balance Update',
      note: 'Market close balance sync',
      daysAgo: 6,
    },
    {
      accountId: acc3,
      kind: 'adjustment',
      amount: -250,
      prev: 7590,
      next: 7340,
      category: 'Balance Update',
      note: 'End-of-week manual balance update',
      daysAgo: 1,
    },
  ];

  for (const e of sampleEntries) {
    const id = makeId('ent');
    batch.set(doc(db, 'users', uid, 'entries', id), {
      userId: uid,
      accountId: e.accountId,
      kind: e.kind,
      amount: e.amount,
      previousBalance: e.prev,
      resultingBalance: e.next,
      category: e.category,
      note: e.note,
      entryDate: isoDaysAgo(e.daysAgo),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export function subscribeBudgets(
  uid: string,
  onData: (budgets: TimeBudget[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/budgets`;
  const q = query(collection(db, path), where('userId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const pendingIds = new Set<string>();
      const items: TimeBudget[] = snapshot.docs.map((d) => {
        const data = d.data() as Omit<TimeBudget, 'id'>;
        if (d.metadata.hasPendingWrites && !data.createdAt) {
          pendingIds.add(d.id);
        }
        return {
          id: d.id,
          ...data,
        };
      });
      items.sort((a, b) => {
        const endCmp = b.endDate.localeCompare(a.endDate);
        if (endCmp !== 0) return endCmp;
        const startCmp = b.startDate.localeCompare(a.startDate);
        if (startCmp !== 0) return startCmp;
        const tA = pendingIds.has(a.id) ? Number.MAX_SAFE_INTEGER : (a.createdAt?.toMillis?.() ?? 0);
        const tB = pendingIds.has(b.id) ? Number.MAX_SAFE_INTEGER : (b.createdAt?.toMillis?.() ?? 0);
        return tB - tA;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export interface SaveBudgetInput {
  name: string;
  amount: number;
  startDate: string;
  endDate: string;
  accountId: string; // 'all' or specific Account ID
  status?: BudgetStatus;
}

function validateBudgetFields(input: SaveBudgetInput) {
  const name = input.name.trim().slice(0, VALIDATION_LIMITS.NAME_MAX);
  if (name.length < VALIDATION_LIMITS.NAME_MIN) {
    throw new Error('Budget name is required.');
  }
  const amount = sanitizeNumber(input.amount, 0.01, VALIDATION_LIMITS.MAX_AMOUNT, 'Budget amount');
  if (!VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.startDate)) {
    throw new Error('Choose a valid start date.');
  }
  if (!VALIDATION_LIMITS.ISO_DATE_PATTERN.test(input.endDate)) {
    throw new Error('Choose a valid end date.');
  }
  if (input.endDate < input.startDate) {
    throw new Error('End date must be on or after the start date.');
  }
  const accountId =
    input.accountId && VALIDATION_LIMITS.ID_PATTERN.test(input.accountId)
      ? input.accountId
      : 'all';
  const status: BudgetStatus = input.status === 'archived' ? 'archived' : 'active';
  return { name, amount, startDate: input.startDate, endDate: input.endDate, accountId, status };
}

export async function createBudget(uid: string, input: SaveBudgetInput): Promise<string> {
  const clean = validateBudgetFields(input);
  const budgetId = makeId('bdg');
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      userId: uid,
      name: clean.name,
      amount: clean.amount,
      startDate: clean.startDate,
      endDate: clean.endDate,
      accountId: clean.accountId,
      status: clean.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return budgetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBudget(
  uid: string,
  budgetId: string,
  input: SaveBudgetInput,
): Promise<void> {
  const clean = validateBudgetFields(input);
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      name: clean.name,
      amount: clean.amount,
      startDate: clean.startDate,
      endDate: clean.endDate,
      accountId: clean.accountId,
      status: clean.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setBudgetStatus(
  uid: string,
  budgetId: string,
  status: BudgetStatus,
): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBudget(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resetAllUserData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const deleteCollectionDocs = async (subcollection: 'entries' | 'budgets' | 'accounts') => {
      const colRef = collection(db, 'users', uid, subcollection);
      while (true) {
        const q = query(colRef, where('userId', '==', uid), limit(400));
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        if (snap.size < 400) break;
      }
    };

    // Delete children before parent accounts so referential integrity stays clean.
    await deleteCollectionDocs('entries');
    await deleteCollectionDocs('budgets');
    await deleteCollectionDocs('accounts');

    await updateDoc(doc(db, 'users', uid), {
      seededDemo: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

