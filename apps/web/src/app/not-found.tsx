import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import type { Metadata } from "next";
import { FileQuestion, Home } from "lucide-react";
export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };
export default function NotFound() {
  return (
    <PublicShell>
      <section className="panel mx-auto my-10 max-w-xl p-6 text-center sm:p-8">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-pressed text-fg-muted"><FileQuestion size={28} aria-hidden /></span>
        <p className="mt-4 text-sm font-semibold text-fg-muted">404 · Page not found</p>
        <h1 className="mt-1 text-2xl font-bold">This page isn’t available</h1>
        <p className="mt-2 text-fg-muted">The link may be broken or the page may have moved. Use search in the top bar, or go to one of these pages.</p>
        <nav aria-label="Popular pages" className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
          <Link className="action bg-brand-600 text-white hover:bg-brand-700" href="/"><Home size={18} aria-hidden />Home</Link>
          <Link className="action bg-pressed hover:brightness-95" href="/product/">Product</Link>
          <Link className="action bg-pressed hover:brightness-95" href="/guides/">Guides</Link>
          <Link className="action bg-pressed hover:brightness-95" href="/login/">Sign in</Link>
        </nav>
      </section>
    </PublicShell>
  );
}
