export const BRAND = process.env.NEXT_PUBLIC_BRAND_NAME ?? "AI Software Modernizer";

export function Mark() {
  return (
    <svg viewBox="0 0 40 40" className="size-10 shrink-0 text-brand-600" aria-hidden>
      <circle cx="20" cy="20" r="20" fill="currentColor" />
      <path d="M14 28a6 6 0 0 1-1-12 8 8 0 0 1 15 1 5.5 5.5 0 0 1-1 11h-3M20 30V17m-5 5 5-5 5 5"
        stroke="currentColor" className="text-white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function Brand() {
  return <span className="flex items-center gap-2 text-lg font-bold"><Mark />{BRAND}</span>;
}
