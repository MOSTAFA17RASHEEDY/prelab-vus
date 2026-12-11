import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Button, ButtonLink, Hash, Icon, Label, Mono, SectionHead } from "../components/ui";
import { DISCLAIMER } from "../content/disclaimer";
import { getAccuracy, getMeta, randomHidden, randomOpen } from "../lib/api";
import { REPO_URL } from "../lib/config";
import { useI18n } from "../lib/i18n";
import { useAsync } from "../lib/useAsync";

export const useRandomHidden = () => useRandom(randomHidden);
/** A random never-tested variant that ClinVar lists as uncertain. */
export const useRandomOpen = () => useRandom(randomOpen);

function useRandom(pick: () => Promise<{ id: string }>) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    go: async () => {
      setBusy(true);
      try {
        const { id } = await pick();
        nav(`/v/${id}/plan`);
      } finally {
        setBusy(false);
      }
    },
  };
}

export function HomePage() {
  const { s, lang, pct, num } = useI18n();
  const acc = useAsync(getAccuracy, []);
  const random = useRandomHidden();
  const randomNew = useRandomOpen();
  const meta = useAsync(getMeta, []);
  const a = acc.data;

  return (
    <div>
      <section className="grid gap-10 border-b border-hairline pb-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <Label className="mb-4">{s.home.eyebrow}</Label>
          <h1 className="max-w-3xl font-serif text-[34px] leading-[42px] font-semibold tracking-tight text-ink md:text-[44px] md:leading-[52px]">{s.home.title}</h1>
          <p className="mt-6 max-w-2xl font-serif text-body-lg text-ink-muted">{s.home.lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button onClick={() => void randomNew.go()} disabled={randomNew.busy}>
              <Icon name="science" />
              {s.home.ctaOpen}
            </Button>
            <Button variant="secondary" onClick={() => void random.go()} disabled={random.busy}>
              <Icon name="shuffle" />
              {s.home.ctaHidden}
            </Button>
            <ButtonLink to="/ask" variant="secondary">
              {s.home.ctaAsk}
            </ButtonLink>
          </div>
          {meta.data && <p className="mt-4 max-w-2xl font-sans text-body-sm text-ink-muted">{s.home.openLine(num(meta.data.open.n), num(meta.data.open.clinvarVus))}</p>}
        </div>

        <aside className="border border-ink bg-surface p-5">
          <Label className="mb-3">{s.home.benchTitle}</Label>
          {a ? (
            <>
              <div className="font-serif text-[44px] leading-none font-semibold text-ink">{pct(a.overall.accuracy, 1)}</div>
              <p className="mt-3 font-sans text-body-sm text-ink-muted">{s.home.benchLine(pct(a.overall.accuracy), a.overall.predicted, a.overall.n, pct(a.overall.abstain_rate))}</p>
              <div className="mt-4 border-t border-hairline pt-3 font-sans text-body-sm text-ink-muted">
                {s.home.sealedWith}
                <div className="mt-1">
                  <Mono className="text-code-sm text-ink">SHA-256 </Mono>
                  <Hash value={a.seal.sha256} n={16} />
                </div>
                <div className="mt-1">
                  <Mono className="text-code-sm text-ink">commit </Mono>
                  {REPO_URL ? (
                    <a href={`${REPO_URL}/commit/${a.seal.commit}`} target="_blank" rel="noreferrer" className="text-verified hover:underline">
                      <Mono className="text-code-sm">{a.seal.commit.slice(0, 7)}</Mono>
                    </a>
                  ) : (
                    <Mono className="text-code-sm">{a.seal.commit.slice(0, 7)}</Mono>
                  )}
                </div>
              </div>
              <Link to="/accuracy" className="mt-4 inline-flex items-center gap-1 font-sans text-label-md font-semibold uppercase text-verified hover:text-verified-hover">
                {s.nav.accuracy} <Icon name="arrow_forward" className="rtl:rotate-180" />
              </Link>
            </>
          ) : (
            <div className="font-sans text-body-sm text-ink-muted">{acc.error ? s.serverDown : s.loading}</div>
          )}
        </aside>
      </section>

      <section className="grid border-b border-hairline md:grid-cols-2 lg:grid-cols-4">
        {s.home.steps.map((st, i) => (
          <div key={st.n} className={i > 0 ? "border-t border-hairline py-8 lg:border-t-0 lg:border-s lg:ps-6 md:pe-6" : "py-8 md:pe-6"}>
            <Mono className="text-code-sm text-ink-muted">{st.n}</Mono>
            <h2 className="mt-2 font-serif text-headline-md font-semibold text-ink">{st.title}</h2>
            <p className="mt-2 font-serif text-body-md text-ink-muted">{st.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-12 max-w-3xl">
        <SectionHead title={s.home.rulesTitle} />
        <ol className="space-y-3">
          {DISCLAIMER[lang].full.map((t, i) => (
            <li key={i} className="grid grid-cols-[2rem_1fr] font-serif text-body-md text-ink">
              <Mono className="pt-0.5 text-code-sm text-ink-muted">{num(i + 1).padStart(2, "0")}</Mono>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
