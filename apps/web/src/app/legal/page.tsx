import { PublicShell } from "@/components/public/PublicShell";
import { CONTACT_EMAIL, publicMetadata } from "@/lib/publicPages";
export const metadata = publicMetadata("/legal/");
export default function Page() { return <PublicShell><article className="mx-auto max-w-2xl space-y-4 p-6"><h1 className="text-2xl font-bold">Legal notice</h1><p>Cloud AI Modernizer</p><p>The operator can be reached at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p></article></PublicShell>; }
