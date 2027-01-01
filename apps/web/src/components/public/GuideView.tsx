import { HeadArt } from "@/components/public/HeadArt";
import { CategoryChip } from "@/components/public/CategoryChip";
import { categoryLook } from "@/lib/palette";
import Link from "next/link";
import { ArrowRight, CheckSquare } from "lucide-react";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { type Guide, getGuide } from "@/lib/guides";
import { BRAND_NAME, publicPageConfig, articleJsonLd, faqJsonLd } from "@/lib/publicPages";

export function GuideView({ guide }: { guide: Guide }) {
  const relatedGuides = guide.relatedGuideSlugs.map((slug) => getGuide(slug));

  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Guides", path: "/guides/" },
        { name: guide.title, path: guide.path },
      ]}
      extraJsonLd={[
        faqJsonLd(guide.faq),
        articleJsonLd({
          path: guide.path,
          headline: guide.headline,
          description: guide.summary,
          datePublished: guide.datePublished,
          dateModified: publicPageConfig(guide.path).lastModified,
          keywords: guide.keywords,
        }),
      ]}
    >
      <article className="space-y-5">
        <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
          <HeadArt scene={categoryLook(guide.category)[1]} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-link">
            <CategoryChip category={guide.category} />
            <span aria-hidden className="text-slate-400">·</span>
            <time dateTime={guide.datePublished}>Published {guide.datePublished}</time>
            <span aria-hidden className="text-slate-400">·</span>
            <span>{guide.readingMinutes} min read</span>
            <span aria-hidden className="text-slate-400">·</span>
            <span>{BRAND_NAME}</span>
          </div>
          {guide.slug === "java-8-to-17-checklist" && <Link className="text-link underline" lang="de" hrefLang="de" href="/guides/java-8-auf-17-migrieren/">Java 8 auf 17 migrieren</Link>}
          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{guide.headline}</h1>
          <div className="mt-4 space-y-3 text-slate-700 dark:text-slate-300">
            {guide.intro.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <StartFreeButton />
            <Link href="/quick-scan/" className="action soft max-sm:w-full">Try the free quick scan</Link>
            <a
              href="#how-product-helps"
              className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
            >
              How AI Software Modernizer helps
            </a>
          </div>
        </header>

        <nav aria-label="On this page" className="panel p-5 min-[1100px]:hidden">
          <h2 className="text-base font-bold">On this page</h2>
          <ol className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {guide.sections.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="text-link hover:underline">
                  {index + 1}. {section.heading.replace(/^\d+\.\s*/, "")}
                </a>
              </li>
            ))}
            <li>
              <a href="#how-product-helps" className="text-link hover:underline">
                {guide.sections.length + 1}. How AI Software Modernizer helps
              </a>
            </li>
          </ol>
        </nav>

        <div className="panel divide-y divide-slate-200 px-5 sm:px-8 dark:divide-slate-800">
          {guide.sections.map((section) => (
            <section key={section.id} id={section.id} className="space-y-3 py-6">
              <h2 className="text-xl font-bold">{section.heading}</h2>
              {section.paragraphs?.map((paragraph, index) => (
                <p key={index} className="leading-relaxed text-slate-700 dark:text-slate-300">
                  {paragraph}
                </p>
              ))}
              {section.bullets && (
                <ul className="list-disc space-y-2 pl-5 leading-relaxed text-slate-700 dark:text-slate-300">
                  {section.bullets.map((bullet, index) => (
                    <li key={index}>{bullet}</li>
                  ))}
                </ul>
              )}
              {section.checklist && (
                <ul className="space-y-2 rounded-lg bg-slate-50 p-4 dark:bg-slate-950">
                  {section.checklist.map((item, index) => (
                    <li key={index} className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                      <CheckSquare size={18} className="mt-0.5 shrink-0 text-link" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {section.code && (
                <figure className="overflow-hidden rounded-lg bg-slate-900 text-slate-100">
                  {section.code.label && (
                    <figcaption className="border-b border-slate-700 px-4 py-2 text-xs font-medium text-slate-300">
                      {section.code.label}
                    </figcaption>
                  )}
                  <pre tabIndex={0} className="overflow-x-auto p-4 text-xs leading-relaxed">
                    <code>{section.code.content}</code>
                  </pre>
                </figure>
              )}
            </section>
          ))}

          <section id="how-product-helps" className="space-y-3 py-6">
            <h2 className="text-xl font-bold">How AI Software Modernizer helps</h2>
            <p className="leading-relaxed text-slate-700 dark:text-slate-300">
              {guide.howProductHelps.intro}
            </p>
            <ul className="list-disc space-y-2 pl-5 leading-relaxed text-slate-700 dark:text-slate-300">
              {guide.howProductHelps.points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3 pt-2">
              <StartFreeButton />
              <Link
                href={guide.howProductHelps.primaryProductPath}
                className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
              >
                {guide.howProductHelps.primaryProductLabel} <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </section>
        </div>

        <section className="panel space-y-3 p-5">
          <h2 className="text-xl font-bold">Frequently asked questions</h2>
          {guide.faq.map(({ question, answer }) => (
            <details key={question}>
              <summary className="cursor-pointer font-semibold">{question}</summary>
              <p className="mt-2">{answer}</p>
            </details>
          ))}
          {guide.slug === "dotnet-framework-to-dotnet-checklist" && (
            <a className="block text-link underline" href="https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core">Check Microsoft’s .NET support dates</a>
          )}
        </section>

        <section aria-labelledby="related" className="grid gap-4 md:grid-cols-2">
          <div className="panel p-5">
            <h2 id="related" className="text-lg font-bold">Related guides</h2>
            <ul className="mt-3 space-y-2.5">
              {relatedGuides.map((related) => (
                <li key={related.slug}>
                  <Link href={related.path} className="font-semibold text-link hover:underline">
                    {related.headline}
                  </Link>
                  <p className="text-xs text-fg-muted">{related.summary}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel p-5">
            <h2 className="text-lg font-bold">Related product pages</h2>
            <ul className="mt-3 space-y-2.5">
              {guide.relatedProductPaths.map((product) => (
                <li key={product.path}>
                  <Link href={product.path} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
                    {product.label} <ArrowRight size={15} aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <PublicCta />
      </article>
    </PublicPageFrame>
  );
}
