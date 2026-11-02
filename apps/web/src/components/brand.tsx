import Image from "next/image";
import Link from "next/link";
import { cx } from "./ui";

/**
 * Brand assets, one place for every reference so the same files are used throughout the site.
 * - The BBTech wordmark (from the approved design reference) is the main navigation and footer logo.
 * - The BBCare character (the official BBCare logo) is the favicon, app icon and empty-state mark.
 * - The BBCare AI robot avatar (from the approved design reference) identifies the virtual assistant.
 * Images keep their aspect ratio (object-fit: contain). No logo is generated or redrawn in code.
 */
export const BRAND = {
  wordmark: "/brand/bbtech-logo.png",
  icon: "/brand/bbcare-logo-icon.png",
  transparent: "/brand/bbcare-logo-transparent.png",
  horizontal: "/brand/bbcare-logo-horizontal.png",
  horizontalDark: "/brand/bbcare-logo-horizontal-dark.png",
  dark: "/brand/bbcare-logo-dark.png",
  appIcon: "/brand/bbcare-app-icon.png",
  favicon: "/brand/bbcare-favicon.png",
  bot: "/brand/bbcare-ai-bot.png",
} as const;

/** Product imagery from the approved design reference. Generic renders for category entry points and guide cards only; never shown as a photo of a specific router model. */
export const PRODUCT_ART = {
  heroScene: "/images/hero-scene.png",
  laptopCard: "/images/laptop-card.png",
  routerCard: "/images/router-card.png",
  guideRouter: ["/images/guide-router.png", "/images/guide-router-2.png"],
  guideLaptop: ["/images/guide-laptop.png", "/images/guide-laptop-2.png"],
} as const;

export function guideArt(categorySlug: string | null | undefined, index = 0): string {
  const set = categorySlug === "laptop" ? PRODUCT_ART.guideLaptop : PRODUCT_ART.guideRouter;
  return set[index % set.length]!;
}

export function BrandIcon({ size = 40, className, priority = false, onDark = false }: { size?: number; className?: string; priority?: boolean; onDark?: boolean }) {
  return <Image src={onDark ? BRAND.dark : BRAND.icon} alt="" width={size} height={size} priority={priority} className={cx("object-contain", className)} />;
}

/** BBTech wordmark linking home. The same mark at every width; it is the original logo, not a redraw. */
export function BrandLogo({ href, label, className, compact = false }: { href: string; label: string; className?: string; compact?: boolean }) {
  return (
    <Link href={href} aria-label={label} className={cx("inline-flex shrink-0 items-center", className)}>
      <Image src={BRAND.wordmark} alt="BBTech" width={125} height={35} priority className={cx("w-auto object-contain", compact ? "h-7 sm:h-8" : "h-9")} />
    </Link>
  );
}

/** The BBCare AI robot avatar, used for every assistant touchpoint (launcher, panel header, chat bubbles, buttons). */
export function BotAvatar({ size = 32, className, priority = false }: { size?: number; className?: string; priority?: boolean }) {
  return <Image src={BRAND.bot} alt="" width={size} height={size} priority={priority} className={cx("shrink-0 rounded-full object-contain", className)} />;
}

/** Small round avatar used in chat bubbles and welcome states. */
export function BrandAvatar({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-line", className)} style={{ width: size, height: size }}>
      <BotAvatar size={size - 4} />
    </span>
  );
}
