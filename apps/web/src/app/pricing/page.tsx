import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/pricing/");

export default function Page() {
  return <PublicShell>
    <article className="panel mx-auto my-6 w-[calc(100%-2rem)] max-w-xl space-y-4 p-5">
      <h1 className="text-2xl font-bold">Pricing</h1>
      <h2 className="text-xl font-bold">Free during launch — bring your own AI key</h2>
      <p>EUR 0 during launch. No payment card needed.</p>
      <p>Your AI provider may charge for use. A limited trial is available when you have no provider. Static checks keep working after the trial.</p>
      <Link href="/login/" className="action bg-brand-600 text-white">Start free</Link>
    </article>
  </PublicShell>;
}
