# Public pages redesign

## Scope and status

“Done” means implemented and covered by frontend tests. Browser and default build verification remain open for all five pages.

| Route | Status | Changes |
| --- | --- | --- |
| / | Done | Two-column hero, labelled HTML example with architecture, evidence and a recommendation, review steps, outputs, sources, integration status, security, FAQ and final action. |
| /login/ | Done | Branded two-column layout, sign-in context, invite guidance, busy and error feedback, unavailable SSO message. |
| /onboarding/ | Done | Setup progress rail, phone step row, organisation and workspace guidance, submission feedback. |
| /select/ | Done | Progress, role and membership list, staff access, loading, empty and error states. |
| /accept/ | Partly | Explains what joining does, which email to use, missing links and acceptance errors. The pre-accept screen cannot identify the organisation or role from the existing flow. It asks the recipient to check with the sender. |
| /app/* and /staff/* | Not touched | Outside scope. |

Shared components in apps/web/src/components/public use the existing brand, theme tokens and native dialog. The public bar includes local section and integration search, desktop icon links, phone bottom navigation with safe-area spacing and the existing theme preference. The landing account icon links to sign-in. No account identity is assumed.

No changes to authentication, token handling, request contracts, permissions, redirects, billing, shared UI or global CSS. No schema changes needed. No dependencies installed, commits, pushes or deployments.

## Findings

- The connector catalogue describes public GitHub imports, but the review fetcher also accepts public GitLab and Bitbucket URLs. The page separates snapshot imports from planned full integrations. Setup-dependent connections are labelled unverified. No provider was contacted.
- The example illustrates the existing iac.docker-latest finding from the infrastructure analyser. It has no invented scores, customer results or run status.
- A missing invite token previously left the accept button disabled without explanation. The page now explains how to recover.
- The installed Next Link normalises trailing slashes in Vitest. The static export contained all three expected /login/ links with trailing slashes. jsdom lacks showModal, so the search test supplies the open behaviour locally. No existing tests were changed or removed.

## Verification

Commands ran in apps/web unless indicated. Ten new tests cover the five routes.

| Command | Result |
| --- | --- |
| `npm run typecheck; npm run lint; npm test` | Repeated after setup areas and shared shell. Early concurrent edits caused missing shell and Brand imports, lint failures and an onboarding suite import failure with 102 tests passing. Shell check had 106 passing tests with an incomplete accept import. Subsequent setup checks passed at 107 and 109 tests. |
| `npm run lint; npm run typecheck; npm test` | Initial login check caught the same unfinished accept import. 106 tests passed. |
| `npm run typecheck && npm run lint && npm test && npm test -- src/app/login` | Passed, 107 overall and 3 focused login tests. |
| `git diff --check -- src/app/login` | Passed. |
| `npm run typecheck; npm run lint; npm test` | First landing check passed types and lint. Two new tests failed on the Next Link and jsdom differences described above. Corrected the test setup and route expectation. |
| `npm run typecheck && npm run lint && npm test && npm run build` | Types and lint passed. All 112 tests passed across 25 files. Vite warns about future native loading of the existing config. Default Next build failed because the sandbox denied Turbopack a local port for its CSS loader process. |
| `npm run build -- --webpack` | Exit 0, all 24 static pages generated. This bypasses the project's Turbopack-only Tailwind loader. The output contains raw @apply directives. Do not deploy this fallback output. |
| `rg -o 'href="/login/?"' out/index.html` | Three links to /login/. |
| `rg -o '@apply|\.round-control\{' out/_next/static/css \| head` | Confirmed unprocessed CSS. |
| `git diff --check` from repository root | Passed. |

Standalone Tailwind check passed with the installed compiler. The first attempt omitted the required negated field, corrected below.

```sh
node --input-type=module <<'JS'
import {compile} from '@tailwindcss/node';
import {Scanner} from '@tailwindcss/oxide';
import {readFileSync} from 'node:fs';
const base = process.cwd() + '/src';
const compiler = await compile(readFileSync(base+'/app/globals.css','utf8'),{base:base+'/app',onDependency(){}});
const css = compiler.build(new Scanner({sources:[{base,negated:false,pattern:'**/*.tsx'}]}).scan());
for(const name of ['panel','action','round-control','soft','md:grid-cols-[4fr_5fr]','lg:w-[40%]','aria-[current=step]:soft']){
  if(!css.includes('.'+name.replace(/([^\w-])/g,'\\$1'))) throw Error(name);
}
JS
```

## Remaining verification

Run `npm run build` in an environment that allows the Turbopack worker to bind locally. Check light and dark layouts at 1440×900, 1280, 768, 390 and 360 pixels, horizontal overflow, phone bottom spacing, keyboard focus, dialog Escape and focus return, touch sizes and contrast in a browser. No browser runner was installed in the web project. Visual fit and WCAG AA have not been independently verified.

No live sign-in, invitation, provider, API contract, Docker/Postgres, tenant isolation or end-to-end runs were performed. This was an offline frontend change. A named invite preview would require an approved source of pre-acceptance details, outside the unchanged API flow.
