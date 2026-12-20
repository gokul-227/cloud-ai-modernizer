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
      <header className="panel flex items-center justify-between gap-3 p-5 sm:p-8">
        <div>
          <p className="text-sm font-bold text-link">Free · No sign-in · No AI key</p>
          <h1 className="mt-1 text-3xl font-bold">Legacy code quick scan</h1>
          <p className="mt-3 max-w-xl">Find migration risks in a snippet or a few files. Your code stays in this tab. Nothing is uploaded, saved or executed.</p>
        </div>
        <svg aria-hidden viewBox="0 0 180 140" className="hidden w-44 shrink-0 sm:block">
          <rect x="6" y="12" width="136" height="106" rx="18" fill="#5345ce" />
          <path d="M25 35h46M25 55h95M25 75h52M25 95h26" stroke="#bae6fd" strokeWidth="8" strokeLinecap="round" />
          <circle cx="116" cy="79" r="36" fill="#ecfeff" stroke="#0a65ed" strokeWidth="10"/>
          <path d="M145 108l22 21" stroke="#0a65ed" strokeWidth="15" strokeLinecap="round"/>
          <path d="M100 78l12 12 21-24" fill="none" stroke="#047857" strokeWidth="8" strokeLinecap="round" />
        </svg>
      </header>
      <Scanner />
      <section className="panel space-y-3 p-5">
        <h2 className="text-xl font-bold">What the scan covers</h2>
        <p>Python 2, Java, .NET Framework, AngularJS, jQuery, COBOL and possible embedded secrets. Use standard file extensions for language checks. Pasted text runs through all rules.</p>
        <p>Selected old majors in package.json, requirements.txt and pom.xml are checked against a built-in list. Indirect versions, ranges and custom formats may be missed. Comments can trigger matches.</p>
        <Link className="block font-semibold text-link hover:underline" href="/guides/">Plan the next step with migration guides →</Link>
      </section>
    </PublicPageFrame>
  );
}
