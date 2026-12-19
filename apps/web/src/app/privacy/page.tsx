import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/privacy/");

export default function Page() {
  return <PublicShell>
    <article className="panel mx-auto my-6 w-[calc(100%-2rem)] max-w-xl space-y-4 p-5">
      <h1 className="text-2xl font-bold">Privacy notice</h1>
      <p>WorkOS handles sign-in. We use your email and name to create your account and manage team access. This browser stores your session until you sign out or it expires.</p>
      <p>Reviews store project material and results. AI providers may receive parts of your code and requirements. This includes platform providers during a trial or when fallback is enabled.</p>
      <p>For questions about your data, use the contact address below.</p>
      <Link href="/login/" className="action bg-brand-600 text-white">Start free</Link>
    </article>
  </PublicShell>;
}
