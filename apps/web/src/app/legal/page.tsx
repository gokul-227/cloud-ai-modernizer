import { PublicShell } from "@/components/public/PublicShell";
import { CONTACT_EMAIL, publicMetadata } from "@/lib/publicPages";
export const metadata = publicMetadata("/legal/");
export default function Page() { return <PublicShell><article className="panel mx-auto my-8 w-[calc(100%-2rem)] max-w-4xl space-y-4 rounded-2xl p-6 sm:p-10"><span className="inline-flex rounded-full bg-app px-3 py-1 text-sm font-semibold text-link">Company information</span><h1 className="text-3xl font-bold">Legal notice</h1><p className="text-slate-700 dark:text-slate-300">AI Software Modernizer</p><p className="text-slate-700 dark:text-slate-300">The operator can be reached at <a className="font-semibold text-link underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p></article></PublicShell>; }
