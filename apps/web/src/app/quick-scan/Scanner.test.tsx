import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { scan } from "@/lib/quickScan";
import { Scanner } from "./Scanner";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["a.py", "print x", "Python 2"],
  ["a.java", "new Integer(3)", "Java"],
  ["a.cs", "HttpContext.Current", ".NET"],
  ["a.html", '<div ng-app="">', "AngularJS"],
  ["a.js", "$.ajax()", "jQuery"],
  ["a.cbl", "IDENTIFICATION DIVISION.", "COBOL"],
  ["package.json", '{"dependencies":{"react":"^16.1"}}', "react"],
  ["requirements.txt", "Django==2.0", "django"],
  ["pom.xml", "<dependency><artifactId>spring-core</artifactId><version>5.1</version></dependency>", "spring-core"],
])("checks %s and pasted text", (name, text, label) => {
  for (const input of [name, ""]) expect(scan(text, input)[0]?.title).toContain(label);
});

it("limits matches by file and version", () => {
  expect(scan("print (value)\nprintable = True")).toEqual([]);
  expect(scan("print x", "a.js")).toEqual([]);
  expect(scan("Django==5.0")).toEqual([]);
  expect(() => scan("{", "package.json")).toThrow(/Invalid/);
  expect(() => scan("\0")).toThrow(/text files/);
});

it("reads local inputs and shares only severity counts and a fixed URL", async () => {
  const writeText = vi.fn();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<Scanner />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: 'password = "' + "x".repeat(12) + '"' } });
  fireEvent.change(screen.getByLabelText(/choose local/), { target: { files: [{ name: "private.py", size: 12, text: async () => "print sample" }] } });
  fireEvent.click(screen.getByText("Scan locally"));
  expect(await screen.findByText(/embedded credential/)).toBeTruthy();
  fireEvent.click(screen.getByText("Copy summary"));
  await screen.findByText("Summary copied.");
  expect(writeText).toHaveBeenCalledWith("Legacy code quick scan · 2 high, 0 medium, 0 info signals. Static hints only. Try it locally at https://ai-software-modernizer.com/quick-scan/");
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Clear"));
  expect(screen.queryByText("Copy summary")).toBeNull();
});

it("rejects empty and oversized inputs before reading", async () => {
  render(<Scanner />);
  fireEvent.click(screen.getByText("Scan locally"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/choose local/), { target: { files: [{ size: 512001 }] } });
  fireEvent.click(screen.getByText("Scan locally"));
  expect((await screen.findByRole("alert")).textContent).toContain("500 KiB");
});

it("reports the first affected line without copying credentials, source or paths into signals", () => {
  const marker = crypto.randomUUID();
  const text = ["# local settings", "SERVICE_API_KEY=" + marker, "SERVICE_API_KEY=" + marker].join("\r\n");
  const signals = scan(text, "internal.env");
  expect(signals).toMatchObject([{ severity: "High", line: 2 }]);
  expect(JSON.stringify(signals)).not.toContain(marker);
  expect(JSON.stringify(signals)).not.toContain("internal.env");
  expect(scan("SERVICE_API_KEY=" + "${KEY}")).toEqual([]);
});

it("distinguishes modern date access from an old java.util.Date getter", () => {
  expect(scan("LocalDate today = LocalDate.now(); today.getYear();", "Dates.java")).toEqual([]);
  expect(scan("java.util.Date old = new java.util.Date(); old.getYear();", "Dates.java")).toHaveLength(1);
});

it("rejects malformed manifests and ignores commented-out Maven dependencies", () => {
  expect(() => scan('{"dependencies": "invalid"}', "package.json")).toThrow(/Invalid/);
  expect(() => scan('{"dependencies": {')).toThrow(/Invalid/);
  expect(scan("<!-- <dependency><artifactId>junit</artifactId><version>4.0</version></dependency> -->", "pom.xml")).toEqual([]);
});

it("keeps the share text selectable after clipboard denial and invalidates it on edits", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) } });
  render(<Scanner />);
  const paste = screen.getByRole("textbox");
  fireEvent.change(paste, { target: { value: "print(message)" } });
  fireEvent.click(screen.getByText("Scan locally"));
  expect(await screen.findByText(/No rules matched/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Run a full AI review/ }).getAttribute("href")).toMatch(/^\/login\/?$/);
  fireEvent.click(screen.getByText("Copy summary"));
  await screen.findByText(/copy it manually/);
  fireEvent.change(paste, { target: { value: "print message" } });
  expect(screen.queryByText("Copy summary")).toBeNull();
});

it("retains other files and credential warnings when one read and one manifest fail", async () => {
  const marker = crypto.randomUUID();
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<Scanner />);
  fireEvent.change(screen.getByLabelText(/choose local/), { target: { files: [
    { name: "broken.py", size: 15, text: async () => { throw new Error(marker); } },
    { name: "package.json", size: 150, text: async () => JSON.stringify({ password: marker, dependencies: { react: "16.2", jquery: false } }) },
    { name: "private.py", size: 15, text: async () => "print sample" },
  ] } });
  fireEvent.click(screen.getByText("Scan locally"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/File 1 .*Could not read.*File 2 .*Invalid package.json/);
  expect(screen.getByText(/embedded credential/)).toBeTruthy();
  expect(screen.getByText(/Python 2/)).toBeTruthy();
  expect(document.body.textContent).not.toContain(marker);
  fireEvent.click(screen.getByText("Copy summary"));
  await screen.findByText("Summary copied.");
  expect(writeText.mock.calls[0][0]).toContain("Partial scan · 2 high, 1 medium, 0 info");
  expect(writeText.mock.calls[0][0]).not.toMatch(/broken|private|package/);
  expect(writeText.mock.calls[0][0]).not.toContain(marker);
  fireEvent.click(screen.getByText("Clear"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("does not offer a clean report when every file is unsupported or unreadable", async () => {
  render(<Scanner />);
  fireEvent.change(screen.getByLabelText(/choose local/), { target: { files: [
    { name: "binary.py", size: 1, text: async () => "\0" },
    { name: "notes.txt", size: 7, text: async () => "print x" },
  ] } });
  fireEvent.click(screen.getByText("Scan locally"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/non-empty text.*Credential checks only/);
  expect(screen.queryByText(/No rules matched/)).toBeNull();
  expect(screen.queryByText("Copy summary")).toBeNull();
});

it("keeps ambiguous npm ranges and unrelated Maven groups out of old-major counts", () => {
  expect(scan('{"dependencies":{"react":"^16.2 || ^19"}}', "package.json")).toEqual([]);
  const artifact = "<artifactId>spring-core</artifactId><version>5.1.0.RELEASE</version>";
  expect(scan("<dependency><groupId>com.example</groupId>" + artifact + "</dependency>", "pom.xml")).toEqual([]);
  expect(scan("<dependency><groupId>org.springframework</groupId>" + artifact + "</dependency>", "pom.xml")).toHaveLength(1);
  expect(scan("<dependency><exclusions><exclusion>" + artifact + "</exclusion></exclusions></dependency>", "pom.xml")).toEqual([]);
});

it("recognizes pip extras without counting invalid version prefixes", () => {
  expect(scan("Django[argon2]==2.1 ; python_version < '3.10'", "requirements.txt")).toHaveLength(1);
  expect(scan("Django==2oops", "requirements.txt")).toHaveLength(0);
});

it("scans an editable example only when the input is empty", async () => {
  render(<Scanner />);
  const example = () => screen.queryByRole("button", { name: /Scan Python example/ });
  fireEvent.click(example()!);
  expect(await screen.findByText(/Modernisation report · 1 signal$/)).toBeTruthy();
  const snippet = screen.getByLabelText(/Paste code/) as HTMLTextAreaElement;
  expect(snippet.value).toContain("print item");
  expect(example()).toBeNull();
  fireEvent.change(snippet, { target: { value: "my code" } });
  expect(example()).toBeNull();
  fireEvent.click(screen.getByText("Clear"));
  expect(example()).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/choose local/), { target: { files: [new File(["x"], "x.py")] } });
  expect(example()).toBeNull();
});
