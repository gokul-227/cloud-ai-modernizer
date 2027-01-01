import { takeInvitation } from "@/lib/invitations";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { api, session, type TokenPair } from "@/lib/api";
import { track } from "@/lib/analytics";
import { attributionHeader, clearAttribution } from "@/lib/attribution";

const base = "/api/v1/auth/workos/";
const LABELS: Record<string, string> = { google: "Google", microsoft: "Microsoft", github: "GitHub" };
const request = <T,>(path: string, body: unknown, headers?: Record<string, string>) =>
  api<T>(base + path, { body, org: false, ...(headers && Object.keys(headers).length ? { headers } : {}) });
// First-touch attribution rides only on the requests that may create the account.

function finish(pair: TokenPair) {
  clearAttribution();
  session.save(pair);
  session.setOrg(pair.new_org ?? null);
  // Start with an empty query cache, even when switching accounts.
  // The staff portal has its own address: sign-in there goes to the portal.
  const admin = window.location.hostname.startsWith("admin.");
  window.location.replace(admin ? "/staff/" : takeInvitation() ?? (pair.new_org ? "/onboarding/first/" : "/select/"));
}

async function authorize(provider: string) {
  track("signup_started", { method: provider.toLowerCase() });
  const state = crypto.randomUUID();
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const code_challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const { url } = await request<{ url: string }>("authorize", {
    provider: provider.toLowerCase(), state, code_challenge, redirect_uri: location.origin + "/login/",
  });
  sessionStorage.setItem("acf.oauth." + state, verifier);
  location.assign(url);
}

export default function WorkOS() {
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[] | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const boxes = useRef<HTMLInputElement[]>([]);
  const [providers, setProviders] = useState<string[]>([]);

  useEffect(() => {
    api<{ providers: string[] }>(base + "config", { org: false })
      .then(c => setProviders(c.providers)).catch(() => setProviders([]));
  }, []);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await task(); } catch (e) { setError(e); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has("code") && !params.has("error")) return;
    history.replaceState(null, "", "/login/");
    const key = "acf.oauth." + params.get("state");
    const code_verifier = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const code = params.get("code");
    void Promise.resolve().then(() => run(async () => {
      if (!code_verifier || !code) throw new Error("Sign-in was interrupted. Please try again.");
      finish(await request<TokenPair>("callback", { code, code_verifier }, attributionHeader()));
    }));
  }, []);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function send() {
    return run(async () => {
      await request("magic-auth/send", { email });
      track("signup_started", { method: "email_code" });
      setDigits(Array(6).fill(""));
      setWait(60);
      requestAnimationFrame(() => boxes.current[0]?.focus());
    });
  }

  function enter(index: number, value: string) {
    if (!digits || value.length > 6 || /\D/.test(value)) return;
    const next = [...digits];
    const start = value.length === 6 ? 0 : index;
    next.splice(start, value.length || 1, ...(value ? value.split("") : [""]));
    setDigits(next.slice(0, 6));
    boxes.current[Math.min(start + value.length, 5)]?.focus();
  }

  return <form className="space-y-3" aria-busy={busy} onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    if (!digits) void send();
    else void run(async () => finish(await request<TokenPair>("magic-auth/verify", { email, code: digits.join("") }, attributionHeader())));
  }}>
    {!digits ? <>
      <Field label="Email"><Input autoComplete="email" type="email" required disabled={busy}
        value={email} onChange={event => setEmail(event.target.value)} /></Field>
    </> : <>
      <p role="status">Enter the code sent to <strong>{email}</strong>.</p>
      <fieldset className="grid grid-cols-6 gap-1">
        <legend className="sr-only">Six-digit email code</legend>
        {digits.map((digit, i) => <input key={i} ref={node => { if (node) boxes.current[i] = node; }}
          aria-label={`Digit ${i + 1}`} inputMode="numeric" required pattern="[0-9]" value={digit}
          className="h-11 min-w-0 rounded-md bg-slate-50 text-center text-xl dark:bg-slate-800"
          autoComplete={i === 0 ? "one-time-code" : "off"} onFocus={e => e.target.select()}
          onPaste={e => { e.preventDefault(); enter(i, e.clipboardData.getData("text").trim()); }}
          onChange={e => enter(i, e.target.value)}
          onKeyDown={e => { if (e.key === "Backspace" && !digit) boxes.current[i - 1]?.focus(); }} />)}
      </fieldset>
      <div className="flex flex-wrap justify-between">
        <Button type="button" variant="ghost" disabled={busy || !!wait} onClick={send}>{wait ? `Resend in ${wait}s` : "Resend code"}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => { setDigits(null); setError(null); }}>Change email</Button>
      </div>
    </>}
    <ErrorNotice error={error} />
    <Button className="w-full" type="submit" loading={busy}>{digits ? "Verify code" : "Send code"}</Button>
    {!digits && <>
      {providers.some(id => LABELS[id]) && <p className="text-center text-fg-muted">or continue with</p>}
      {providers.map(id => LABELS[id]).filter(Boolean).map(name =>
        <Button key={name} type="button" className="w-full" variant="secondary" disabled={busy}
          onClick={() => run(() => authorize(name))}>Continue with {name}</Button>)}
      <div className="space-y-2 border-t border-divider pt-4 text-center">
        <p className="text-xs text-fg-muted">New here? Enter your email above to receive a verification code.</p>
        <button type="submit" className="action bg-[#247c21] text-white hover:bg-[#1e691c]" disabled={busy}>Create new account</button>
      </div>
    </>}
    <p className="text-xs text-slate-500">By continuing, you agree to our <a className="text-link underline" href="/terms/">Terms</a> and acknowledge our <a className="text-link underline" href="/privacy/">Privacy notice</a>.</p>
  </form>;
}
