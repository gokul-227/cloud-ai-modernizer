import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };
export default function NotFound() { return <PublicShell><section className="mx-auto max-w-2xl space-y-4 p-8"><h1 className="text-3xl font-bold">Page not found</h1><p>This page could not be found.</p><nav className="flex gap-4"><Link href="/">Home</Link><Link href="/product/">Product</Link><Link href="/guides/">Guides</Link><Link href="/login/">Sign in</Link></nav></section></PublicShell>; }
