import { PublicShell } from "@/components/public/PublicShell";
import { BRAND_NAME, CONTACT_EMAIL } from "@/lib/publicPages";

/** Imprint (Impressum): who operates the service and how to reach them. Contact by email only. */
export function Imprint() {
  return (
    <PublicShell>
      <article className="panel mx-auto my-8 w-[calc(100%-2rem)] max-w-4xl space-y-4 rounded-lg p-6 sm:p-10">
        <h1 className="text-3xl font-bold">Imprint</h1>
        <p className="text-fg-muted">Legal notice (Impressum) for ai-software-modernizer.com and admin.ai-software-modernizer.com.</p>
        <h2 className="text-xl font-semibold">Operator</h2>
        <p>{BRAND_NAME}</p>
        <h2 className="text-xl font-semibold">Contact</h2>
        <p>Email: <a className="font-semibold text-link underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
        <h2 className="text-xl font-semibold">Security reports</h2>
        <p>Report vulnerabilities to the same address. Machine-readable contact details are published in{" "}
          <a className="font-semibold text-link underline" href="/.well-known/security.txt">/.well-known/security.txt</a>.</p>
      </article>
    </PublicShell>
  );
}
