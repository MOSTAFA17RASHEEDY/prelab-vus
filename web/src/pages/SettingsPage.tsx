import { useState } from "react";

import { Button, cx, Icon, Mono, PageTitle, SectionHead } from "../components/ui";
import { KEY_EVENT, lockStore, notifyLocksChanged, useLocksVersion } from "../lib/locks";
import { useI18n } from "../lib/i18n";
import { clearApiKey, getApiKey, getPubmed, getStrengths, LOCAL_KEYS, setApiKey, setPubmed, setStrengths } from "../lib/storage";
import { LOCKS_KEY, REVEALS_KEY } from "../shared/lock.js";
import { DEFAULT_FUNCTIONAL_STRENGTHS, type FunctionalStrengths } from "../shared/worthIt.js";

export function SettingsPage() {
  const { s } = useI18n();
  return (
    <div className="max-w-3xl">
      <PageTitle title={s.settings.title} />
      <div className="space-y-12">
        <KeySection />
        <LangSection />
        <StrengthSection />
        <PubmedSection />
        <LocalSection />
      </div>
    </div>
  );
}

function KeySection() {
  const { s } = useI18n();
  const [value, setValue] = useState(() => getApiKey() ?? "");
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);
  const stored = getApiKey();
  const changed = () => window.dispatchEvent(new Event(KEY_EVENT));
  return (
    <section>
      <SectionHead n="01" title={s.settings.keyTitle} right={stored ? <span className="text-verified">{s.keyPresent}</span> : s.keyMissing} />
      <p className="mb-4 font-serif text-body-md text-ink-muted">{s.settings.keyBody}</p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          setApiKey(value);
          setSaved(true);
          changed();
        }}
      >
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
          }}
          placeholder={s.settings.keyPlaceholder}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          className="min-w-0 flex-1 border border-ink bg-surface px-3 py-2 font-mono text-code-md text-ink placeholder:text-ink-muted/70"
        />
        <Button variant="secondary" onClick={() => setShow(!show)}>
          {show ? s.settings.hide : s.settings.show}
        </Button>
        <Button type="submit" disabled={!value.trim()}>
          {saved ? s.settings.saved : s.settings.save}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="font-sans text-body-sm text-verified hover:underline">
          {s.settings.getKey}
        </a>
        {stored && (
          <Button
            variant="danger"
            onClick={() => {
              clearApiKey();
              setValue("");
              setSaved(false);
              changed();
            }}
          >
            {s.settings.clear}
          </Button>
        )}
      </div>
    </section>
  );
}

function LangSection() {
  const { s, lang, setLang } = useI18n();
  return (
    <section>
      <SectionHead n="02" title={s.settings.langTitle} />
      <div className="inline-flex border border-ink">
        {(["en", "ar"] as const).map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            onClick={() => setLang(l)}
            className={cx("px-4 py-2 font-sans text-label-lg font-semibold", lang === l ? "bg-ink text-surface" : "text-ink hover:bg-canvas")}
          >
            {l === "en" ? "English" : "العربية"}
          </button>
        ))}
      </div>
    </section>
  );
}

function StrengthSection() {
  const { s } = useI18n();
  const [v, setV] = useState<FunctionalStrengths>(getStrengths);
  const update = (next: FunctionalStrengths) => {
    setV(next);
    setStrengths(next);
  };
  const ps3Opts = ["supporting", "moderate", "strong", "very_strong"] as const;
  const bs3Opts = ["supporting", "moderate", "strong"] as const;
  return (
    <section>
      <SectionHead n="03" title={s.settings.strengthTitle} />
      <p className="mb-4 font-serif text-body-md text-ink-muted">{s.settings.strengthBody}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="font-sans text-label-md font-semibold text-ink">
          {s.settings.ps3}
          <select value={v.ps3} onChange={(e) => update({ ...v, ps3: e.target.value as FunctionalStrengths["ps3"] })} className="mt-1 block w-full border border-ink bg-surface px-2 py-2 font-sans text-body-md">
            {ps3Opts.map((o) => (
              <option key={o} value={o}>
                {s.settings.strength[o]}
              </option>
            ))}
          </select>
        </label>
        <label className="font-sans text-label-md font-semibold text-ink">
          {s.settings.bs3}
          <select value={v.bs3} onChange={(e) => update({ ...v, bs3: e.target.value as FunctionalStrengths["bs3"] })} className="mt-1 block w-full border border-ink bg-surface px-2 py-2 font-sans text-body-md">
            {bs3Opts.map((o) => (
              <option key={o} value={o}>
                {s.settings.strength[o]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Button variant="ghost" className="mt-3" onClick={() => update({ ...DEFAULT_FUNCTIONAL_STRENGTHS })}>
        {s.settings.reset}
      </Button>
    </section>
  );
}

function PubmedSection() {
  const { s } = useI18n();
  const [on, setOn] = useState(getPubmed);
  return (
    <section>
      <SectionHead n="04" title={s.settings.pubmedTitle} />
      <label className="flex cursor-pointer items-start gap-3 font-serif text-body-md text-ink">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setPubmed(e.target.checked);
          }}
          className="mt-1 size-4 accent-verified"
        />
        {s.settings.pubmedBody}
      </label>
    </section>
  );
}

function LocalSection() {
  const { s } = useI18n();
  useLocksVersion();
  const [confirm, setConfirm] = useState(false);
  const locks = lockStore.locks();
  const reveals = lockStore.reveals();
  const download = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), locks, reveals }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "prelab-locks-and-reveals.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section>
      <SectionHead n="05" title={s.settings.localTitle} />
      <p className="mb-4 font-sans text-body-sm text-ink">
        {s.settings.localBody(locks.length, reveals.length)} <Mono className="text-ink-muted">localStorage</Mono>
      </p>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={download} disabled={locks.length === 0}>
          <Icon name="download" />
          {s.settings.export}
        </Button>
        <Button
          variant="danger"
          disabled={locks.length === 0 && reveals.length === 0}
          onClick={() => {
            if (!confirm) return setConfirm(true);
            for (const k of [LOCKS_KEY, REVEALS_KEY, LOCAL_KEYS.revealDetails]) localStorage.removeItem(k);
            setConfirm(false);
            notifyLocksChanged();
          }}
          onBlur={() => setConfirm(false)}
        >
          <Icon name="delete" />
          {confirm ? s.settings.confirmClear : s.settings.clearLocal}
        </Button>
      </div>
    </section>
  );
}
