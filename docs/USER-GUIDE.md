# AI Software Modernizer user guide

How to use the product end to end. The product reads your code and documents to review your product and plan its move to the cloud. It never runs your code.

## 1. Sign up or sign in

Choose **Start free** on AI Software Modernizer. Continue with Google, Microsoft or GitHub, or enter your email and choose **Send code**. Type or paste the six digits. Wait a minute before requesting a new code. Demo sites still use a passcode.

Your first verified sign-in creates an organization you own.

1. Name your workspace.
2. Open **Settings → AI provider** to add your key. Your provider may charge for use. You can also skip this step and try the free trial AI when available.
3. Choose **Create your first project**, name the project and add your sources.

The product is free during launch. Without a provider, the default trial covers three completed AI-assisted reviews per organization. After that, static checks still work and the report marks AI areas as unanalysed. Add a key and run a new review to use AI again.

If someone invited you, sign in with the invited email address and confirm the invitation. If sign-in was interrupted, reopen the link. For help, email contact@ai-software-modernizer.com.

## 2. Organization, workspace, project
- **Organization**: your company. Invite colleagues under *Members* and give them roles (owner, admin, member, read-only, or custom roles).
- **Workspace**: a group of projects, for example a team or business unit.
- **Project**: one product or service you want reviewed.
Use the organization selector to switch teams. On a phone, open **Menu** in the bottom bar. Choose your initials to see your organizations or create another one. You can leave from **Settings** unless you are the last owner.

Use **Invite a teammate** on the dashboard or a completed review. Under **Members & roles**, managers can choose a role and create a private link tied to one email address. Copy and send it directly to the intended person. No email is sent automatically. The link is shown once and expires in seven days. Check accepted invitations and dates below pending invitations. Load older invitations for earlier records. To create a role, enter a name and a short key, then select the permissions. The server checks whether you can manage roles and grant each permission.

Open **Audit log** to filter events by action, actor ID or resource type. Choose **Verify integrity** to check the event chain.

## 3. Add sources to a project
Open the project and add one or more sources:
- **Requirements / idea text**: paste what the product should do. Useful even before any code exists.
- **Code archive**: upload a `.zip` (up to 50 MB).
- **Public Git repository**: paste the GitHub URL.
- **Private repository**: connect the GitHub App on *Integrations* and pick the repositories you allow.
- **Cloud account** (optional): connect a read-only AWS role (Azure and Google Cloud are in preview) to include what is already running.

## 4. Run a review
Click *Run review*. It usually takes a few minutes. If the AI service is busy, the review finishes with the automatic checks first and fills in the AI parts later by itself; the report says so while it waits.

Not ready to add your own code? On the dashboard or the *Product reviews* page of a new organization, click *Open a sample review*. It reviews a small made-up project (no upload, no AI, so your free AI reviews are kept) and every page of it is labelled *Sample*.

If something goes wrong the page says what to do next: an empty, password-protected or damaged archive, or one without source code, is refused with the reason; an upload that fails or stalls stops with a message; a review interrupted by a service restart is marked as stopped so you can run it again.

## 5. Read the report
- **Summary and scores**: one score per area (requirements, architecture, cloud, features, bugs, security, code quality, performance, cost). An area that could not be analysed shows "—" rather than a guess. *Coverage* explains what was checked and which AI model was used.
- **Architecture**: your current architecture drawn from your configuration and code, and the target architecture on AWS, Azure and Google Cloud, with diagrams, a component-to-service table with evidence, the default and the AI-suggested migration strategy for each component, and migration phases.
- **Cloud options**: the three clouds compared, with "Our recommendation". If you said you prefer a different cloud, the report explains why we suggest another one.
- **Findings**: each issue with severity, evidence (file and line), explanation and a recommendation. Security findings include CWE and OWASP categories. Secrets are always hidden. AI-generated content is labelled.

## 6. Act on the results
- **Tickets**: connect Jira or Linear on *Integrations*, open a finding and choose *Create ticket*. For Jira, pick the site, project and issue type. Each finding creates at most one ticket per tracker. If a Jira site shows *Reconnect*, click it and grant that site again.
- **Finding status**: mark findings as accepted, dismissed or fixed to track progress.
- **Pull-request comments**: turn on PR review for a project. On each pull request the bot comments only on new issues in the changed files and updates its comment on new commits.
- **Slack**: add the Slack app, then run `link` in a direct message to the bot and confirm in the browser. After linking you can ask `projects`, `review <project>` and `status <project>`, and get a message in a channel when a review finishes. Commands run with your own permissions.
- **MCP (AI assistants)**: create an API key under *API keys* and point your MCP-capable assistant at `/mcp`. It can list projects, reviews and findings, start a review and update finding status, with the same permissions as the key. A key never does more than the person who created it can do today: it stops working when that person leaves or is removed from the organization, and narrows if their role is lowered.

## Explore a project's code

Open a project and add a ZIP or Git source. Once the import is ready, **Repository** shows the newest available code. You can explore it before running a review. A requirements document alone has no files to browse.

- **Files** shows folders, languages and sizes. Open a file and select a line number to link to it. Change the end of the link to `#L10-L20` to highlight lines 10 through 20. The recipient needs access to the project. If the source changes, open Files again and check the new lines. Binary, oversized and highly compressed files may have no preview. Imports can omit files altogether.
- **Code map** searches names and paths. Select a result to see the declaration. People who can run reviews can choose **Rebuild index** to scan the stored archive again. To see newer code, import a new source.
- **Wiki** starts with an overview. Pick a folder to see its key files, symbols, entry points, dependencies and routes where detected. Follow a citation to check the code. **Generated without AI** means the page uses the index alone.
- **Ask** works best with a file, route or function name. Without a model, you see matching files and symbols. With a model, check each answer against its links. Keep passwords and keys out of questions. A configured model may receive your question and matching index details.

The index reads code without running it. It can miss generated routes and declarations spread across several lines. Each snapshot holds up to 50,000 entries. The file list remains available when this limit is reached.

## Migration plan

Open a project and finish a review or open Files to index an uploaded archive. In **Migration plan**, choose AWS, Azure or GCP and select **Create plan**. Anyone who can run a review can create and edit drafts. Viewers can read and download plans.

- **Waves** groups the work in order. Start with wave 1. Each card shows what the component needs, where the system found it and what to check. A related match or file start only points you to the file. Verify the connection yourself. A plan based on requirements is a proposal.
- **Edit component** changes the wave, strategy and notes. Components in a circular dependency move together. Check any wave order warnings. Keep secrets out of notes and approval reasons.
- **Components** compares effort, risks and suggested services. S, M and L mean small, medium and large. Cost compares the three clouds for the original workload. It does not predict a bill or change when you edit a card.
- **Terraform** previews the files. Numbers in the README follow the Components table. Download the ZIP for technical review. Check the database engine, container settings, network and permissions. Some services need manual work. No resources are created.

Use Markdown or CSV to download the selected version. An organization owner or admin can type a reason and select **Approve and lock**. Approval locks that version. It does not start a migration. **Generate new version** builds a fresh draft from the latest eligible input. Previous edits stay in their original versions. Changing the cloud takes effect when you generate a new version.

## Review data pipelines

Run a review with a code archive or Git snapshot. Open **Data pipelines** in the review. Older reviews do not have this section.

- Open **Inventory** to see jobs, tasks, schedules, model settings and other details found in the files.
- Read **Lineage** to see which jobs read or write each table, model, topic or file. Select a file and line to open **Files**. If the project has a newer source, Files warns you instead of showing the wrong line.
- Use **Pipeline findings** to check risks and suggested fixes. The main findings list lets you change a finding’s status. Check inherited settings and actual data sizes before making changes.
- Generate a new project plan to see suggested cloud services and the order for moving related jobs and data. A topic must be available before its clients. A job that builds a model comes before jobs that read it.

The review reads code without running it. “No data pipelines found in this source” means the scan found no supported patterns. It can miss names built at run time, custom layouts and excluded files.

## Legacy code quick scan

Open [Quick scan](/quick-scan/) without an account. Paste plain text or select up to ten text files (500 KiB combined). Remove credentials first. Each rule counts once per input and each listed package once per manifest. Review suggested targets manually. If a file cannot be read, the remaining inputs still run. An unsupported extension gets credential checks only. A malformed package.json can still yield credential warnings and readable dependency entries. Look for **Partial scan** and correct the indicated inputs before comparing counts. **Copy summary** shares severity counts, the partial scan label when applicable and the public tool URL. File names, code and diagnostic details stay in the tab. Clear resets the inputs and results. Starting a full review opens sign-up separately and carries no code across.

## Migration guides

The [guide library](/guides/) includes runtime upgrades, AngularJS, jQuery, COBOL, cloud cutovers and incremental service extraction. Each guide pairs a checklist with answers to common migration questions. The .NET checklist distinguishes an intermediate .NET 8 build from a supported production target.

### Invitation and setup recovery

To switch accounts on an invitation, choose **Sign out and use the invited email**. The tab remembers the invitation for the next sign-in for up to 15 minutes. Confirm it yourself after signing in. The original link remains usable until acceptance, revocation, expiry or deletion of the organization. Members hides the copy control and updates pending counts at expiry. Accepting another invitation to an organization you already belong to preserves your existing role.

If account details fail to load temporarily, choose **Retry**. An expired session takes you back to sign-in. If another tab changes the selected organization, reload and check the organization before entering any code or provider credentials. Changing the provider address clears a newly typed key.

If creating a workspace or starting a review fails, retry in the same tab. Completed setup steps are retained. The source is locked after it has been added. Review the processing notice before starting.
