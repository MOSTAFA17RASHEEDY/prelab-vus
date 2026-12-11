// Phase 3, step 1-2: predict every TEST variant from public data only, then seal.
//
//   npm run seal      (in server/)
//
// Writes server/data/sealed_predictions.json (canonical JSON) and SEAL.md with
// its SHA-256. This script never opens test_labels.json. The test variants come
// from variants_public.json, where their "sge" field is null, and the simulator
// input type has no lab or ClinVar fields anyway.
// After running: COMMIT both files before running `npm run evaluate`.

import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { loadCalibration, loadPublicVariants } from "../data/load.js";
import { sha256Hex } from "../lib/nodeHash.js";
import { canonicalJson } from "../shared/canonical.js";
import { cellFunctionAssay } from "../sim/index.js";
import { DATA_DIR, REPO_ROOT, SEALED_FILE, SEAL_MD } from "./paths.js";

function git(cmd: string): string {
  return execSync(`git ${cmd}`, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
}

function main(): void {
  if (existsSync(join(REPO_ROOT, SEALED_FILE))) {
    throw new Error(`${SEALED_FILE} already exists. A seal is written once; delete it only if it was never committed.`);
  }
  const dirty = git("status --porcelain -- server/src server/data/calibration.json server/data/variants_public.json");
  if (dirty) throw new Error(`Commit the simulator code and inputs first; uncommitted changes:\n${dirty}`);

  const cal = loadCalibration();
  const pub = loadPublicVariants();
  const test = pub.variants.filter((v) => v.split === "test");
  if (test.some((v) => v.sge !== null)) throw new Error("test variant with a visible label in the public file");

  const predictions = test
    .map((v) => cellFunctionAssay(v, cal))
    .sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));

  const fileHash = (name: string) => sha256Hex(readFileSync(join(DATA_DIR, name)));
  const sealed = {
    meta: {
      purpose: "PreLab sealed benchmark: virtual cell function assay predictions for every hidden test variant",
      createdAt: new Date().toISOString(),
      modelVersion: cal.modelVersion,
      codeCommit: git("rev-parse HEAD"),
      inputs: {
        "variants_public.json": fileHash("variants_public.json"),
        "calibration.json": fileHash("calibration.json"),
      },
      testExons: [...new Set(test.map((v) => v.exon))].sort((a, b) => a - b),
      n: predictions.length,
      labelsRead: false,
      note: "Made from public data only. test_labels.json was not opened.",
    },
    predictions,
  };
  const body = canonicalJson(sealed) + "\n";
  const hash = sha256Hex(body);
  writeFileSync(join(REPO_ROOT, SEALED_FILE), body, "utf8");

  const counts: Record<string, number> = {};
  for (const p of predictions) counts[p.predictedClass ?? "ABSTAIN"] = (counts[p.predictedClass ?? "ABSTAIN"] ?? 0) + 1;

  const md = `# SEAL — PreLab sealed benchmark

The virtual experiment's predictions for every hidden test variant were made
and sealed **before** the real lab results were read.

| | |
|---|---|
| File | \`${SEALED_FILE}\` |
| SHA-256 | \`${hash}\` |
| Sealed at (UTC) | ${sealed.meta.createdAt} |
| Model | \`${cal.modelVersion}\` |
| Simulator code commit | \`${sealed.meta.codeCommit}\` |
| variants_public.json SHA-256 | \`${sealed.meta.inputs["variants_public.json"]}\` |
| calibration.json SHA-256 | \`${sealed.meta.inputs["calibration.json"]}\` |
| Test variants | ${predictions.length} (exons ${sealed.meta.testExons.join(", ")}) |
| Predicted classes | ${Object.entries(counts).sort().map(([k, n]) => `${k} ${n}`).join(", ")} |

## How to check it

1. \`git log --follow -- ${SEALED_FILE}\`: the seal commit comes **before** the
   commit that adds \`server/data/accuracy.json\`.
2. \`sha256sum ${SEALED_FILE}\` must print the hash above.
3. The file is canonical JSON (sorted keys, no spaces), so rebuilding it from
   the same inputs and code gives the same bytes, except \`createdAt\`.

## Evaluation plan (fixed now, before the reveal)

Computed by \`server/src/bench/evaluate.ts\`, committed together with this seal:

- **Overall:** accuracy on predicted variants, and the abstain rate.
- **Per class (FUNC / INT / LOF):** sensitivity, specificity, precision, and
  the 3×3 confusion matrix.
- **Per variant type and per method** (model / rule).
- **Missense:** how often the 80% score interval contains the real score;
  Brier score; log loss; confidence vs. accuracy in bins.
- **Baselines on the same variants:**
  - always FUNC;
  - AlphaMissense's own classes (likely_benign → FUNC, likely_pathogenic → LOF,
    ambiguous → no call).
- **Missed signal:** abstained variants whose real result is LOF.
- **Test variants that are VUS in ClinVar** (the cases that matter most): how
  many, and the same metrics on them.

Results are reported as they come, even if they are weak.
`;
  writeFileSync(join(REPO_ROOT, SEAL_MD), md, "utf8");

  console.log(`Sealed ${predictions.length} predictions`);
  console.log(`SHA-256 ${hash}`);
  console.log(`Predicted: ${JSON.stringify(counts)}`);
  console.log(`Next: git add ${SEALED_FILE} ${SEAL_MD} && git commit, THEN npm run evaluate`);
}

main();
