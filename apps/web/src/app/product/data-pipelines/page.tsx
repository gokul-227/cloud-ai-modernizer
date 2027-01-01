import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { shippedChecks } from "@/lib/dataChecks";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/data-pipelines/");

const supportedTech = [
  ["AWS Glue", "Job definitions in Terraform and CloudFormation, and Glue job scripts (DynamicFrame reads and writes)."],
  ["Amazon Redshift", "Table DDL, COPY and INSERT statements, and cluster definitions in Terraform and CloudFormation."],
  ["Apache Airflow", "DAGs, TaskFlow decorators, task definitions and upstream/downstream dependencies."],
  ["dbt", "Models, ref()/source() lineage links, Jinja-adjacent references and schema test declarations."],
  ["Apache Spark", "PySpark and Scala job definitions and read/write pipeline operations."],
  ["SQL", "Static statement inspection extracting table reads and writes while respecting comments."],
  ["Apache Kafka", "Python Kafka client configurations, topics and safe literal settings (credentials omitted)."],
  ["Azure Data Factory", "JSON and Terraform pipeline definitions plus dataset input/output references."],
  ["Google Dataflow & warehouses", "Dataflow jobs plus Redshift, BigQuery and Snowflake Terraform/CloudFormation resources."],
];

export default function DataPipelinesPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "Data pipelines", path: "/product/data-pipelines/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="data" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Data engineering</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Static data-pipeline discovery and lineage before you migrate
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          Batch jobs and analytics pipelines often hide coupling between teams and storage systems. The
          pipeline analyzer uses bounded standard-library static extraction to inventory jobs, map
          directed read/write lineage back to file lines and feed those dependencies directly into
          migration wave planning.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/guides/modernising-etl-data-pipelines/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            ETL modernisation guide
          </Link>
        </div>
      </header>

      <section className="panel p-6">
        <h2 className="text-xl font-bold">Technologies inspected</h2>
        <div className="admin-table mt-4">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-divider">
                <th className="p-2 font-semibold">Technology</th>
                <th className="p-2 font-semibold">What is extracted statically</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {supportedTech.map(([tech, desc]) => (
                <tr key={tech}>
                  <td data-label="Technology" className="font-semibold">{tech}</td>
                  <td data-label="What is extracted" className="text-fg-muted">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel p-6">
        <h2 className="text-xl font-bold">Data-engineering checks</h2>
        <p className="mt-2 text-fg-muted">
          Each finding links to the file and line it came from and appears in the review and in the exported report,
          grouped by technology, with a lineage diagram.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {shippedChecks.map(([tech, checks]) => (
            <article key={tech}>
              <h3 className="font-semibold">{tech}</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-fg-muted">
                {checks.map((c) => <li key={c}>{c}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Pipeline findings with source evidence</h2>
          <p className="mt-2 text-fg-muted">
            Beyond inventory and lineage, the analyzer flags practical migration risks such as
            referenced dbt models without schema tests (<code className="rounded bg-slate-100 px-1 dark:bg-slate-800">not_null</code> / <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">unique</code>)
            and credentials embedded inside connection URLs, keeping secret values redacted.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Integrated with wave planning</h2>
          <p className="mt-2 text-fg-muted">
            Discovered data jobs, datasets, topics and warehouse resources contribute prerequisite edges
            to the migration planner, helping teams move upstream ingestion before downstream consumers.
          </p>
        </article>
      </section>

      <section className="panel space-y-2 p-6">
        <h2 className="text-xl font-bold">Limitations to keep in mind</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-fg-muted">
          <li>Extraction is capped at 2,000 items and 2,000 lineage edges per review and marked when truncated.</li>
          <li>Static patterns can miss dynamic dataset names, custom dbt layouts, indirect task calls and non-Python Kafka clients.</li>
          <li>The analyzer does not measure row counts, job runtime or warehouse spend, and starter Terraform does not yet generate templates for data-service types.</li>
        </ul>
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-sm font-semibold">
          <Link href="/product/migration-plans/" className="text-link hover:underline">Migration plans</Link>
          <Link href="/product/repository-intelligence/" className="text-link hover:underline">Repository intelligence</Link>
          <Link href="/product/code-review/" className="text-link hover:underline">Code review engine</Link>
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
