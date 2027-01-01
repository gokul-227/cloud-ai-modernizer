import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicPageFrame } from "@/components/public/PublicArticle";
import { origin, publicMetadata } from "@/lib/publicPages";
import { Scanner } from "./Scanner";

export const metadata = publicMetadata("/quick-scan/");

export default function QuickScan() {
  return (
    <PublicPageFrame
      breadcrumbs={[{ name: "Home", path: "/" }, { name: "Quick scan", path: "/quick-scan/" }]}
      extraJsonLd={[{
        "@context": "https://schema.org", "@type": "WebApplication",
        name: "Legacy code quick scan", url: origin + "/quick-scan/",
        applicationCategory: "DeveloperApplication", operatingSystem: "Web browser",
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
      }]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="scan" />
        <div>
          <p className="text-sm font-bold text-link">Free · No sign-in · No AI key</p>
          <h1 className="mt-1 text-3xl font-bold">Legacy code quick scan</h1>
          <p className="mt-3 max-w-xl">Find migration risks in a snippet or a few files. Your code stays in this tab. Nothing is uploaded, saved or executed.</p>
        </div>
      </header>
      <Scanner />
      <section className="panel space-y-3 p-5">
        <h2 className="text-xl font-bold">What the scan covers</h2>
        <p>Python 2, Java, .NET Framework, AngularJS, jQuery, COBOL and possible embedded secrets. COBOL checks look for division headers, PROGRAM-ID and COMP-3. They cannot validate copybook layouts or batch results. Use standard file extensions for language checks. Pasted text runs through all rules.</p>
        <p>Selected old majors in package.json, requirements.txt and pom.xml are checked against a built-in list. Indirect versions, ranges and custom formats may be missed. Comments can trigger matches.</p>
        <Link className="block font-semibold text-link hover:underline" href="/guides/">Plan the next step with migration guides →</Link>
      </section>
    </PublicPageFrame>
  );
}
