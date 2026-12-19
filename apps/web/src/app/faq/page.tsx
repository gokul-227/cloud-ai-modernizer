import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { ALL_FAQ_ITEMS, FAQ_GROUPS } from "@/lib/faq";
import { faqJsonLd, publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/faq/");

export default function FaqPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "FAQ", path: "/faq/" },
      ]}
      extraJsonLd={[faqJsonLd(ALL_FAQ_ITEMS)]}
      maxWidth="max-w-4xl"
    >
      <header className="panel p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-link">FAQ</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Frequently asked questions</h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          Straight answers about how Cloud AI Modernizer works, what leaves your workspace, pricing
          during launch and current connector status.
        </p>
        <div className="mt-5">
          <StartFreeButton />
        </div>
      </header>

      <div className="space-y-4">
        {FAQ_GROUPS.map((group) => (
          <section key={group.title} className="panel px-5 py-2 sm:px-6">
            <h2 className="py-3 text-xl font-bold">{group.title}</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {group.items.map((item) => (
                <details key={item.question} className="py-3">
                  <summary className="font-semibold marker:text-link">{item.question}</summary>
                  <p className="mt-2 text-slate-600 dark:text-slate-400">{item.answer}</p>
                  {item.link && (
                    <Link
                      href={item.link.href}
                      className="mt-2 inline-block text-sm font-semibold text-link hover:underline"
                    >
                      {item.link.label}
                    </Link>
                  )}
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <PublicCta
        title="Still have a question?"
        body="Email contact@ai-software-modernizer.com or sign in to run a read-only static review on your own repository."
      />
    </PublicPageFrame>
  );
}
