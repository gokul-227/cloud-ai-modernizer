"use client";

import { takeInvitation } from "@/lib/invitations";
import { Building2, FileSearch, MailOpen } from "lucide-react";
import WorkOS from "./WorkOS";
import { PublicShell } from "@/components/public/PublicShell";
import { ModernizerIllustration } from "@/components/public/ModernizerIllustration";
import { BRAND, Mark } from "@/components/Brand";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Loading } from "@/components/ui";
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
    <PublicShell>
      <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:gap-x-6 md:px-6 lg:gap-x-10 lg:px-8">
        <header className="public-hero rounded-2xl p-5 sm:p-7">
          <h1 className="flex items-center gap-3 text-2xl font-bold">
            <span className="hidden md:block"><Mark /></span> {BRAND}
          </h1>
          <p className="mt-3 text-slate-600 dark:text-slate-400">
            Review your code and compare ways to move your product to the cloud.
          </p>
          <div className="mx-auto mt-4 hidden max-w-xl md:block"><ModernizerIllustration /></div>
        </header>

        <section aria-labelledby="sign-in" className="panel self-center border-t-4 border-brand-500 p-4 sm:p-6 md:col-start-2 md:row-span-2 md:row-start-1">
          <h2 id="sign-in" className="mb-4 text-xl font-bold">{mode === "workos" ? "Sign in or sign up" : "Sign in"}</h2>
          {!mode ? <Loading label="Loading sign-in options" /> : mode === "unavailable" ? (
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
          <div className="mt-5 flex items-start gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <MailOpen className="size-5 shrink-0 text-link" aria-hidden />
            <p className="text-xs text-slate-500">
              <strong className="block text-sm text-slate-900 dark:text-slate-100">Have an invitation?</strong>
              Sign in with the email address that received the invite. If you aren’t returned to confirmation, open the invite link again.
            </p>
          </div>
        </section>

        <aside aria-label="After sign-in" className="grid gap-4 lg:grid-cols-2">
          <div className="panel flex items-start gap-3 p-4">
            <span className="color-tile flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 text-white">
              <Building2 className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-semibold">{mode === "workos" ? "Start free" : "Choose an organization"}</h2>
              <p className="text-slate-600 dark:text-slate-400">{mode === "workos" ? "We’ll create your organization. Name your workspace and bring your own AI key or use our free trial." : "Open your team’s projects or create an organization for your first project."}</p>
            </div>
          </div>
          <div className="panel flex items-start gap-3 p-4">
            <span className="color-tile flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white">
              <FileSearch className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-semibold">Review a project</h2>
              <p className="text-slate-600 dark:text-slate-400">Find issues in your files and see which fixes to tackle first.</p>
            </div>
          </div>
        </aside>
      </div>
    </PublicShell>
  );
}
