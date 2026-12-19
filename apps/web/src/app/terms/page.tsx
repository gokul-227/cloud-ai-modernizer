import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/terms/");

export default function Page() {
  return <PublicShell>
    <article className="panel mx-auto my-6 w-[calc(100%-2rem)] max-w-xl space-y-4 p-5">
      <h1 className="text-2xl font-bold">Terms</h1>
      <p>Only share code and documents you have permission to use. Keep credentials and personal information out of uploads.</p>
      <p>Check suggestions before making changes. AI can make mistakes. Your AI provider’s terms and charges may apply.</p>
      <Link href="/login/" className="action bg-brand-600 text-white">Start free</Link>
    </article>
  </PublicShell>;
}
