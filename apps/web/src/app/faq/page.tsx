import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { CircleHelp, Cloud, KeyRound, ShieldCheck, WalletCards } from "lucide-react";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { TONES, TONE_SOLID } from "@/lib/palette";
import { ALL_FAQ_ITEMS, FAQ_GROUPS } from "@/lib/faq";
import { faqJsonLd, publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/faq/");
const faqIcons = [CircleHelp, Cloud, KeyRound, ShieldCheck, WalletCards];

export default function FaqPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "FAQ", path: "/faq/" },
      ]}
      extraJsonLd={[faqJsonLd(ALL_FAQ_ITEMS)]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="faq" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">FAQ</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Frequently asked questions</h1>
        <p className="mt-3 text-fg-muted">
          Straight answers about how AI Software Modernizer works, what leaves your workspace, pricing
          during launch and current connector status.
        </p>
        <div className="mt-5">
          <StartFreeButton />
        </div>
      </header>

      <div className="space-y-4">
        {FAQ_GROUPS.map((group, index) => {
          const Icon = faqIcons[index % faqIcons.length];
          return (
          <section key={group.title} id={group.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")} className="panel px-5 py-2 sm:px-6">
            <h2 className="flex items-center gap-3 py-3 text-xl font-bold"><span className={`grid size-10 shrink-0 place-items-center rounded-xl text-white ${TONE_SOLID[TONES[index % TONES.length]]}`}><Icon size={20} aria-hidden /></span>{group.title}</h2>
            <div className="divide-y divide-divider">
              {group.items.map((item) => (
                <details key={item.question} className="py-3">
                  <summary className="font-semibold marker:text-link">{item.question}</summary>
                  <p className="mt-2 text-fg-muted">{item.answer}</p>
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
          );
        })}
      </div>

      <PublicCta
        title="Still have a question?"
        body="Email contact@ai-software-modernizer.com or sign in to run a read-only static review on your own repository."
      />
    </PublicPageFrame>
  );
}
