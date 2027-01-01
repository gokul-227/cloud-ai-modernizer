"use client";

import { takeInvitation } from "@/lib/invitations";
import { Building2, Check, FileSearch, MailOpen } from "lucide-react";
import WorkOS, { ChoicesPlaceholder } from "./WorkOS";
import { PublicShell } from "@/components/public/PublicShell";
import { BRAND, Mark } from "@/components/Brand";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { Art } from "@/components/Art";
import { api, session } from "@/lib/api";
import { useAuthMode } from "@/lib/hooks";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [passcode, setPasscode] = useState("");
  const mode = useAuthMode();
  const demo = mode === "demo";
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { access_token } = await api<{ access_token: string }>(demo ? "/api/v1/auth/demo-token" : "/api/v1/auth/dev-token", {
        body: { email, name: name || email.split("@")[0], ...(demo ? { passcode } : {}) },
        org: false,
      });
      session.setToken(access_token);
      router.replace(takeInvitation() ?? "/select/");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell compact>
      <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-8 md:min-h-[calc(100dvh-7.5rem)] md:py-12 md:grid-cols-[minmax(0,1fr)_396px] md:px-6 lg:gap-16">
        <header className="max-md:text-center md:head-surface md:rounded-2xl md:p-8 md:shadow-card">
          <h1 className="flex items-center gap-3 text-[28px] leading-8 font-bold text-link max-md:justify-center md:text-[32px] md:leading-9">
            <Mark size={48} /> {BRAND}
          </h1>
          <p className="mt-3 text-xl leading-7 md:max-w-md md:text-2xl">
            Review your code and compare ways to move your product to the cloud.
          </p>
          <ul className="mt-5 hidden space-y-2 text-fg-muted md:block">
            {["Your code is read, never run", "Findings ranked by severity, with file and line", "Free during launch with your own AI key or the 3-review trial"].map(text => (
              <li key={text} className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-link" aria-hidden />{text}</li>
            ))}
          </ul>
          <Art scene="reviews" size={320} className="mt-6 hidden md:block" />
        </header>

        <div className="space-y-4">
        <section aria-labelledby="sign-in" className="rounded-lg bg-surface p-4 shadow-card sm:p-6">
          <h2 id="sign-in" className="mb-4 text-xl font-bold">{mode === "workos" ? "Sign in or sign up" : "Sign in"}</h2>
          {!mode ? <div className="space-y-3"><ChoicesPlaceholder /><div aria-hidden className="h-[4.5rem] animate-pulse rounded-md bg-pressed motion-reduce:animate-none" /></div> : mode === "unavailable" ? (
            <p role="alert">Could not load sign-in options. <a className="text-link underline" href="/login/">Try again</a></p>
          ) : mode === "dev" || demo ? (
            <form onSubmit={submit} aria-busy={busy} className="space-y-4">
              <p className="soft rounded-md px-3 py-2 text-xs">
                {demo
                  ? "Demo environment. Enter the passcode you were given. Demo data may be reset."
                  : "Development sign-in. Use your work email."}
              </p>
              <Field label="Work email">
                <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label="Name (optional)">
                <Input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
              </Field>
              {demo && (
                <Field label="Demo passcode">
                  <Input type="password" required autoComplete="current-password" value={passcode} onChange={(e) => setPasscode(e.target.value)} />
                </Field>
              )}
              <ErrorNotice error={error} />
              <Button type="submit" loading={busy} className="w-full">
                {busy ? "Signing in…" : "Continue"}
              </Button>
            </form>
          ) : (
            <WorkOS />
          )}
          <div className="mt-5 flex items-start gap-3 border-t border-divider pt-4">
            <MailOpen className="size-5 shrink-0 text-link" aria-hidden />
            <p className="text-xs text-fg-muted">
              <strong className="block text-sm text-fg">Have an invitation?</strong>
              Sign in with the email address that received the invite. If you aren’t returned to confirmation, open the invite link again.
            </p>
          </div>
        </section>

        <aside aria-label="After sign-in" className="grid gap-3 px-1 text-sm">
          <p className="flex items-start gap-2 text-fg-muted"><Building2 size={16} className="mt-0.5 shrink-0" aria-hidden /><span><strong className="text-fg">{mode === "workos" ? "Start free" : "Choose an organization"}.</strong> {mode === "workos" ? "We’ll create your organization. Name your workspace and bring your own AI key or use our free trial." : "Open your team’s projects or create an organization for your first project."}</span></p>
          <p className="flex items-start gap-2 text-fg-muted"><FileSearch size={16} className="mt-0.5 shrink-0" aria-hidden /><span><strong className="text-fg">Review a project.</strong> Find issues in your files and see which fixes to tackle first.</span></p>
        </aside>
        </div>
      </div>
    </PublicShell>
  );
}
