// Small building blocks. House rules: 0px corners, 1px hairlines, no shadows,
// uppercase Plex Sans labels, JetBrains Mono for anything genomic or hashed.

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

import type { Tier } from "../shared/acmg.js";
import type { SgeClass } from "../shared/types.js";
import { useI18n } from "../lib/i18n";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

/** Genomic notation, hashes, codes: always mono and always left-to-right. */
export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cx("font-mono", className)}>
      {children}
    </bdi>
  );
}

export function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cx("material-symbols-outlined", className)}>
      {name}
    </span>
  );
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("font-sans text-label-sm uppercase text-ink-muted", className)}>{children}</div>;
}

/** "§ 02  RECOMMENDED EXPERIMENT" with a hairline under it. */
export function SectionHead({ n, title, right }: { n?: string; title: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline gap-3 border-b border-hairline pb-2">
      {n && <span className="font-mono text-code-sm text-ink-muted">§ {n}</span>}
      <h2 className="font-sans text-label-md font-semibold uppercase text-ink">{title}</h2>
      {right && <div className="ms-auto font-sans text-label-md text-ink-muted">{right}</div>}
    </div>
  );
}

export function PageTitle({ eyebrow, title, lead }: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode }) {
  return (
    <header className="mb-10 max-w-3xl">
      {eyebrow && <Label className="mb-3">{eyebrow}</Label>}
      <h1 className="font-serif text-headline-lg font-semibold text-ink md:text-headline-xl">{title}</h1>
      {lead && <p className="mt-4 font-serif text-body-lg text-ink-muted">{lead}</p>}
    </header>
  );
}

const CLASS_BG: Record<SgeClass, string> = { FUNC: "bg-class-func", INT: "bg-class-int", LOF: "bg-class-lof" };

export function Square({ className, open }: { className?: string; open?: boolean }) {
  return <span aria-hidden className={cx("inline-block size-2 shrink-0", open ? "border border-current" : className)} />;
}

/** Class label: colour square + words in ink (identity is never colour alone). */
export function ClassTag({ cls, size = "md" }: { cls: SgeClass | null; size?: "md" | "lg" }) {
  const { s } = useI18n();
  if (!cls) return <span className="font-sans text-ink-muted">—</span>;
  return (
    <span className={cx("inline-flex items-center gap-2 font-sans", size === "lg" ? "text-headline-md font-semibold" : "text-label-lg font-medium")}>
      <Square className={cx(CLASS_BG[cls], size === "lg" && "size-3")} />
      <span>{s.labels.classes[cls]}</span>
      <Mono className="text-code-sm font-normal text-ink-muted">{cls}</Mono>
    </span>
  );
}

const TIER_STYLE: Record<Tier, string> = {
  Pathogenic: "border-acmg-pathogenic text-acmg-pathogenic",
  "Likely pathogenic": "border-acmg-likely-pathogenic text-acmg-likely-pathogenic",
  "Uncertain significance": "border-acmg-vus text-acmg-vus",
  "Likely benign": "border-acmg-likely-benign text-acmg-likely-benign",
  Benign: "border-acmg-benign text-acmg-benign bg-acmg-benign/5",
};

export function TierBadge({ tier, points }: { tier: Tier; points?: number | null }) {
  const { s } = useI18n();
  return (
    <span className={cx("inline-flex items-center gap-2 border px-2 py-0.5 font-sans text-label-md font-semibold uppercase", TIER_STYLE[tier])}>
      {s.labels.tiers[tier]}
      {points !== undefined && <Mono className="font-normal">{points === null ? "BA1" : `${points > 0 ? "+" : ""}${points}`}</Mono>}
    </span>
  );
}

/** The PREDICTED stamp: dashed ochre, mono, uppercase. Used on every virtual result. */
export function PredictedTag({ long }: { long?: boolean }) {
  const { s } = useI18n();
  return (
    <span className="inline-flex items-center gap-1.5 border border-dashed border-attention px-1.5 py-0.5 font-mono text-code-sm font-semibold uppercase text-attention-ink">
      <span aria-hidden className="inline-block size-1.5 border border-attention" />
      {long ? s.result.predicted : "PREDICTED"}
    </span>
  );
}

export function Chip({ children, title, onClick, active }: { children: ReactNode; title?: string; onClick?: () => void; active?: boolean }) {
  const cls = cx(
    "inline-flex items-center gap-1.5 border px-1.5 py-px font-mono text-code-sm align-baseline",
    active ? "border-ink bg-ink text-surface" : "border-hairline-strong bg-surface text-ink-muted",
    onClick && "cursor-pointer hover:border-ink hover:text-ink",
  );
  if (onClick)
    return (
      <button type="button" dir="ltr" className={cls} title={title} onClick={onClick}>
        {children}
      </button>
    );
  return (
    <span dir="ltr" className={cls} title={title}>
      {children}
    </span>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" };
const BTN: Record<NonNullable<BtnProps["variant"]>, string> = {
  primary: "bg-verified text-white hover:bg-verified-hover border border-verified disabled:bg-ink-muted disabled:border-ink-muted",
  secondary: "border border-ink text-ink bg-surface hover:bg-ink hover:text-surface disabled:border-hairline-strong disabled:text-ink-muted disabled:hover:bg-surface",
  ghost: "text-verified hover:text-verified-hover underline-offset-4 hover:underline px-0!",
  danger: "border border-alert text-alert bg-surface hover:bg-alert hover:text-white",
};
export function Button({ variant = "primary", className, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx("inline-flex items-center justify-center gap-2 px-4 py-2 font-sans text-label-md font-semibold uppercase transition-colors disabled:cursor-not-allowed", BTN[variant], className)}
    />
  );
}

export function ButtonLink({ to, children, variant = "primary" }: { to: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  return (
    <Link to={to} className={cx("inline-flex items-center justify-center gap-2 px-4 py-2 font-sans text-label-md font-semibold uppercase transition-colors", BTN[variant])}>
      {children}
    </Link>
  );
}

export function Loading({ label }: { label?: string }) {
  const { s } = useI18n();
  return (
    <div className="flex items-center gap-2 py-6 font-sans text-label-lg text-ink-muted">
      <span className="pulse inline-block size-2 bg-verified" />
      {label ?? s.loading}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: Error | string; onRetry?: () => void }) {
  const { s } = useI18n();
  const msg = typeof error === "string" ? error : error.message;
  const down = /Failed to fetch|NetworkError|HTTP 50[02]/.test(msg);
  return (
    <div role="alert" className="flex items-start gap-3 border border-alert bg-surface p-4 font-sans text-body-sm text-ink">
      <Icon name="error" className="text-alert" />
      <div className="flex-1">
        <div className="font-semibold">{s.error}</div>
        <div className="text-ink-muted">{down ? s.serverDown : msg}</div>
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {s.retry}
        </Button>
      )}
    </div>
  );
}

/** A hash shown short, with the full value on hover and for copy. */
export function Hash({ value, n = 16 }: { value: string; n?: number }) {
  return (
    <Mono className="break-all" >
      <span title={value}>{value.slice(0, n)}</span>
      <span className="text-ink-muted">…</span>
    </Mono>
  );
}

export function Stat({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="border-s border-hairline ps-4">
      <Label>{label}</Label>
      <div className="mt-1 font-serif text-headline-lg font-semibold text-ink">{value}</div>
      {sub && (
        <div className="font-sans text-body-sm text-ink-muted">
          <bdi dir="ltr">{sub}</bdi>
        </div>
      )}
    </div>
  );
}
