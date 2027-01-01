import type { Guide } from "./types";

type Migration = {
  slug: string;
  title: string;
  summary: string;
  intro: string;
  steps: [string, string][];
  risk: string;
  checklist: string[];
  help: string;
  points: string[];
  related: string[];
  faq: [string, string][];
};

const migrations: Migration[] = [
  {
    slug: "angularjs-to-angular-or-react",
    title: "Migrating AngularJS to Angular or React",
    summary: "Choose an AngularJS replacement by porting a single route. Test binding, routing, form state and cleanup before moving the rest of the UI.",
    intro: "Consider an order editor with a search panel, editable rows and a save button. Replacing the search results first gives you a read-only experiment. Replacing the button alone leaves two frameworks responsible for the same form. Choose a boundary by tracing who owns state.",
    steps: [
      ["Trace one user action", "Follow a filter change through the template, controller, watchers and HTTP service. Record which query parameters survive reload, how a late response is discarded and what focus does when results arrive. Capture these behaviours in browser tests."],
      ["Compare the same slice", "Try Angular if the team wants common conventions for forms, services and navigation. Try React if the team already maintains components and a routing and data stack there. Compare the work to implement validation, deep links, keyboard navigation and release tooling. Include the temporary cost of shipping both runtimes."],
      ["Give each screen one owner", "Let the old router choose the implementation. Pass plain filter values into the new view and return a selected order ID through a callback. Keep session handling in one place. On navigation, cancel requests and unmount the new view before AngularJS reuses the container."],
    ],
    risk: "A promise that settles outside an AngularJS digest can leave the old header showing a stale selection. Test a rapid A-to-B switch with responses arriving in reverse order. Keep the old route available until both the header and the detail panel agree.",
    checklist: ["Reload a bookmarked search and use Back twice.", "Verify expired sessions, empty results and failed saves.", "Switch the route back while an edit is in progress and verify the draft policy."],
    help: "Start with the AngularJS markers in Quick scan, then investigate the matching source in a project review.",
    points: ["Search indexed symbols for controllers shared across routes.", "Group dependent screens into migration waves and record manual checks."],
    related: ["jquery-to-modern-javascript", "strangler-fig-migration"],
    faq: [
      ["Can both frameworks run on the same page?", "Yes, with separate DOM ownership. Mount the new view in an isolated element and remove its listeners when the old route exits."],
      ["Should we convert every directive first?", "Start with leaf directives that have explicit inputs. Leave directives that mutate parent scope until their data contract is clear."],
    ],
  },
  {
    slug: "java-8-to-21",
    title: "Java 8 to Java 21 migration checklist",
    summary: "Separate JDK, build and framework changes. Check encoding, removed APIs, reflective access and operational behaviour on the way to Java 21.",
    intro: "A nightly Java 8 export can compile cleanly on a newer JDK and still send the wrong bytes to a partner. Use a representative file, a restart and a production-sized batch as acceptance tests alongside the build.",
    steps: [
      ["Freeze a reproducible baseline", "Record the JDK distribution, Maven or Gradle wrapper, toolchains, container memory limit, agents and launch flags. Archive an anonymised input and expected output with accented characters, null fields and a daylight-saving transition."],
      ["Test the runtime independently", "Run the existing artifact on 21 in a disposable environment. Remove obsolete JVM flags individually. Use jdeps --jdk-internals on application JARs and exercise paths that load classes reflectively. Replace missing JAXB dependencies explicitly. Record any temporary module openings with an owner and removal test."],
      ["Move compilation and delivery", "Upgrade the build runner, test plugins and annotation processors before raising the release target. Check the CI JDK separately from the image used at runtime. Keep framework namespace changes in a separate release where possible. Replay the export and compare bytes, duration, heap and pause times."],
    ],
    risk: "Java 21 can use a different default charset from an older deployment. Declare the partner format at the reader and writer boundaries. A rollback to Java 8 requires the previous artifact and runtime together, since Java 8 cannot load classes compiled specifically for 21.",
    checklist: ["Start with the real agent and container flags.", "Compare file hashes and inspect unexplained byte differences.", "Restore the old image and resume from a checkpoint without sending a duplicate."],
    help: "Use a code review to collect build and deployment evidence before scheduling the cutover.",
    points: ["Compare dependency findings with the resolved build tree.", "Use architecture evidence to identify downstream services that need a replay test."],
    related: ["java-8-to-17-checklist", "dependency-and-vulnerability-triage"],
    faq: [
      ["Is a production stop at Java 17 mandatory?", "No. An intermediate test run can help isolate a plugin or module failure. Choose deployment stages based on library support and rollback constraints."],
      ["Should the upgrade include virtual threads?", "Keep concurrency unchanged for the baseline. Evaluate virtual threads separately with realistic request mixes and limits on downstream connections."],
    ],
  },
  {
    slug: "jquery-to-modern-javascript",
    title: "From jQuery to modern JavaScript",
    summary: "Replace selectors, delegated events and AJAX calls in small batches while preserving keyboard behaviour, form encoding and error messages.",
    intro: "Take a table with a delete action on each row. Filtering replaces the table body. A simple translation that binds a handler to every current button works on page load and fails after the first filter. Design the port around the lifetime of the table.",
    steps: [
      ["Inventory implicit behaviour", "Find plugin initialisers, global AJAX hooks, custom events and data stored through .data(). Trace a single request in the browser. Record the method, CSRF header, content type, repeated form fields and visible error state."],
      ["Move the event boundary", "Attach one click listener to a stable ancestor. Resolve the action with closest(), check that the match belongs to that table, then read the row identifier. Handle clicks on nested icons and keyboard activation of the button. Remove the old handler in the same change."],
      ["Replace requests separately", "Use fetch with the existing server contract. Handle non-success HTTP responses explicitly and check for an empty response before parsing JSON. Cancel stale searches. Keep mutation controls disabled while a save is in flight and restore them on failure."],
    ],
    risk: "An old handler returning false can both stop propagation and prevent the default action. Returning false from an addEventListener callback has no such effect. A form may submit twice during a partial port. Observe the actual request count under slow network conditions.",
    checklist: ["Filter twice and activate a row using the keyboard.", "Exercise a validation error, a network failure and an empty success response.", "Disable the new path and verify the old plugin initialises once."],
    help: "Quick scan flags common jQuery call sites. Use the project review to inspect the surrounding code.",
    points: ["Check dependency findings for old libraries still pulled in by plugins.", "Search the repository for remaining initialisers before removing the bundle."],
    related: ["angularjs-to-angular-or-react", "dependency-and-vulnerability-triage"],
    faq: [
      ["Does every selector need a rewrite?", "Many CSS selectors work directly in querySelectorAll. Check jQuery-specific filters separately and test empty selections before accessing elements."],
      ["When can the global script go?", "Remove it in a test build once plugins and inline templates have been inventoried. Visit rarely used admin screens and check for runtime errors."],
    ],
  },
  {
    slug: "on-premises-to-cloud",
    title: "Cloud migration assessment for AWS, Azure and Google Cloud",
    summary: "Review an on-premises architecture, compare AWS, Azure and Google Cloud costs, check access boundaries and rehearse rollback before moving a workload.",
    intro: "An internal reporting site looks easy to move until its database stays in the office. Hundreds of short queries now cross a network boundary. Choose the first workload by tracing a complete request and a complete recovery.",
    steps: [
      ["Draw the current path", "List DNS, identity, certificates, firewall rules, databases, file shares and scheduled jobs. Ask operations what happens at month end. Record latency, peak throughput, allowable downtime and the amount of data the business can afford to lose."],
      ["Choose what moves together", "Compare keeping the site near its database, moving both as a unit and replacing chatty queries with a batch export. Rehosting can preserve OS assumptions. A managed database changes maintenance and restore procedures. Account for network transfer, backup retention and parallel environments before choosing."],
      ["Compare costs for the same workload", "For AWS, Azure and Google Cloud (GCP), price the same region requirements, operating hours, peak capacity and recovery design. Multiply monthly outbound traffic by the applicable transfer rate for each destination. Add storage, backups, logs and support. Show one-time migration and parallel running costs separately so the team can see what changes after cutover."],
      ["Run an architecture and security review", "Trace one report from sign-in to database query. For each hop, record the identity, the data it can read and who can change access. Mark public endpoints and capture where audit events go. Ask a second reviewer to verify that a reporting account cannot write to the source system."],
      ["Rehearse the switch", "In an isolated test environment, restore a sanitised backup, verify permissions and run a representative report. Time the final sync and rehearse a traffic switch. Decide who can stop writes, how old connections drain and how the team will recognise stale results."],
    ],
    risk: "Changing DNS back cannot recover records written only to the new database. Identify one writable source at every stage. If reconciliation has never been tested, keep the pilot read-only and stop before accepting writes.",
    checklist: ["Verify name resolution and identity from the target network.", "Restore from backup inside the recovery window.", "Document the last reversible step, who decides and how writes resume."],
    help: "Use the architecture view as a starting inventory. Confirm hidden network dependencies with operations.",
    points: ["Compare proposed AWS, Azure and Google Cloud services against operating constraints.", "Group connected components into waves and export a plan for review."],
    related: ["assessing-a-legacy-codebase", "writing-a-migration-plan"],
    faq: [
      ["Do we need containers first?", "No. Check whether a supported VM image can preserve the runtime while you validate networking and recovery. Containerisation can be a separate change."],
      ["Which application should move first?", "Prefer a well-understood workload with a named owner, measurable results and a tested fallback. Avoid making a shared identity service the first experiment."],
    ],
  },
  {
    slug: "cobol-modernisation",
    title: "COBOL modernisation for batch systems",
    summary: "Map copybooks, job steps and file contracts before choosing whether to retain, wrap or replace COBOL. Reconcile results and rehearse restarts.",
    intro: "A payroll job can produce the expected total while assigning a deduction to the wrong employee. Begin with a business invariant for each record and another for the entire run. Agree with the payroll owner which fields must match exactly.",
    steps: [
      ["Follow a batch from start to finish", "Trace the schedule, job control, utilities, copybooks, program calls and files consumed by the next shift. Record sort keys, return codes, restart points and what happens to rejected records. Include operator interventions that never appear in source."],
      ["Make the record layout explicit", "For each field, capture byte offsets, encoding, signedness and implied decimal scale. Check how REDEFINES selects alternate layouts. Build synthetic records with leading zeros, negative amounts, blanks, maximum field lengths and an invalid date. Preserve raw bytes for comparison."],
      ["Try one reversible change", "Retain a stable calculation behind a narrow interface if its rules remain poorly documented. For a replacement, replay the same inputs into isolated outputs. Compare by business key, then reconcile totals and rejects. Keep external delivery disabled on the candidate run."],
    ],
    risk: "A character conversion applied to a whole file can corrupt packed decimals. Decode by field according to the copybook. Test rounding at intermediate steps, since compensating differences may disappear from the final total.",
    checklist: ["Have an operator confirm the calendar and file handoffs.", "Explain every record-level difference, including missing and duplicate keys.", "Restart after a partial write and prove that only one output is released."],
    help: "Quick scan looks for division headers, PROGRAM-ID and COMP-3 in .cob, .cbl, .cpy and .cobol files. The repository inventory labels .cob and .cbl files by extension. It does not parse copybooks, trace JCL steps or run batch jobs. Validate layouts and results on your platform.",
    points: ["Capture dependencies and acceptance criteria in a project brief.", "Use migration planning to record manual reconciliation checks and ownership."],
    related: ["modernising-etl-data-pipelines", "strangler-fig-migration"],
    faq: [
      ["Is translation the first step?", "Only when contracts and expected outputs are clear. A wrapper can expose an existing calculation while the team learns its business rules."],
      ["What makes a useful parallel run?", "Use identical inputs and business dates, isolate side effects and compare individual records and control totals. Include failure and restart paths."],
    ],
  },
];

export const migrationGuides: Guide[] = migrations.map(item => ({
  slug: item.slug,
  path: `/guides/${item.slug}/` as Guide["path"],
  title: item.title,
  headline: item.title,
  summary: item.summary,
  category: "Migration guide",
  datePublished: "2026-12-20",
  readingMinutes: 2,
  keywords: [item.title],
  intro: [item.intro],
  sections: [
    ...item.steps.map(([heading, body], i) => ({ id: "step-" + (i + 1), heading, paragraphs: [body] })),
    { id: "risks", heading: "Migration risks", paragraphs: [item.risk] },
    { id: "checklist", heading: "Cutover checklist", checklist: item.checklist },
  ],
  howProductHelps: {
    intro: item.help, points: item.points,
    primaryProductPath: "/product/code-review/", primaryProductLabel: "Explore code review",
  },
  relatedGuideSlugs: item.related,
  relatedProductPaths: [{ path: "/product/migration-plans/", label: "Migration planning" }],
  faq: item.faq.map(([question, answer]) => ({ question, answer })),
}));
