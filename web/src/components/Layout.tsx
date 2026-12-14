import { useEffect } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router-dom";

import { useI18n } from "../lib/i18n";
import { useKeyVersion } from "../lib/locks";
import { getApiKey } from "../lib/storage";
import { cx, Icon } from "./ui";

function Mark() {
  // Dashed square = PREDICTED; solid core = lab result. The idea of the whole tool.
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden>
      <rect x="1" y="1" width="14" height="14" fill="none" stroke="var(--color-attention)" strokeWidth="1.5" strokeDasharray="3 2" />
      <rect x="5" y="5" width="6" height="6" fill="var(--color-verified)" />
    </svg>
  );
}

function Header() {
  const { s, lang, setLang } = useI18n();
  useKeyVersion();
  const hasKey = Boolean(getApiKey());
  const nav = [
    { to: "/ask", label: s.nav.ask },
    { to: "/accuracy", label: s.nav.accuracy },
    { to: "/data", label: s.nav.data },
    { to: "/settings", label: s.nav.settings },
  ];
  return (
    <header className="sticky top-0 z-20 border-b border-hairline bg-surface">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
        <Link to="/" className="flex items-center gap-2.5">
          <Mark />
          <span className="font-sans text-label-lg font-bold tracking-tight text-ink">{s.appName}</span>
          <span className="hidden font-sans text-label-md text-ink-muted lg:inline">{s.appTag}</span>
        </Link>
        <nav className="ms-auto hidden items-center gap-5 md:flex">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                cx("border-b-2 py-4 font-sans text-label-md font-semibold uppercase", isActive ? "border-verified text-ink" : "border-transparent text-ink-muted hover:text-ink")
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <Link
          to="/settings"
          title={hasKey ? s.keyPresent : s.keyMissing}
          className={cx("hidden items-center gap-1.5 border px-2 py-1 font-mono text-code-sm sm:inline-flex", hasKey ? "border-verified text-verified" : "border-hairline-strong text-ink-muted")}
        >
          <span className={cx("inline-block size-1.5", hasKey ? "bg-verified" : "border border-current")} />
          {hasKey ? "GEMINI" : "NO KEY"}
        </Link>
        <button
          type="button"
          onClick={() => setLang(lang === "en" ? "ar" : "en")}
          className="border border-ink px-2 py-1 font-sans text-label-md font-semibold text-ink hover:bg-ink hover:text-surface"
          lang={lang === "en" ? "ar" : "en"}
        >
          {s.langSwitch}
        </button>
      </div>
      <nav className="flex gap-4 overflow-x-auto border-t border-hairline px-5 md:hidden">
        {nav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) => cx("shrink-0 border-b-2 py-2 font-sans text-label-md font-semibold uppercase", isActive ? "border-verified text-ink" : "border-transparent text-ink-muted")}
          >
            {n.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}

function Banner() {
  const { s } = useI18n();
  return (
    <div role="note" className="border-b border-hairline bg-canvas">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 font-sans text-label-md text-ink">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Icon name="science" className="text-attention" />
          {s.banner}
        </span>
        <span className="text-ink-muted">{s.bannerPredicted}</span>
      </div>
    </div>
  );
}

export function Layout() {
  const { s } = useI18n();
  const { pathname } = useLocation();
  useEffect(() => {
    const [, first = "", id = ""] = pathname.split("/");
    const PAGE: Record<string, string> = { ask: "Ask", accuracy: "Accuracy", data: "Data & licenses", settings: "Settings" };
    const what = first === "" ? "Virtual Pre-Lab for BRCA1 VUS" : first === "v" ? `Variant ${decodeURIComponent(id)}` : (PAGE[first] ?? "Not found");
    document.title = `Foresay — ${what} (research prototype)`;
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <Banner />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <Outlet />
      </main>
      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-5 py-6 font-sans text-label-md text-ink-muted">
          <span>{s.footer}</span>
          <Link to="/data" className="hover:text-ink">
            {s.nav.data}
          </Link>
        </div>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
