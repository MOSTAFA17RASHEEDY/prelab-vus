import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { tierFromPoints } from "./acmg.js";
import { buildEvidence, type EvidenceVariant } from "./evidence.js";
import { DEFAULT_FUNCTIONAL_STRENGTHS, whatIf, withRealResult } from "./worthIt.js";
import { PREDICTED_LABEL, type SimResult } from "./types.js";

const realVariants = (
  JSON.parse(readFileSync(new URL("../../data/variants_public.json", import.meta.url), "utf8")) as { variants: (EvidenceVariant & { split: string })[] }
).variants;
const byId = (id: string) => realVariants.find((v) => v.id === id)!;

const LOW_FAF = { ac: 2, an: 1_600_000, faf95_max: 2.8e-7, filters: [] as string[] };
function v(over: Partial<EvidenceVariant>): EvidenceVariant {
  return { id: "17:1:A:G", type: "missense", am: null, gnomad: LOW_FAF, clinvar: null, ...over };
}
const codes = (e: ReturnType<typeof buildEvidence>) => e.items.map((i) => `${i.code}:${i.strength}:${i.points}`);

describe("ACMG tiers (Tavtigian 2020)", () => {
  it("uses the published cut-offs at every edge", () => {
    const at: [number, string][] = [[10, "Pathogenic"], [9, "Likely pathogenic"], [6, "Likely pathogenic"], [5, "Uncertain significance"], [0, "Uncertain significance"], [-1, "Likely benign"], [-6, "Likely benign"], [-7, "Benign"]];
    for (const [p, t] of at) assert.equal(tierFromPoints(p), t, `${p}`);
    assert.throws(() => tierFromPoints(1.5));
  });
});

describe("evidence from existing data", () => {
  it("frequency: BA1 / BS1 / BS1_Supporting / PM2 on real gnomAD records (ENIGMA)", () => {
    const ba1 = buildEvidence(byId("17:43124076:G:A"));
    assert.equal(ba1.standAlone, "BA1");
    assert.equal(ba1.tier, "Benign");
    assert.equal(ba1.points, null);
    assert.deepEqual(codes(buildEvidence(byId("17:43124061:T:C"))), ["BS1:strong:-4"]);
    assert.ok(codes(buildEvidence(byId("17:43124077:C:T"))).includes("BS1:supporting:-1"));
    assert.deepEqual(codes(buildEvidence(byId("17:43124013:T:A"))), ["PM2:supporting:1"]); // absent from gnomAD
  });

  it("frequency: no code when gnomAD flags the variant or gives no FAF", () => {
    assert.deepEqual(codes(buildEvidence(v({ type: "synonymous", gnomad: { ac: 0, an: 1, faf95_max: null, filters: ["AC0"] } }))), []);
    assert.deepEqual(codes(buildEvidence(v({ type: "synonymous", gnomad: { ac: 1, an: 1, faf95_max: null, filters: [] } }))), []);
  });

  it("AlphaMissense: Bergquist 2025 bounds, weaker strength between rounded bounds", () => {
    const am = (score: number) => codes(buildEvidence(v({ am: { score } })));
    assert.deepEqual(am(0.99), ["PP3:strong:4"]);
    assert.deepEqual(am(0.9898), ["PP3:moderate:2"]); // (+3) interval and gap -> Moderate
    assert.deepEqual(am(0.906), ["PP3:moderate:2"]);
    assert.deepEqual(am(0.9059), ["PP3:supporting:1"]);
    assert.deepEqual(am(0.792), ["PP3:supporting:1"]);
    assert.deepEqual(am(0.7915), []);
    assert.deepEqual(am(0.17), []);
    assert.deepEqual(am(0.169), ["BP4:supporting:-1"]);
    assert.deepEqual(am(0.0991), ["BP4:supporting:-1"]);
    assert.deepEqual(am(0.099), ["BP4:moderate:-2"]);
    assert.deepEqual(am(0.03), ["BP4:moderate:-2"]); // (-3) interval -> Moderate
  });

  it("AlphaMissense is used for missense only", () => {
    assert.deepEqual(codes(buildEvidence(v({ type: "synonymous", am: { score: 0.999 } }))), []);
  });

  it("ClinVar is shown, never scored; null variants list PVS1 as not evaluated", () => {
    const e = buildEvidence(v({ type: "nonsense", clinvar: { variation_id: "1", significance: "Pathogenic", review_status: "reviewed by expert panel" } }));
    assert.equal(e.points, 0);
    assert.equal(e.clinvar?.expertReviewed, true);
    assert.match(e.notEvaluated[0]!, /PVS1/);
  });

  it("never reads lab (SGE) results", () => {
    const withSge = { ...byId("17:43124013:T:A") };
    const a = buildEvidence(withSge);
    const b = buildEvidence({ ...withSge, sge: { score: 5, class: "FUNC" } } as EvidenceVariant);
    assert.deepEqual(a, b);
  });

  it("runs on every real variant without errors", () => {
    for (const x of realVariants) buildEvidence(x);
  });
});

function predicted(id: string, probs: { FUNC: number; INT: number; LOF: number } | null): SimResult {
  return {
    variantId: id, experiment: "cell_function_assay", status: probs ? "predicted" : "abstained", method: probs ? "calibrated_model" : "none",
    predictedClass: probs ? "LOF" : null, predictedScoreInterval: null, confidence: null, classProbabilities: probs,
    reason: "", caveats: [], evidenceIds: [], modelVersion: "calib-v1", label: PREDICTED_LABEL,
  };
}

describe("what-if: is the experiment worth it?", () => {
  it("VUS that a non-functional result would push to Likely pathogenic", () => {
    const ev = buildEvidence(v({ am: { score: 0.995 }, gnomad: null })); // PP3 Strong 4 + PM2 1 = 5
    assert.equal(ev.points, 5);
    const w = whatIf(ev);
    assert.equal(w.currentTier, "Uncertain significance");
    assert.deepEqual([w.ifNonFunctional.code, w.ifNonFunctional.points, w.ifNonFunctional.tier], ["PS3", 9, "Likely pathogenic"]);
    assert.deepEqual([w.ifFunctional.code, w.ifFunctional.points, w.ifFunctional.tier], ["BS3", 1, "Uncertain significance"]);
    assert.equal(w.ifIntermediate.changesTier, false);
    assert.equal(w.worth_it, true);
    assert.match(w.reason, /non-functional result would move it to Likely pathogenic/);
  });

  it("Likely benign that a functional result would push to Benign", () => {
    const ev = buildEvidence(v({ am: { score: 0.05 }, gnomad: { ac: 30, an: 1_600_000, faf95_max: 0.0002, filters: [] } })); // BS1 -4, BP4 -2
    assert.equal(ev.points, -6);
    const w = whatIf(ev);
    assert.equal(w.ifFunctional.tier, "Benign");
    assert.equal(w.ifNonFunctional.points, -2); // -6 + 4: still Likely benign
    assert.equal(w.ifNonFunctional.changesTier, false);
    assert.equal(w.worth_it, true);
  });

  it("won't move: weak strengths that cannot leave VUS", () => {
    const ev = buildEvidence(v({ am: { score: 0.5 }, gnomad: null })); // PM2 only = 1
    const w = whatIf(ev, { ps3: "supporting", bs3: "supporting" });
    assert.equal(w.ifNonFunctional.tier, "Uncertain significance");
    assert.equal(w.ifFunctional.tier, "Uncertain significance");
    assert.equal(w.worth_it, false);
    assert.match(w.reason, /Not worth it/);
  });

  it("won't move: BA1 is stand-alone", () => {
    const w = whatIf(buildEvidence(byId("17:43124076:G:A")));
    assert.equal(w.worth_it, false);
    assert.equal(w.ifNonFunctional.changesTier, false);
    assert.match(w.reason, /BA1/);
  });

  it("strength is a setting; very strong PS3 reaches Pathogenic", () => {
    const ev = buildEvidence(v({ am: { score: 0.995 }, gnomad: null }));
    assert.equal(whatIf(ev, { ps3: "very_strong", bs3: "strong" }).ifNonFunctional.tier, "Pathogenic");
    assert.throws(() => whatIf(ev, { ps3: "strong", bs3: "very_strong" as never }));
    assert.deepEqual(DEFAULT_FUNCTIONAL_STRENGTHS, { ps3: "strong", bs3: "strong" });
  });

  it("the virtual result never adds points, it only estimates the chance of a tier change", () => {
    const ev = buildEvidence(v({ id: "17:9:C:T", am: { score: 0.995 }, gnomad: null }));
    const w = whatIf(ev, DEFAULT_FUNCTIONAL_STRENGTHS, predicted("17:9:C:T", { FUNC: 0.2, INT: 0.1, LOF: 0.7 }));
    assert.equal(w.currentPoints, 5);
    assert.equal(w.predictedChanceOfTierChange, 0.7);
    assert.equal(whatIf(ev, DEFAULT_FUNCTIONAL_STRENGTHS, predicted("17:9:C:T", null)).predictedChanceOfTierChange, null);
    assert.throws(() => whatIf(ev, DEFAULT_FUNCTIONAL_STRENGTHS, predicted("17:8:C:T", { FUNC: 1, INT: 0, LOF: 0 })));
  });

  it("only a real result adds PS3/BS3, once; INT adds nothing", () => {
    const ev = buildEvidence(v({ am: { score: 0.995 }, gnomad: null }));
    const after = withRealResult(ev, { class: "LOF", source: "demo_reveal" });
    assert.equal(after.points, 9);
    assert.equal(after.tier, "Likely pathogenic");
    assert.equal(withRealResult(ev, { class: "INT", source: "user_entry" }).points, 5);
    assert.throws(() => withRealResult(after, { class: "LOF", source: "demo_reveal" }), /counted twice/);
    assert.throws(() => withRealResult(ev, predicted("17:1:A:G", { FUNC: 0, INT: 0, LOF: 1 }) as never), /never lab evidence/);
  });
});
