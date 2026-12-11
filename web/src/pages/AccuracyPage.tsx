import { Link } from "react-router-dom";

import { Button, ClassTag, cx, ErrorBox, Hash, Icon, Label, Loading, Mono, PageTitle, SectionHead, Stat } from "../components/ui";
import { getAccuracy, getMeta } from "../lib/api";
import { REPO_URL } from "../lib/config";
import { dateTime, score } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { lockStore, useLocksVersion } from "../lib/locks";
import type { Accuracy, SgeClass } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { summarizeOutcomes } from "../shared/record.js";

export function AccuracyPage() {
  const { s } = useI18n();
  const acc = useAsync(getAccuracy, []);
  return (
    <div>
      <PageTitle title={s.acc.title} lead={s.acc.lead} />
      {acc.loading && <Loading />}
      {acc.error && <ErrorBox error={acc.error} onRetry={acc.reload} />}
      {acc.data && (
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-12">
            <Benchmark a={acc.data} />
            <LabResults />
          </div>
          <aside className="space-y-10">
            <Seal a={acc.data} />
            <Yours />
          </aside>
        </div>
      )}
    </div>
  );
}

function Confusion({ labels, matrix }: { labels: SgeClass[]; matrix: number[][] }) {
  const { s, num } = useI18n();
  return (
    <div dir="ltr" className="overflow-x-auto">
      <table className="border-collapse font-sans text-body-sm">
        <thead>
          <tr>
            <th className="p-2 text-start text-label-sm font-semibold uppercase text-ink-muted">
              {s.acc.labRow} ↓ / {s.acc.predCol} →
            </th>
            {labels.map((c) => (
              <th key={c} className="min-w-24 border-b border-ink p-2 text-start font-normal">
                <ClassTag cls={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => {
            const total = row.reduce((x, y) => x + y, 0);
            return (
              <tr key={labels[i]}>
                <th className="border-e border-ink p-2 pe-4 text-start font-normal">
                  <ClassTag cls={labels[i]!} />
                </th>
                {row.map((n, j) => {
                  const share = total ? n / total : 0;
                  return (
                    <td
                      key={j}
                      title={`${n} of ${total} lab-${labels[i]} variants were predicted ${labels[j]}`}
                      className={cx("border border-surface p-0 text-center", i === j && "outline outline-1 -outline-offset-2 outline-ink")}
                      style={{ background: `color-mix(in srgb, var(--color-verified) ${Math.round(share * 70)}%, var(--color-canvas))` }}
                    >
                      <div className={cx("px-3 py-3 font-mono text-code-md", share > 0.55 ? "font-semibold text-white" : "text-ink")}>{num(n)}</div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Benchmark({ a }: { a: Accuracy }) {
  const { s, pct, num } = useI18n();
  const o = a.overall;
  const types = Object.entries(a.by_type).sort((x, y) => y[1].n - x[1].n);
  return (
    <div className="min-w-0 space-y-12">
      <section>
        <SectionHead n="01" title={s.acc.benchTitle} right={<Mono>{a.modelVersion}</Mono>} />
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
          <Stat label={s.acc.accuracy} value={pct(o.accuracy)} sub={`${num(o.confusion.matrix.reduce((t, row, i) => t + (row[i] ?? 0), 0))} / ${num(o.predicted)}`} />
          <Stat label={s.acc.predicted} value={num(o.predicted)} sub={`${pct(1 - o.abstain_rate)}`} />
          <Stat label={s.acc.abstain} value={pct(o.abstain_rate)} sub={num(o.n - o.predicted)} />
        </div>
        <p className="mt-5 max-w-2xl border-s-2 border-attention ps-3 font-sans text-body-sm text-ink-muted">{s.acc.missed(a.missed_signal.abstained_but_LOF)}</p>
      </section>

      <section>
        <SectionHead n="02" title={s.acc.confusion} />
        <Confusion labels={o.confusion.rows_true_cols_pred} matrix={o.confusion.matrix} />
        <p className="mt-3 font-sans text-body-sm text-ink-muted">{s.acc.confusionNote}</p>
      </section>

      <section>
        <SectionHead n="03" title={s.acc.byType} />
        <table className="w-full border-collapse font-sans text-body-sm">
          <thead>
            <tr className="border-b border-ink">
              {[s.acc.cols.type, s.acc.cols.n, s.acc.cols.predicted, s.acc.cols.accuracy].map((h, i) => (
                <th key={h} className={cx("py-2 text-label-sm font-semibold uppercase text-ink-muted", i === 0 ? "text-start" : "text-end")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {types.map(([t, v]) => (
              <tr key={t} className="border-b border-hairline">
                <td className="py-2 text-ink">{s.labels.types[t] ?? t}</td>
                <td className="py-2 text-end">
                  <Mono>{num(v.n)}</Mono>
                </td>
                <td className="py-2 text-end">
                  <Mono>{num(v.predicted)}</Mono>
                </td>
                <td className="py-2 text-end">
                  <Mono className={v.accuracy === null ? "text-ink-muted" : "text-ink"}>{v.accuracy === null ? "—" : pct(v.accuracy)}</Mono>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-10 md:grid-cols-2">
        <div>
          <SectionHead n="04" title={s.acc.baselines} />
          <BaselineBars
            rows={[
              { label: s.acc.baselineRows.prelab, v: a.baselines.prelab_model_accuracy, strong: true },
              { label: s.acc.baselineRows.always, v: a.baselines.always_FUNC_accuracy },
              { label: s.acc.baselineRows.am, v: a.baselines.alphamissense_own_classes.accuracy_on_calls },
            ]}
          />
          <p className="mt-2 font-sans text-body-sm text-ink-muted">n = {num(a.baselines.n)}</p>
        </div>
        <div>
          <SectionHead n="05" title={s.acc.calibration} />
          <p className="font-sans text-body-sm text-ink">{s.acc.coverage(pct(a.missense.interval_coverage), pct(a.missense.interval_target, 0))}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-sans text-body-sm">
            <dt className="text-ink-muted">{s.acc.brier}</dt>
            <dd>
              <Mono>{a.missense.brier_score.toFixed(3)}</Mono>
            </dd>
            <dt className="text-ink-muted">{s.acc.logloss}</dt>
            <dd>
              <Mono>{a.missense.log_loss.toFixed(3)}</Mono>
            </dd>
          </dl>
        </div>
      </section>

      <section>
        <SectionHead n="06" title={s.acc.vus} />
        <p className="mb-4 font-serif text-body-lg text-ink">{s.acc.vusLine(pct(a.clinvar_vus.accuracy), a.clinvar_vus.predicted, a.clinvar_vus.n)}</p>
        <Confusion labels={a.clinvar_vus.confusion.rows_true_cols_pred} matrix={a.clinvar_vus.confusion.matrix} />
      </section>
    </div>
  );
}

/** Three accuracies on one 0-100% scale: one series, one colour; the model's row is emphasised. */
function BaselineBars({ rows }: { rows: { label: string; v: number; strong?: boolean }[] }) {
  const { pct } = useI18n();
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${pct(r.v)}`}>
          <div className="mb-1 flex justify-between gap-3 font-sans text-body-sm">
            <span className={r.strong ? "font-semibold text-ink" : "text-ink-muted"}>{r.label}</span>
            <Mono className="text-ink">{pct(r.v)}</Mono>
          </div>
          <div className="h-2 bg-hairline/70">
            <div className={cx("h-full", r.strong ? "bg-verified" : "bg-ink-muted/60")} style={{ width: `${r.v * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Seal({ a }: { a: Accuracy }) {
  const { s } = useI18n();
  return (
    <section className="border border-ink bg-surface p-5">
      <SectionHead title={s.acc.sealTitle} />
      <p className="font-serif text-body-md text-ink-muted">{s.acc.sealBody}</p>
      <dl className="mt-4 space-y-2 font-sans text-body-sm">
        <div>
          <dt className="text-label-sm uppercase text-ink-muted">SHA-256</dt>
          <dd>
            <Mono className="text-code-sm break-all text-ink">{a.seal.sha256}</Mono>
          </dd>
        </div>
        <div>
          <dt className="text-label-sm uppercase text-ink-muted">{s.acc.commit}</dt>
          <dd>
            {REPO_URL ? (
              <a className="text-verified hover:underline" href={`${REPO_URL}/commit/${a.seal.commit}`} target="_blank" rel="noreferrer">
                <Mono className="text-code-sm">{a.seal.commit}</Mono>
              </a>
            ) : (
              <Mono className="text-code-sm break-all">{a.seal.commit}</Mono>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-label-sm uppercase text-ink-muted">{s.acc.sealedAt}</dt>
          <dd>
            <Mono className="text-code-sm">{dateTime(a.seal.sealedAt)}</Mono>
          </dd>
        </div>
        <div>
          <dt className="text-label-sm uppercase text-ink-muted">{s.acc.evaluatedAt}</dt>
          <dd>
            <Mono className="text-code-sm">{dateTime(a.evaluatedAt)}</Mono>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function Yours() {
  const { s, pct } = useI18n();
  useLocksVersion();
  // Demo reveals of hidden 2018 results only; entered lab results have their own section.
  const reveals = lockStore.reveals().filter((r) => r.real.source === "demo_reveal");
  const sum = summarizeOutcomes(reveals.map((r) => r.outcome));
  return (
    <section>
      <SectionHead title={s.acc.yoursTitle} />
      {reveals.length === 0 ? (
        <p className="font-sans text-body-sm text-ink-muted">{s.acc.yoursEmpty}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4">
            <Stat label={s.acc.accuracy} value={pct(sum.accuracy)} sub={`${sum.match} / ${sum.match + sum.partial + sum.mismatch}`} />
            <div className="space-y-0.5 self-end font-sans text-body-sm text-ink-muted">
              <div>
                {s.reveal.outcome.match}: <Mono className="text-ink">{sum.match}</Mono>
              </div>
              <div>
                {s.reveal.outcome.partial}: <Mono className="text-ink">{sum.partial}</Mono>
              </div>
              <div>
                {s.reveal.outcome.mismatch}: <Mono className="text-ink">{sum.mismatch}</Mono>
              </div>
              <div>
                {s.reveal.outcome["n/a"]}: <Mono className="text-ink">{sum.notApplicable}</Mono>
              </div>
            </div>
          </div>
          <ul className="border-t border-hairline">
            {[...reveals].reverse().map((r) => (
              <li key={r.lockSha256} className="grid grid-cols-[1fr_auto] gap-2 border-b border-hairline py-2 font-sans text-body-sm">
                <Link to={`/v/${r.variantId}/reveal`} className="text-ink hover:text-verified">
                  <Mono className="text-code-sm">{r.variantId}</Mono>
                </Link>
                <span className="text-ink">{s.reveal.outcome[r.outcome]}</span>
                <span className="col-span-2 text-label-md text-ink-muted">
                  PREDICTED <Mono>{r.predictedClass ?? "—"}</Mono> · Lab <Mono>{r.real.class}</Mono> · <Hash value={r.lockSha256} n={8} />
                </span>
              </li>
            ))}
          </ul>
          <Label className="mt-3">{s.acc.never}</Label>
        </>
      )}
    </section>
  );
}

/** Phase 7b, part D: lab results the visitor entered, the export for retraining, and how a new model version is made. */
function LabResults() {
  const { s } = useI18n();
  useLocksVersion();
  const meta = useAsync(getMeta, []);
  const entered = lockStore.reveals().filter((r) => r.real.source === "user_entry");
  const locks = lockStore.locks();

  const download = () => {
    const results = entered.map((r) => {
      const l = locks.find((x) => x.sha256 === r.lockSha256);
      return {
        variantId: r.variantId,
        real: { class: r.real.class, score: r.real.score ?? null },
        assay: r.real.score == null ? "class_only" : "sge_scale",
        lockSha256: r.lockSha256,
        lockedAt: l?.lockedAt ?? null,
        predicted: { class: r.predictedClass, modelVersion: r.modelVersion },
        outcome: r.outcome,
        enteredAt: r.revealedAt,
      };
    });
    const doc = { format: "prelab-lab-results", version: 1, exportedAt: new Date().toISOString(), note: "Variant IDs and lab results only. For scripts/retrain.py.", results };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
    a.download = "prelab-lab-results.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section>
      <SectionHead n="07" title={s.loop.title} />
      <p className="mb-4 font-serif text-body-md text-ink-muted">{s.loop.lead}</p>
      {entered.length === 0 ? (
        <p className="border border-dashed border-hairline-strong p-4 font-sans text-body-sm text-ink-muted">{s.loop.empty}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-sans text-body-sm">
              <thead>
                <tr className="border-b border-ink text-start">
                  {[s.acc.yoursCols.variant, s.acc.yoursCols.predicted, s.acc.yoursCols.lab, s.acc.yoursCols.outcome, s.acc.yoursCols.when].map((h) => (
                    <th key={h} className="py-2 pe-3 text-start font-sans text-label-sm font-semibold uppercase text-ink-muted">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...entered].reverse().map((r) => (
                  <tr key={r.lockSha256} className="border-b border-hairline">
                    <td className="py-2 pe-3">
                      <Link to={`/v/${r.variantId}/reveal`} className="text-ink hover:text-verified">
                        <Mono className="text-code-sm">{r.variantId}</Mono>
                      </Link>
                    </td>
                    <td className="py-2 pe-3">
                      <ClassTag cls={r.predictedClass} />
                    </td>
                    <td className="py-2 pe-3">
                      <ClassTag cls={r.real.class} /> {r.real.score != null && <Mono className="text-code-sm text-ink-muted">{score(r.real.score)}</Mono>}
                    </td>
                    <td className="py-2 pe-3 text-ink">{s.reveal.outcome[r.outcome]}</td>
                    <td className="py-2 pe-3">
                      <Mono className="text-code-sm text-ink-muted">{dateTime(r.revealedAt).slice(0, 10)}</Mono>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button variant="secondary" onClick={download}>
              <Icon name="download" />
              {s.loop.download}
            </Button>
            <span className="font-sans text-label-md text-ink-muted">{s.loop.downloadNote}</span>
          </div>
        </>
      )}

      <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div>
          <Label className="mb-3">{s.loop.howTitle}</Label>
          <ol className="border-t border-hairline">
            {s.loop.how.map((step, i) => (
              <li key={i} className="grid grid-cols-[2rem_1fr] gap-2 border-b border-hairline py-2.5 font-sans text-body-sm text-ink">
                <Mono className="text-code-sm text-ink-muted">{String(i + 1).padStart(2, "0")}</Mono>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <Label className="mb-3">{s.loop.versions}</Label>
          {meta.data && (
            <div className="border border-ink bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <Mono className="text-code-md font-semibold text-ink">{meta.data.model.version}</Mono>
                <span className="border border-verified px-1.5 font-sans text-label-sm font-semibold uppercase text-verified">{s.loop.live}</span>
              </div>
              <p className="mt-2 font-sans text-body-sm text-ink-muted">{s.loop.v1(meta.data.model.missenseN, meta.data.model.trainExons.length)}</p>
            </div>
          )}
          <p className="mt-2 border border-dashed border-hairline-strong p-3 font-sans text-body-sm text-ink-muted">{s.loop.noNew}</p>
        </div>
      </div>
    </section>
  );
}
