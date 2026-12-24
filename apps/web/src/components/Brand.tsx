export const BRAND = process.env.NEXT_PUBLIC_BRAND_NAME ?? "AI Software Modernizer";

/** Logo mark: code brackets on the brand circle. */
export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="shrink-0 text-brand-600 dark:text-brand-500" aria-hidden>
      <circle cx="20" cy="20" r="20" fill="currentColor" />
      <path d="M15 13.5 9 20l6 6.5M25 13.5l6 6.5-6 6.5M22.5 11l-5 18" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return <span className="flex items-center gap-2 text-[17px] font-bold"><Mark size={compact ? 32 : 40} /><span className={compact ? "max-sm:sr-only" : undefined}>{BRAND}</span></span>;
}
