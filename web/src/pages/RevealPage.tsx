import { useEffect, useState } from "react";

import { classOf, ScoreScale } from "../components/ScoreScale";
import { Button, ButtonLink, ClassTag, cx, ErrorBox, Hash, Icon, Label, Loading, Mono, PredictedTag, SectionHead, TierBadge } from "../components/ui";
import { getAccuracy, reveal as apiReveal } from "../lib/api";
import { score } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { lockStore, notifyLocksChanged } from "../lib/locks";
import { getRevealDetail, getStrengths, setRevealDetail } from "../lib/storage";
import type { Meta, RevealResponse, SgeClass, VariantDetail } from "../lib/types";
import type { Outcome, RealResult } from "../shared/compare.js";
import { buildEvidence, type EvidenceVariant } from "../shared/evidence.js";
import type { LockRecord } from "../shared/lock.js";
import { SGE_CLASSES } from "../shared/types.js";
import { withRealResult } from "../shared/worthIt.js";
import { useCase } from "./CaseLayout";

/**
 * A lab result the visitor entered (Phase 7b, part C): compared in THIS
 * browser with the shared code, write-once, stored in localStorage only.
 * The server is not involved and keeps nothing.
 */
async function compareEntered(lock: LockRecord, real: RealResult, variant: VariantDetail, meta: Meta): Promise<RevealResponse> {
  const acc = await getAccuracy().catch(() => null);
  // Benchmark accuracy was measured inside the tested exons only: do not quote it elsewhere.
  const bench = meta.testedExons.includes(variant.exon) ? (acc?.by_method[lock.prediction.method]?.accuracy ?? null) : null;
  const { comparison, reveal } = await lockStore.reveal(lock.sha256, real, { benchmarkAccuracyForMethod: bench });
  const before = buildEvidence(variant as unknown as EvidenceVariant);
  const after = withRealResult(before, reveal.real, getStrengths());
  return {
    lockSha256: lock.sha256,
    real: reveal.real,
    fairTest: true,
    comparison,
    evidence: { before: { points: before.points, tier: before.tier }, after: { points: after.points, tier: after.tier, added: after.items.filter((i) => i.code === "PS3" || i.code === "BS3") } },
    auditEvents: [],
  };
}

const OUTCOME_STYLE: Record<Outcome, { icon: string; cls: string }> = {
  match: { icon: "check_circle", cls: "border-verified text-verified" },
  partial: { icon: "change_circle", cls: "border-attention text-attention-ink" },
  mismatch: { icon: "cancel", cls: "border-alert text-alert" },
  "n/a": { icon: "remove_circle_outline", cls: "border-ink-muted text-ink-muted" },
};

export function RevealPage() {
  const { variant, lock, reveal, meta } = useCase();
  const open = variant.split === "open";
  const { s } = useI18n();
  const [detail, setDetail] = useState<RevealResponse | null>(() => (lock ? getRevealDetail<RevealResponse>(lock.sha256) : null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  const doReveal = async (l: LockRecord, entered?: RealResult) => {
    setBusy(true);
    setErr(null);
    try {
      if (open) {
        // Re-open an earlier entry, or compare a new one. Never sent to the server.
        const real = entered ?? reveal?.real;
        if (!real) return;
        const res = await compareEntered(l, real, variant, meta);
        setRevealDetail(l.sha256, res);
        setDetail(res);
        notifyLocksChanged();
        return;
      }
      const res = await apiReveal(l, getStrengths());
      const acc = await getAccuracy().catch(() => null);
      // The browser's own record: write-once, compared with the shared code.
      await lockStore.reveal(l.sha256, res.real, { benchmarkAccuracyForMethod: acc?.by_method[l.prediction.method]?.accuracy ?? null });
      setRevealDetail(l.sha256, res);
      setDetail(res);
      notifyLocksChanged();
    } catch (e) {
      setErr(e instanceof Error ? e : new Error(String(e)));
    } finally {
      setBusy(false);
    }
  };

  // Revealed earlier but the details were cleared: fetch them again (same answer).
  useEffect(() => {
    if (lock && reveal && !detail && !busy) void doReveal(lock);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock?.sha256, Boolean(reveal)]);

  if (!lock) {
    return (
      <div className="max-w-xl border border-hairline bg-surface p-6">
        <div className="mb-2 flex items-center gap-2 font-sans text-label-md font-semibold uppercase text-ink">
          <Icon name="lock_open" />
          {s.result.lockTitle}
        </div>
        <p className="mb-5 font-serif text-body-lg text-ink-muted">{open ? s.entry.needLock : s.reveal.needLock}</p>
        <ButtonLink to={`/v/${variant.id}/result`} variant="secondary">
          {s.reveal.toLock}
        </ButtonLink>
      </div>
    );
  }

  if (!detail) {
    if (reveal || busy) return <Loading />;
    if (open) return <LabEntry meta={meta} busy={busy} err={err} onSubmit={(real) => void doReveal(lock, real)} />;
    return (
      <div className="max-w-xl">
        <div className="frame-lab p-6">
          <div className="mb-3 flex items-center gap-2 font-sans text-label-md font-semibold uppercase text-ink">
            <Icon name="lock" />
            {s.reveal.sealedTitle}
          </div>
          <p className="font-serif text-body-lg text-ink">{variant.hiddenLabResult ? s.reveal.sealedBody : s.reveal.trainBody}</p>
          <div className="mt-4 font-sans text-body-sm text-ink-muted">
            SHA-256 <Hash value={lock.sha256} />
          </div>
          <Button className="mt-6 w-full" onClick={() => void doReveal(lock)}>
            <Icon name="visibility" />
            {s.reveal.btn}
          </Button>
        </div>
        {err && (
          <div className="mt-4">
            <ErrorBox error={err} />
          </div>
        )}
      </div>
    );
  }

  return <Revealed lock={lock} d={detail} />;
}

function Revealed({ lock, d }: { lock: LockRecord; d: RevealResponse }) {
  const { s, pct } = useI18n();
  const { meta } = useCase();
  const p = lock.prediction;
  const c = d.comparison;
  const st = OUTCOME_STYLE[c.outcome];
  const ev = d.evidence;
  const changed = ev.before.tier !== ev.after.tier;

  return (
    <div className="space-y-10">
      <section className={cx("flex flex-wrap items-start gap-4 border-s-4 bg-surface p-5", st.cls)}>
        <Icon name={st.icon} className="text-[32px]!" />
        <div className="min-w-0 flex-1">
          <div className="font-serif text-headline-lg font-semibold">{s.reveal.outcome[c.outcome]}</div>
          <p dir="ltr" className="mt-1 text-left font-sans text-body-md text-ink">
            {c.summary}
          </p>
          {d.real.source === "user_entry" && (
            <p className="mt-2 inline-flex items-center gap-1.5 font-sans text-label-md font-semibold text-ink-muted">
              <Icon name="edit_note" />
              {s.entry.entered}
            </p>
          )}
          {!d.fairTest && (
            <p className="mt-2 inline-flex items-center gap-1.5 font-sans text-label-md font-semibold text-attention-ink">
              <Icon name="warning" />
              {s.reveal.notFair}
            </p>
          )}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="frame-predicted p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Label>{s.reveal.predictedSide}</Label>
            <PredictedTag />
          </div>
          <ClassTag cls={p.predictedClass} size="lg" />
          <div className="mt-3 space-y-1 font-sans text-body-sm text-ink-muted">
            {p.predictedScoreInterval && (
              <div>
                {s.result.interval}: <Mono className="text-ink">{`${score(p.predictedScoreInterval[0])} … ${score(p.predictedScoreInterval[1])}`}</Mono>
              </div>
            )}
            {p.confidence !== null && (
              <div>
                {s.result.confidence}: <Mono className="text-ink">{pct(p.confidence)}</Mono>
              </div>
            )}
            <div>
              <Icon name="lock" /> <Hash value={lock.sha256} n={12} />
            </div>
          </div>
        </div>
        <div className="frame-lab p-5">
          <Label className="mb-3">{d.real.source === "user_entry" ? s.entry.labSide : s.reveal.labSide}</Label>
          <ClassTag cls={d.real.class} size="lg" />
          <div className="mt-3 font-sans text-body-sm text-ink-muted">
            {s.reveal.score}: <Mono className="text-ink">{typeof d.real.score === "number" ? score(d.real.score) : "—"}</Mono>
          </div>
          {c.scoreInInterval !== null && <div className="mt-1 font-sans text-body-sm text-ink">{c.scoreInInterval ? s.reveal.inRange : s.reveal.outRange}</div>}
        </div>
      </section>

      <section>
        <SectionHead n="01" title={s.result.scaleTitle} />
        <ScoreScale meta={meta} interval={p.predictedScoreInterval} lab={typeof d.real.score === "number" ? { score: d.real.score, cls: d.real.class } : null} />
      </section>

      {c.triage.length > 0 && (
        <section>
          <SectionHead n="02" title={s.reveal.triageTitle} />
          <ol className="border-t border-hairline">
            {c.triage.map((t, i) => (
              <li key={t.id} className="grid gap-1 border-b border-hairline py-3 sm:grid-cols-[2rem_16rem_1fr]">
                <Mono className="text-code-sm text-ink-muted">{String(i + 1).padStart(2, "0")}</Mono>
                <span className="font-sans text-label-lg font-semibold text-ink">{s.reveal.triage[t.id]}</span>
                <span dir="ltr" className="text-left font-sans text-body-sm text-ink-muted">
                  {t.detail}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <SectionHead n={c.triage.length > 0 ? "03" : "02"} title={s.reveal.evidenceTitle} />
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <Label className="mb-1">{s.reveal.before}</Label>
            <TierBadge tier={ev.before.tier} points={ev.before.points} />
          </div>
          <Icon name="arrow_forward" className={cx("rtl:rotate-180", changed ? "text-verified" : "text-ink-muted")} />
          <div>
            <Label className="mb-1">{s.reveal.after}</Label>
            <TierBadge tier={ev.after.tier} points={ev.after.points} />
          </div>
        </div>
        <ul className="mt-4 border-t border-hairline">
          {ev.after.added.map((it) => (
            <li key={it.code} className="grid grid-cols-[9.5rem_2.5rem_1fr] gap-3 border-b border-hairline py-2.5 font-sans text-body-sm">
              <Mono className="font-semibold text-ink">
                {it.code}
                {it.strength ? `_${it.strength}` : ""}
              </Mono>
              <Mono>{`${it.points > 0 ? "+" : ""}${it.points}`}</Mono>
              <span dir="ltr" className="text-left text-ink">
                {it.reason}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center gap-2 font-sans text-label-md text-ink-muted">
          <Icon name="history" />
          {s.reveal.recorded}
        </p>
      </section>
    </div>
  );
}

function LabEntry({ meta, busy, err, onSubmit }: { meta: Meta; busy: boolean; err: Error | null; onSubmit: (r: RealResult) => void }) {
  const { s } = useI18n();
  const [mode, setMode] = useState<"score" | "class">("score");
  const [raw, setRaw] = useState("");
  const [cls, setCls] = useState<SgeClass | null>(null);
  const [sure, setSure] = useState(false);

  const text = raw.trim().replace(/[\u2212\u2012\u2013]/g, "-").replace(",", ".");
  const value = /^[-+]?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
  const fromScore = value !== null ? classOf(value, meta) : null;
  const [lo, hi] = meta.publicScoreRange;
  const outside = value !== null && (value < lo || value > hi);
  const real: RealResult | null = mode === "score" ? (value !== null && fromScore ? { class: fromScore, score: value, source: "user_entry" } : null) : cls ? { class: cls, score: null, source: "user_entry" } : null;

  return (
    <div className="max-w-2xl">
      <div className="frame-lab p-6">
        <div className="mb-2 flex items-center gap-2 font-sans text-label-md font-semibold uppercase text-ink">
          <Icon name="science" />
          {s.entry.title}
        </div>
        <p className="mb-6 font-serif text-body-md text-ink-muted">{s.entry.body}</p>

        <fieldset className="mb-5 grid gap-2 sm:grid-cols-2">
          {(["score", "class"] as const).map((m) => (
            <label key={m} className={cx("flex cursor-pointer flex-col gap-1 border p-3", mode === m ? "border-ink bg-canvas" : "border-hairline hover:border-hairline-strong")}>
              <span className="flex items-center gap-2 font-sans text-label-lg font-semibold text-ink">
                <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="accent-verified" />
                {m === "score" ? s.entry.modeScore : s.entry.modeClass}
              </span>
              <span className="font-sans text-body-sm text-ink-muted">{m === "score" ? s.entry.modeScoreHint : s.entry.modeClassHint}</span>
            </label>
          ))}
        </fieldset>

        {mode === "score" ? (
          <div className="mb-5">
            <label className="block">
              <Label className="mb-1.5">{s.entry.score}</Label>
              <input
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={raw}
                onChange={(e) => setRaw(e.target.value.slice(0, 12))}
                placeholder="-1.85"
                className="w-40 border border-hairline-strong bg-surface px-3 py-2 font-mono text-code-md text-ink focus:border-ink focus:outline-none"
              />
            </label>
            <div className="mt-2 min-h-6 font-sans text-body-sm">
              {raw && value === null && <span className="text-alert">{s.entry.invalid}</span>}
              {fromScore && (
                <span className="inline-flex items-center gap-2 text-ink-muted">
                  {s.entry.classFromScore} <ClassTag cls={fromScore} />
                </span>
              )}
              {outside && <p className="mt-1 text-attention-ink">{s.entry.outside(score(lo), score(hi))}</p>}
            </div>
          </div>
        ) : (
          <fieldset className="mb-5">
            <Label className="mb-1.5">{s.entry.cls}</Label>
            <div className="flex flex-wrap gap-2">
              {SGE_CLASSES.map((c) => (
                <label key={c} className={cx("cursor-pointer border px-3 py-2", cls === c ? "border-ink bg-canvas" : "border-hairline hover:border-hairline-strong")}>
                  <input type="radio" name="cls" className="sr-only" checked={cls === c} onChange={() => setCls(c)} />
                  <ClassTag cls={c} />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label className="mb-2 flex items-start gap-2 font-sans text-body-sm text-ink">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 accent-verified" />
          {s.entry.confirm}
        </label>
        <p className="mb-5 flex items-start gap-2 font-sans text-label-md text-ink-muted">
          <Icon name="shield" />
          {s.entry.privacy}
        </p>
        <Button className="w-full" disabled={!real || !sure || busy} onClick={() => real && onSubmit(real)}>
          <Icon name="compare_arrows" />
          {s.entry.submit}
        </Button>
      </div>
      {err && (
        <div className="mt-4">
          <ErrorBox error={err} />
        </div>
      )}
    </div>
  );
}
