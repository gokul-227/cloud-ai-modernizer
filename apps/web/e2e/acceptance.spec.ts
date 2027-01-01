import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { cspViolations } from "./csp";
import { zip } from "./zip";

// ASM-F-110: sign in (dev auth) → organization → project → upload a code archive → review → findings →
// export → share link → migration plan, with accessibility checks on each main page. Real API and database;
// dev sign-in exists only because the API runs with ACF_ENVIRONMENT=test (see e2e/run.sh).

const FIXTURE = zip({
  "README.md": "# Orders service\nSmall synthetic service used by the end-to-end test. Not real code.\n",
  "app.py": [
    "import subprocess",
    "from flask import Flask, request",
    "",
    "app = Flask(__name__)",
    "",
    "",
    "@app.get('/orders')",
    "def orders():",
    "    name = request.args.get('name', '')",
    "    subprocess.run('grep ' + name + ' orders.txt', shell=True)",
    "    return eval(request.args.get('expr', '1'))",
    "",
  ].join("\n"),
  "requirements.txt": "flask==2.0.0\npsycopg2-binary==2.9.1\n",
  "Dockerfile": "FROM python:latest\nCOPY . /app\nRUN pip install -r /app/requirements.txt\nCMD [\"python\", \"/app/app.py\"]\n",
  "docker-compose.yml": [
    "services:",
    "  api:",
    "    build: .",
    "    ports: ['8080:8080']",
    "    depends_on: [db]",
    "  db:",
    "    image: postgres:16",
    "",
  ].join("\n"),
});

async function axe(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(
    serious.map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
}

test("acceptance: sign in to migration plan", async ({ page, browser }) => {
  const stamp = Date.now().toString(36);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const violations = cspViolations(page);

  // Sign in with the development flow.
  await page.goto("/login/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await axe(page, "login");
  await page.getByLabel("Work email").fill(`e2e-${stamp}@example.com`);
  await page.getByLabel("Name (optional)").fill("E2E Tester");
  await page.getByRole("button", { name: "Continue" }).click();

  // New account: /select/ sends a user without an organization to onboarding.
  await page.waitForURL(/\/onboarding\//);
  await page.getByLabel("Organization name").fill(`E2E Org ${stamp}`);
  await page.getByLabel("First workspace").fill("Platform team");
  await page.getByRole("button", { name: "Create organization" }).click();

  // Guided first review: project, code archive, options.
  await page.waitForURL(/\/app\/get-started\//);
  await expect(page.getByRole("heading", { name: "Get started" })).toBeVisible();
  await axe(page, "get-started");
  const project = `Orders ${stamp}`;
  await page.getByLabel("Project name").fill(project);
  await expect(page.getByRole("heading", { name: "What can you share?" })).toBeVisible();
  await page.getByText("Upload code (.zip)").click();
  await page.getByLabel("Code archive").setInputFiles({ name: "orders.zip", mimeType: "application/zip", buffer: FIXTURE });
  await expect(page.getByText("Selected: orders.zip")).toBeVisible();
  await expect(page.getByText(/archives and indexes are kept until deleted/)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("group", { name: "Product stage" })).toBeVisible();
  await page.getByRole("group", { name: "Preferred cloud" }).getByText("AWS", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "AWS" })).toBeChecked();
  await page.getByRole("button", { name: "Start review" }).click();

  // The review runs in the API (deterministic analyzers; no AI provider is configured in the test stack).
  await page.waitForURL(/\/app\/reviews\/detail\//);
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({ timeout: 180_000 });
  await axe(page, "review");
  const reportUrl = page.url();

  // Findings from the uploaded code, with file and line.
  await page.getByRole("tab", { name: "Findings" }).or(page.getByRole("link", { name: "Findings" })).first().click();
  // Rows are compact; the evidence (file and line) shows when a finding is opened.
  await page.getByRole("button", { name: /Code injection/ }).first().click();
  await expect(page.getByText(/app\.py(:\d+)?/).first()).toBeVisible();

  // Export: the Markdown report downloads.
  await page.getByRole("tab", { name: "Export and share" }).or(page.getByRole("link", { name: "Export and share" })).first().click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Markdown" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.md$/);

  // Share: a read-only link opens without signing in.
  await page.getByRole("button", { name: "Create share link" }).click();
  const link = await page.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
  expect(link).toMatch(/^https?:\/\//);
  const visitor = await browser.newContext();
  const shared = await visitor.newPage();
  await shared.goto(link); // the API serves the read-only HTML report
  await expect(shared.getByText(project).first()).toBeVisible();
  await visitor.close();

  // Migration plan for the project.
  await page.goto("/app/projects/");
  await page.getByRole("link", { name: project }).first().click();
  await page.waitForURL(/\/app\/projects\/detail\//);
  await expect(page.getByText("app.py").first()).toBeVisible(); // Repository tab builds the file index
  await axe(page, "project");
  await page.getByRole("tab", { name: "Migration plan" }).or(page.getByRole("link", { name: "Migration plan" })).first().click();
  await page.getByLabel("Target cloud").selectOption("aws");
  await page.getByRole("button", { name: "Create plan" }).click();
  await expect(page.getByText(/AWS · Draft/)).toBeVisible({ timeout: 60_000 });

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(reportUrl);
  await expect(page.getByRole("heading", { name: "Do these three things first" })).toBeVisible();
  const [triage] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "PATCH" && response.url().includes("/findings/")),
    page.getByRole("button", { name: "Ignore as irrelevant" }).first().click(),
  ]);
  expect(triage.ok()).toBe(true);
  expect((await triage.json()).status).toBe("dismissed");

  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
});
