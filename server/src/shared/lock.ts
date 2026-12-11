// Lock a prediction before the real result is known (PLAN.md Phase 4).
//
// lock record = { v: 1, lockedAt, prediction }  ->  canonical JSON  ->  SHA-256.
// The hash covers the time too, so the time cannot be changed later.
// Stored in the browser's localStorage only (no server storage, no personal data).
// Locks and reveals are write-once: locking the same prediction again returns
// the first lock, and a lock can be revealed only once.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

import { canonicalJson } from "./canonical.js";
import { compare, validateRealResult, type CompareContext, type Comparison, type Outcome, type RealResult } from "./compare.js";
import { sha256HexAsync } from "./hash.js";
import { PREDICTED_LABEL, type ExperimentId, type SgeClass, type SimResult } from "./types.js";

export const LOCK_FORMAT_VERSION = 1 as const;
export const LOCKS_KEY = "prelab.locks.v1";
export const REVEALS_KEY = "prelab.reveals.v1";

/** The part of the Web Storage API we use (window.localStorage fits it). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LockRecord {
  v: typeof LOCK_FORMAT_VERSION;
  lockedAt: string; // ISO 8601, UTC
  prediction: SimResult;
  sha256: string;
}

export interface RevealRecord {
  lockSha256: string;
  variantId: string;
  experiment: ExperimentId;
  modelVersion: string;
  real: RealResult;
  outcome: Outcome;
  predictedClass: SgeClass | null;
  revealedAt: string;
}

export async function lockHash(prediction: SimResult, lockedAt: string): Promise<string> {
  return sha256HexAsync(canonicalJson({ v: LOCK_FORMAT_VERSION, lockedAt, prediction }));
}

export async function createLock(prediction: SimResult, now: () => Date = () => new Date()): Promise<LockRecord> {
  if (prediction.label !== PREDICTED_LABEL) throw new Error("only virtual (PREDICTED) results can be locked");
  const lockedAt = now().toISOString();
  return { v: LOCK_FORMAT_VERSION, lockedAt, prediction, sha256: await lockHash(prediction, lockedAt) };
}

/** True if the record was not changed after locking. */
export async function verifyLock(rec: LockRecord): Promise<boolean> {
  if (!rec || rec.v !== LOCK_FORMAT_VERSION || typeof rec.sha256 !== "string") return false;
  return (await lockHash(rec.prediction, rec.lockedAt)) === rec.sha256;
}

function readList<T>(kv: KeyValueStore, key: string): T[] {
  const raw = kv.getItem(key);
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return v as T[];
  } catch {
    /* fall through */
  }
  // Keep the unreadable data aside instead of silently deleting it.
  kv.setItem(`${key}.corrupt.${Date.now()}`, raw);
  kv.setItem(key, "[]");
  return [];
}

const sameSlot = (p: SimResult, q: SimResult) =>
  p.variantId === q.variantId && p.experiment === q.experiment && p.modelVersion === q.modelVersion;

export class LockStore {
  constructor(private readonly kv: KeyValueStore) {}

  locks(): LockRecord[] {
    return readList<LockRecord>(this.kv, LOCKS_KEY);
  }

  reveals(): RevealRecord[] {
    return readList<RevealRecord>(this.kv, REVEALS_KEY);
  }

  find(variantId: string, experiment: ExperimentId, modelVersion: string): LockRecord | undefined {
    return this.locks().find((l) => l.prediction.variantId === variantId && l.prediction.experiment === experiment && l.prediction.modelVersion === modelVersion);
  }

  /** Lock a prediction. If this variant/experiment/model is already locked, the first lock is returned unchanged. */
  async lock(prediction: SimResult, now?: () => Date): Promise<{ record: LockRecord; alreadyLocked: boolean }> {
    const all = this.locks();
    const existing = all.find((l) => sameSlot(l.prediction, prediction));
    if (existing) return { record: existing, alreadyLocked: true };
    const record = await createLock(prediction, now);
    this.kv.setItem(LOCKS_KEY, JSON.stringify([...all, record]));
    return { record, alreadyLocked: false };
  }

  /** Compare a locked prediction with the real result. Write-once per lock. */
  async reveal(
    lockSha256: string,
    real: RealResult,
    ctx: CompareContext = {},
    now: () => Date = () => new Date(),
  ): Promise<{ reveal: RevealRecord; comparison: Comparison; alreadyRevealed: boolean }> {
    validateRealResult(real);
    const lock = this.locks().find((l) => l.sha256 === lockSha256);
    if (!lock) throw new Error("no lock with this hash: lock the prediction before revealing");
    if (!(await verifyLock(lock))) throw new Error("this lock was changed after it was made; it cannot be revealed");

    const reveals = this.reveals();
    const prior = reveals.find((r) => r.lockSha256 === lockSha256);
    if (prior) return { reveal: prior, comparison: compare(lock.prediction, prior.real, ctx), alreadyRevealed: true };

    const comparison = compare(lock.prediction, real, ctx);
    const reveal: RevealRecord = {
      lockSha256,
      variantId: lock.prediction.variantId,
      experiment: lock.prediction.experiment,
      modelVersion: lock.prediction.modelVersion,
      real,
      outcome: comparison.outcome,
      predictedClass: lock.prediction.predictedClass,
      revealedAt: now().toISOString(),
    };
    this.kv.setItem(REVEALS_KEY, JSON.stringify([...reveals, reveal]));
    return { reveal, comparison, alreadyRevealed: false };
  }
}
