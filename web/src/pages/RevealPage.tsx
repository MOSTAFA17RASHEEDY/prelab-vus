import { useEffect, useState } from "react";

import { ScoreScale } from "../components/ScoreScale";
import { Button, ButtonLink, ClassTag, cx, ErrorBox, Hash, Icon, Label, Loading, Mono, PredictedTag, SectionHead, TierBadge } from "../components/ui";
import { getAccuracy, reveal as apiReveal } from "../lib/api";
import { score } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { lockStore, notifyLocksChanged } from "../lib/locks";
import { getRevealDetail, getStrengths, setRevealDetail } from "../lib/storage";
import type { RevealResponse } from "../lib/types";
import type { Outcome } from "../shared/compare.js";
import type { LockRecord } from "../shared/lock.js";
import { useCase } from "./CaseLayout";

const OUTCOME_STYLE: Record<Outcome, { icon: string; cls: string }> = {
  match: { icon: "check_circle", cls: "border-verified text-verified" },
  partial: { icon: "change_circle", cls: "border-attention text-attention-ink" },
  mismatch: { icon: "cancel", cls: "border-alert text-alert" },
  "n/a": { icon: "remove_circle_outline", cls: "border-ink-muted text-ink-muted" },
};

export function RevealPage() {
  const { variant, lock, reveal } = useCase();
  const { s } = useI18n();
  const [detail, setDetail] = useState<RevealResponse | null>(() => (lock ? getRevealDetail<RevealResponse>(lock.sha256) : null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Error | null>(null);

  const doReveal = async (l: LockRecord) => {
    setBusy(true);
    setErr(null);
    try {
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
        <p className="mb-5 font-serif text-body-lg text-ink-muted">{s.reveal.needLock}</p>
        <ButtonLink to={`/v/${variant.id}/result`} variant="secondary">
          {s.reveal.toLock}
        </ButtonLink>
      </div>
    );
  }

  if (!detail) {
    if (reveal || busy) return <Loading />;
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
          <Label className="mb-3">{s.reveal.labSide}</Label>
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
