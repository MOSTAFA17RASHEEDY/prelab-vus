import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { getLang, setLangStored, type Lang } from "./storage";
import { STRINGS, type Strings } from "./strings";

interface I18n {
  lang: Lang;
  s: Strings;
  dir: "ltr" | "rtl";
  setLang: (l: Lang) => void;
  /** Number formatting with Western digits in both languages (matches the evidence text). */
  pct: (x: number | null | undefined, digits?: number) => string;
  num: (x: number) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const value = useMemo<I18n>(
    () => ({
      lang,
      s: STRINGS[lang],
      dir: lang === "ar" ? "rtl" : "ltr",
      setLang: (l) => {
        setLangStored(l);
        setLangState(l);
      },
      pct: (x, digits = 1) => (x === null || x === undefined ? "—" : `${(Math.round(x * 100 * 10 ** digits) / 10 ** digits).toFixed(digits).replace(/\.0+$/, "")}%`),
      num: (x) => x.toLocaleString("en-US"),
    }),
    [lang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside provider");
  return v;
}
