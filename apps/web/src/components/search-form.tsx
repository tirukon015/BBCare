import { ArrowRight, Search } from "lucide-react";
import type { Dictionary, Locale } from "@/i18n";
import { cx } from "./ui";

/** Site search. The large variant is the homepage hero search; both submit to the same results page. */
export function SearchForm({ locale, t, defaultValue, category, size = "md", filter }: { locale: Locale; t: Dictionary; defaultValue?: string; category?: string; size?: "md" | "lg"; filter?: string }) {
  const lg = size === "lg";
  return (
    <form action={`/${locale}/search`} method="get" role="search" className={cx("flex w-full items-center gap-2 rounded-full border border-line bg-white pl-4 pr-1.5 shadow-[var(--shadow-card)] focus-within:border-primary", lg ? "min-h-[3.75rem]" : "min-h-12")}>
      <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
      <label htmlFor="q" className="sr-only">{t.home.searchLabel}</label>
      <input id="q" name="q" type="search" required maxLength={200} defaultValue={defaultValue} placeholder={t.site.home.searchPlaceholder} autoComplete="off"
        className={cx("min-w-0 flex-1 bg-transparent py-2 text-ink outline-none placeholder:text-muted", lg ? "text-base" : "text-sm")} />
      {category ? <input type="hidden" name="c" value={category} /> : null}
      {filter ? <input type="hidden" name="f" value={filter} /> : null}
      <button type="submit" data-track="search.submit" aria-label={t.search.submit}
        className={cx("inline-flex shrink-0 items-center justify-center rounded-full bg-primary text-white hover:bg-primary-dark", lg ? "h-11 w-11" : "h-9 w-9")}>
        <ArrowRight className="h-5 w-5" aria-hidden="true" />
      </button>
    </form>
  );
}
