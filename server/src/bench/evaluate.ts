// Phase 3, step 3: score the sealed predictions against the hidden lab results.
//
//   npm run evaluate      (in server/)  ->  server/data/accuracy.json
//
// Refuses to run unless the sealed predictions are committed, unchanged, and
// match the SHA-256 in SEAL.md. This is the only code that reads test_labels.json
// (apart from the demo reveal endpoint, Phase 6/7).
// The metric list was fixed in SEAL.md before the reveal.

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadPublicVariants } from "../data/load.js";
import { sha256Hex } from "../lib/canonical.js";
import { SGE_CLASSES, type SgeClass, type SimResult, type VariantRecord } from "../sim/types.js";
import { ACCURACY_FILE, DATA_DIR, REPO_ROOT, SEALED_FILE, SEAL_MD } from "./paths.js";

type Labels = Record<string, { score: number; class: SgeClass }>;

function git(cmd: string): string {
  return execSync(`git ${cmd}`, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
}

const r4 = (x: number | null) => (x === null || Number.isNaN(x) ? null : Math.round(x * 10000) / 10000);
const ratio = (a: number, b: number) => (b ? r4(a / b) : null);

// ------------------------------------------------------------ guard
export function verifySeal(): { hash: string; commit: string; committedAt: string } {
  const body = readFileSync(join(REPO_ROOT, SEALED_FILE));
  const hash = sha256Hex(body);
  const md = readFileSync(join(REPO_ROOT, SEAL_MD), "utf8");
  const m = md.match(/\| SHA-256 \| `([0-9a-f]{64})` \|/);
  if (!m) throw new Error("SEAL.md has no SHA-256 row");
  if (m[1] !== hash) throw new Error(`sealed file hash ${hash} != SEAL.md ${m[1]}`);
  if (git(`status --porcelain -- ${SEALED_FILE} ${SEAL_MD}`)) {
    throw new Error("the seal files have uncommitted changes; commit the seal before evaluating");
  }
  const log = git(`log -1 --format=%H%x09%cI -- ${SEALED_FILE}`);
  if (!log) throw new Error("the sealed predictions are not committed yet; commit them before evaluating");
  const [commit, committedAt] = log.split("\t") as [string, string];
  const committedHash = sha256Hex(execSync(`git show ${commit}:${SEALED_FILE}`, { cwd: REPO_ROOT }));
  if (committedHash !== hash) throw new Error("the committed sealed file differs from the file on disk");
  return { hash, commit, committedAt };
}

// ------------------------------------------------------------ metrics
interface Row {
  p: SimResult;
  truth: { score: number; class: SgeClass };
  v: VariantRecord;
}

function classMetrics(rows: Row[]) {
  const pred = rows.filter((r) => r.p.status === "predicted" && r.p.predictedClass);
  const matrix = SGE_CLASSES.map((t) => SGE_CLASSES.map((c) => pred.filter((r) => r.truth.class === t && r.p.predictedClass === c).length));
  const correct = SGE_CLASSES.reduce((s, _, i) => s + matrix[i]![i]!, 0);
  const perClass = Object.fromEntries(
    SGE_CLASSES.map((c, i) => {
      const tp = matrix[i]![i]!;
      const fn = matrix[i]!.reduce((a, b) => a + b, 0) - tp;
      const fp = matrix.reduce((s, row) => s + row[i]!, 0) - tp;
      const tn = pred.length - tp - fn - fp;
      return [c, { n_true: tp + fn, n_predicted: tp + fp, sensitivity: ratio(tp, tp + fn), specificity: ratio(tn, tn + fp), precision: ratio(tp, tp + fp) }];
    }),
  );
  return {
    n: rows.length,
    predicted: pred.length,
    abstained: rows.length - pred.length,
    abstain_rate: ratio(rows.length - pred.length, rows.length),
    accuracy: ratio(correct, pred.length),
    per_class: perClass,
    confusion: { rows_true_cols_pred: SGE_CLASSES, matrix },
    true_class_counts: Object.fromEntries(SGE_CLASSES.map((c) => [c, rows.filter((r) => r.truth.class === c).length])),
  };
}

function missenseExtras(rows: Row[]) {
  const ms = rows.filter((r) => r.p.method === "calibrated_model" && r.p.classProbabilities);
  let covered = 0, brier = 0, ll = 0;
  const bins = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0001].map((hi, i, a) => ({ lo: i ? a[i - 1]! : 0, hi, n: 0, correct: 0, conf: 0 }));
  for (const r of ms) {
    const pr = r.p.classProbabilities!;
    const [lo, hi] = r.p.predictedScoreInterval!;
    if (r.truth.score >= lo && r.truth.score <= hi) covered++;
    for (const c of SGE_CLASSES) brier += (pr[c] - (c === r.truth.class ? 1 : 0)) ** 2;
    ll -= Math.log(Math.max(pr[r.truth.class], 1e-15));
    const b = bins.find((x) => r.p.confidence! >= x.lo && r.p.confidence! < x.hi)!;
    b.n++;
    b.conf += r.p.confidence!;
    if (r.p.predictedClass === r.truth.class) b.correct++;
  }
  return {
    n: ms.length,
    interval_coverage: ratio(covered, ms.length),
    interval_target: 0.8,
    brier_score: r4(brier / ms.length),
    log_loss: r4(ll / ms.length),
    confidence_vs_accuracy: bins.filter((b) => b.n).map((b) => ({
      confidence_bin: [r4(b.lo), r4(Math.min(b.hi, 1))],
      n: b.n,
      mean_confidence: r4(b.conf / b.n),
      accuracy: ratio(b.correct, b.n),
    })),
  };
}

function baselines(rows: Row[]) {
  const ms = rows.filter((r) => r.p.method === "calibrated_model");
  const alwaysFunc = ms.filter((r) => r.truth.class === "FUNC").length;
  const amMap: Record<string, SgeClass | null> = { likely_benign: "FUNC", likely_pathogenic: "LOF", ambiguous: null };
  let amCalls = 0, amCorrect = 0;
  for (const r of ms) {
    const c = r.v.am ? amMap[r.v.am.class] ?? null : null;
    if (c) {
      amCalls++;
      if (c === r.truth.class) amCorrect++;
    }
  }
  const ours = ms.filter((r) => r.p.predictedClass === r.truth.class).length;
  return {
    on: "missense test variants predicted by the model",
    n: ms.length,
    prelab_model_accuracy: ratio(ours, ms.length),
    always_FUNC_accuracy: ratio(alwaysFunc, ms.length),
    alphamissense_own_classes: { calls: amCalls, no_call_ambiguous: ms.length - amCalls, accuracy_on_calls: ratio(amCorrect, amCalls) },
  };
}

function groupBy(rows: Row[], key: (r: Row) => string) {
  const g: Record<string, Row[]> = {};
  for (const r of rows) (g[key(r)] ??= []).push(r);
  return Object.fromEntries(
    Object.entries(g)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, rs]) => {
        const m = classMetrics(rs);
        return [k, { n: m.n, predicted: m.predicted, abstained: m.abstained, accuracy: m.accuracy, true_class_counts: m.true_class_counts }];
      }),
  );
}

function main(): void {
  const seal = verifySeal();
  const sealed = JSON.parse(readFileSync(join(REPO_ROOT, SEALED_FILE), "utf8")) as { meta: Record<string, unknown>; predictions: SimResult[] };
  const labels = (JSON.parse(readFileSync(join(DATA_DIR, "test_labels.json"), "utf8")) as { labels: Labels }).labels;
  const byId = new Map(loadPublicVariants().variants.map((v) => [v.id, v]));

  const ids = new Set(sealed.predictions.map((p) => p.variantId));
  if (ids.size !== Object.keys(labels).length || [...ids].some((i) => !labels[i])) {
    throw new Error("sealed predictions and test labels cover different variants");
  }
  const rows: Row[] = sealed.predictions.map((p) => ({ p, truth: labels[p.variantId]!, v: byId.get(p.variantId)! }));

  const isVus = (r: Row) => /uncertain significance/i.test(String((r.v.clinvar as { significance?: string } | null)?.significance ?? ""));
  const vus = rows.filter(isVus);
  const missedLof = rows.filter((r) => r.p.status === "abstained" && r.truth.class === "LOF");

  const accuracy = {
    benchmark: "BRCA1 SGE (Findlay 2018) hidden test exons",
    modelVersion: sealed.meta.modelVersion,
    seal: { file: SEALED_FILE, sha256: seal.hash, commit: seal.commit, committedAt: seal.committedAt, sealedAt: sealed.meta.createdAt },
    evaluatedAt: new Date().toISOString(),
    overall: classMetrics(rows),
    by_type: groupBy(rows, (r) => r.v.type),
    by_method: groupBy(rows, (r) => r.p.method),
    missense: missenseExtras(rows),
    baselines: baselines(rows),
    missed_signal: {
      abstained_but_LOF: missedLof.length,
      by_type: Object.fromEntries(Object.entries(groupBy(missedLof, (r) => r.v.type)).map(([k, v]) => [k, v.n])),
    },
    clinvar_vus: classMetrics(vus),
    notes: [
      "Truth = SGE functional class (Findlay 2018), never ClinVar.",
      "The virtual result is a prediction; it is never counted as PS3/BS3 lab evidence.",
    ],
  };
  writeFileSync(join(REPO_ROOT, ACCURACY_FILE), JSON.stringify(accuracy, null, 2) + "\n", "utf8");

  const o = accuracy.overall;
  console.log(`Seal OK: ${seal.hash} (commit ${seal.commit.slice(0, 7)})`);
  console.log(`Overall: accuracy ${o.accuracy} on ${o.predicted} predicted; abstain rate ${o.abstain_rate}`);
  console.log(`Per class: ${JSON.stringify(o.per_class)}`);
  console.log(`Confusion (rows true FUNC/INT/LOF): ${JSON.stringify(o.confusion.matrix)}`);
  console.log(`By method: ${JSON.stringify(accuracy.by_method)}`);
  console.log(`Missense: ${JSON.stringify(accuracy.missense)}`);
  console.log(`Baselines: ${JSON.stringify(accuracy.baselines)}`);
  console.log(`Missed signal: ${JSON.stringify(accuracy.missed_signal)}`);
  console.log(`ClinVar VUS: n=${vus.length} accuracy ${accuracy.clinvar_vus.accuracy} predicted ${accuracy.clinvar_vus.predicted}`);
}

main();
