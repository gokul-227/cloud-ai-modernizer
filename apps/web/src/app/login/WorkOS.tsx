import { takeInvitation } from "@/lib/invitations";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { api, session, type TokenPair } from "@/lib/api";
import { track } from "@/lib/analytics";
import { attributionHeader, clearAttribution } from "@/lib/attribution";

const base = "/api/v1/auth/workos/";
const PROVIDERS_KEY = "acf.auth-providers";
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

function ProviderMark({ id }: { id: string }) {
  if (id === "microsoft") return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 21 21">
    <path fill="#f25022" d="M0 0h10v10H0z"/><path fill="#7fba00" d="M11 0h10v10H11z"/>
    <path fill="#00a4ef" d="M0 11h10v10H0z"/><path fill="#ffb900" d="M11 11h10v10H11z"/>
  </svg>;
  if (id === "google") return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
    <path fill="#4285f4" d="M23.5 12.3q0-1.2-.22-2.3H12v4.6h6.45a5.52 5.52 0 0 1-2.4 3.6v3h3.88q3.57-3.2 3.57-8.9"/>
    <path fill="#34a853" d="M12 24q4.86 0 7.93-2.8l-3.88-3A7.2 7.2 0 0 1 5.3 14.3H1.2v3.1A12 12 0 0 0 12 24"/>
    <path fill="#fbbc05" d="M5.3 14.3a7.3 7.3 0 0 1 0-4.6V6.6H1.2a12 12 0 0 0 0 10.8z"/>
    <path fill="#ea4335" d="M5.3 9.7A7.2 7.2 0 0 1 16.9 6.8l3.45-3.4A12 12 0 0 0 1.2 6.6z"/>
  </svg>;
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
    <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.49-2.7-.94-2.7-.94-.36-.93-.89-1.18-.89-1.18-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.67.07-.52.28-.87.51-1.07-1.78-.2-3.65-.89-3.65-3.96 0-.88.31-1.59.82-2.15-.08-.2-.35-1.02.08-2.12 0 0 .67-.22 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.43 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.08-1.88 3.75-3.66 3.95.29.25.54.74.54 1.5v2.18c0 .21.15.45.55.38A8 8 0 0 0 8 0Z"/>
  </svg>;
}

/** Button-shaped placeholders while the provider list arrives, so the form does not jump. */
export function ChoicesPlaceholder({ rows = 2 }: { rows?: number }) {
  return <div role="status" aria-label="Loading sign-in options" className="space-y-3">
    {Array.from({ length: rows }, (_, i) => <div key={i} aria-hidden className="h-11 animate-pulse rounded-md bg-pressed motion-reduce:animate-none" />)}
    <p aria-hidden className="text-center text-fg-muted">or use your email</p>
  </div>;
}

export default function WorkOS() {
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[] | null>(null);
  const [wait, setWait] = useState(0);
  const [opening, setOpening] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const boxes = useRef<HTMLInputElement[]>([]);
  const [providers, setProviders] = useState<string[] | null>(null);

  useEffect(() => {
    // Show the remembered choices at once, then the live list from the server.
    try { const known = localStorage.getItem(PROVIDERS_KEY); if (known !== null) queueMicrotask(() => setProviders(p => p ?? known.split(",").filter(id => id in LABELS))); } catch { /* storage may be blocked */ }
    api<{ providers: string[] }>(base + "config", { org: false })
      .then(c => {
        const list = Object.keys(LABELS).filter(id => c.providers.includes(id));
        try { localStorage.setItem(PROVIDERS_KEY, list.join(",")); } catch { /* storage may be blocked */ }
        setProviders(list);
      }).catch(() => setProviders(p => p ?? []));
  }, []);

  useEffect(() => {
    const reset = () => setOpening(undefined);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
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
      if (params.has("error")) throw new Error(params.get("error") === "access_denied"
        ? "Sign-in cancelled. Try again or use your email."
        : "Sign-in failed. Try again or use your email.");
      if (!code_verifier || !code) throw new Error("Sign-in was interrupted. Please try again.");
      try {
        finish(await request<TokenPair>("callback", { code, code_verifier }, attributionHeader()));
      } catch {
        throw new Error("Sign-in failed. Try again or use your email.");
      }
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
    if (busy || opening) return;
    if (!digits) void send();
    else void run(async () => finish(await request<TokenPair>("magic-auth/verify", { email, code: digits.join("") }, attributionHeader())));
  }}>
    <ErrorNotice error={error} />
    {!digits ? <>
      {providers === null ? <ChoicesPlaceholder /> : providers.length > 0 && <>
        {providers.map(id =>
          <Button key={id} type="button" className="w-full h-11" variant="secondary"
            disabled={busy || !!opening} loading={opening === id}
            onClick={() => run(async () => {
              setOpening(id);
              try { await authorize(id); }
              catch {
                setOpening(undefined);
                throw new Error("Could not start sign-in. Try again or use your email.");
              }
            })}>
            <ProviderMark id={id} />
            {opening === id ? "Opening " + LABELS[id] + "…" : "Continue with " + LABELS[id]}
          </Button>)}
        <p className="text-center text-fg-muted">or use your email</p>
      </>}
      <Field label="Email"><Input name="email" autoComplete="email" type="email" required disabled={busy}
        value={email} onChange={event => setEmail(event.target.value)} /></Field>
    </> : <>
      <p role="status">Enter the code sent to <strong className="wrap-anywhere">{email}</strong>.</p>
      <fieldset className="grid grid-cols-6 gap-1">
        <legend className="sr-only">Six-digit email code</legend>
        {digits.map((digit, i) => <input key={i} ref={node => { if (node) boxes.current[i] = node; }}
          aria-label={`Digit ${i + 1}`} inputMode="numeric" required pattern="[0-9]" value={digit}
          className="h-11 min-w-0 rounded-md bg-slate-50 text-center text-xl dark:bg-slate-800"
          autoComplete={i === 0 ? "one-time-code" : "off"} onFocus={e => e.target.select()}
          onPaste={e => { e.preventDefault(); enter(i, e.clipboardData.getData("text").replace(/\s/g, "")); }}
          onChange={e => enter(i, e.target.value)}
          onKeyDown={e => { if (e.key === "Backspace" && !digit) boxes.current[i - 1]?.focus(); }} />)}
      </fieldset>
      <div className="flex flex-wrap justify-between">
        <Button type="button" variant="ghost" disabled={busy || !!wait} onClick={send}>{wait ? `Resend in ${wait}s` : "Resend code"}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={event => {
          const form = event.currentTarget.form;
          setDigits(null);
          setError(null);
          requestAnimationFrame(() => {
            const input = form?.querySelector<HTMLInputElement>('input[name="email"]');
            input?.focus();
            input?.select();
          });
        }}>Change email</Button>
      </div>
    </>}
    <Button className="w-full" type="submit" disabled={!!opening} loading={busy && !opening}>{digits ? "Verify code" : "Send code"}</Button>
    {!digits && <>
      <div className="space-y-2 border-t border-divider pt-4 text-center">
        <p className="text-xs text-fg-muted">New here? Enter your email above to receive a verification code.</p>
        <button type="submit" className="action soft hover:brightness-95 dark:hover:brightness-125" disabled={busy || !!opening}>Create new account</button>
      </div>
    </>}
    <p className="text-xs text-slate-500">By continuing, you agree to our <a className="text-link underline" href="/terms/">Terms</a> and acknowledge our <a className="text-link underline" href="/privacy/">Privacy notice</a>.</p>
  </form>;
}
