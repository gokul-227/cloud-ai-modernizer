export const BRAND = process.env.NEXT_PUBLIC_BRAND_NAME ?? "AI Software Modernizer";

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <span aria-hidden className="shrink-0">
      {["light", "dark"].map(theme => (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized static export
        <img key={theme} src={`/${theme}-40.png`} srcSet={`/${theme}-80.png 2x`} alt=""
          width={size} height={size} className={theme === "light" ? "dark:hidden" : "hidden dark:block"} />
      ))}
    </span>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return <span className="flex items-center gap-2 text-[17px] font-bold"><Mark /><span className={compact ? "max-sm:sr-only" : undefined}>{BRAND}</span></span>;
}
