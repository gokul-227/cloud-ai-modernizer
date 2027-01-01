import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { DocHead } from "@/components/public/DocHead";
import { CONTACT_EMAIL, publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/contact/");

export default function Contact() {
  return <PublicShell>
    <article className="panel mx-auto my-8 w-[calc(100%-2rem)] max-w-2xl space-y-4 p-5 sm:p-8">
      <DocHead scene="contact" title="Contact" tight><p>For help with a review, a security report or a data deletion request, email the AI Software Modernizer team.</p></DocHead>
      <p><a className="break-all font-semibold text-link underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      <p>For a product issue, tell us which step you reached and what happened. Leave out passwords, access tokens and private code.</p>
      <p>See our <Link className="text-link underline" href="/privacy/">privacy notice</Link> for account deletion steps or the <Link className="text-link underline" href="/impressum/">legal notice</Link> for operator details.</p>
    </article>
  </PublicShell>;
}
