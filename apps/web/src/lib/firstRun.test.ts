import { describe, expect, it } from "vitest";
import { invalidSlug, canAdvance, defaultStage, emptySource, firstRunChecklist, isPublicGitUrl, reviewHref, slugify, sourceError, sourceRequest, trialMessage } from "./firstRun";

describe("firstRun helpers", () => {
  it("slugifies with a minimum length", () => {
    expect(slugify("My Shop!")).toBe("my-shop");
    expect(slugify("A")).toBe("a00");
    expect(slugify("x".repeat(62) + " other")).toBe("x".repeat(62));
    expect(slugify("x".repeat(80)).length).toBe(63);
  });
  it("validates public git urls", () => {
    expect(isPublicGitUrl("https://github.com/o/r")).toBe(true);
    expect(isPublicGitUrl("http://github.com/o/r")).toBe(false);
    expect(isPublicGitUrl("https://github.com/o")).toBe(false);
    expect(isPublicGitUrl("nope")).toBe(false);
    expect(isPublicGitUrl("https://user@example.org/a/b")).toBe(false);
    expect(isPublicGitUrl("https://example.org/a/b?param=1")).toBe(false);
    expect(isPublicGitUrl("https://example.org/a/b#fragment")).toBe(false);
  });
  it("reports source problems per kind", () => {
    const d = emptySource();
    expect(sourceError(d)).toMatch(/20 characters/);
    expect(sourceError({ ...d, requirements: "A marketplace for local tutors" })).toBeNull();
    expect(sourceError({ ...d, kind: "git", url: "https://gitlab.com/a/b" })).toBeNull();
    expect(sourceError({ ...d, kind: "github", githubIntegration: "i" })).toMatch(/repository/);
    expect(sourceError({ ...d, kind: "archive", file: { name: "a.tar", size: 1 } })).toMatch(/zip/);
    expect(sourceError({ ...d, kind: "archive", file: { name: "a.zip", size: 60 * 1024 * 1024 } })).toMatch(/50 MB/);
    expect(sourceError({ ...d, kind: "archive", file: { name: "a.ZIP", size: 10 } })).toBeNull();
  });
  it("builds source requests", () => {
    const d = { ...emptySource(), requirements: "  hello world  ", url: " https://github.com/o/r " };
    expect(sourceRequest("p1", d)).toEqual({
      path: "/api/v1/projects/p1/sources/requirements",
      body: { name: "Product requirements", content: "hello world" },
    });
    expect(sourceRequest("p1", { ...d, kind: "git" })?.body).toEqual({ url: "https://github.com/o/r" });
    expect(sourceRequest("p1", { ...d, kind: "github", githubIntegration: "g", githubRepo: "o/r" })?.body).toEqual({
      integration_id: "g",
      repository: "o/r",
    });
    expect(sourceRequest("p1", { ...d, kind: "archive" })).toBeNull();
  });
  it("gates steps and picks defaults", () => {
    const s = { workspaceName: "", workspaceId: "w", projectName: "Shop", source: emptySource() };
    expect(canAdvance("project", s)).toBe(true);
    expect(canAdvance("project", { ...s, workspaceId: "", workspaceName: "x" })).toBe(false);
    expect(canAdvance("source", s)).toBe(false);
    expect(canAdvance("options", s)).toBe(true);
    expect(defaultStage("requirements")).toBe("idea");
    expect(defaultStage("git")).toBe("early");
    expect(reviewHref("a b")).toBe("/app/reviews/detail/?id=a%20b");
  });
  it("derives checklist progress from real organization counts", () => {
    expect(firstRunChecklist({projects:0,reviews:0,members:1,hasProvider:false}).map(x=>x.done)).toEqual([false,false,false,false]);
    expect(firstRunChecklist({projects:1,reviews:1,members:2,hasProvider:true}).map(x=>x.done)).toEqual([true,true,true,true]);
  });
  it("describes trial access without claiming a count the API does not expose", () => {
    expect(trialMessage({has_org_provider:false,trial_exhausted:false,platform_fallback:false})).toMatch(/Static checks/);
    expect(trialMessage({has_org_provider:false,trial_exhausted:false,ai_providers:[]})).toMatch(/Static checks/);
    expect(trialMessage({has_org_provider:false,trial_exhausted:false})).toMatch(/trial is available/);
    expect(trialMessage({has_org_provider:false,trial_exhausted:true})).toMatch(/trial is used/);
    expect(trialMessage({has_org_provider:true,trial_exhausted:true})).toMatch(/configured provider/);
  });
});

it("matches server limits for repository URLs, archives, descriptions and slugs", () => {
  expect(isPublicGitUrl("https://example.org/a/b")).toBe(false);
  expect(isPublicGitUrl("https://github.com/o/r/tree/main")).toBe(true);
  expect(isPublicGitUrl("https://bitbucket.org/o/r/src/../ref")).toBe(false);
  const zip = (size:number) => sourceError({...emptySource(), kind:"archive", file:{name:"code.zip",size}});
  expect(zip(50_000_000)).toBeNull();
  expect(zip(50_000_001)).toMatch(/50 MB/);
  expect(zip(0)).toMatch(/non-empty/);
  expect(sourceError({...emptySource(),requirements:"x".repeat(200001)})).toMatch(/200,000/);
  expect(invalidSlug("ab")).toBe(true);
  expect(invalidSlug("a".repeat(64))).toBe(true);
  expect(invalidSlug(slugify("AB"))).toBe(false);
});
