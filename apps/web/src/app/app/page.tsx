"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CloudIllustration } from "@/components/CloudIllustration";

export default function AppIndex() {
  const router = useRouter();
  useEffect(() => router.replace("/app/dashboard/"), [router]);
  return <main className="mx-auto grid min-h-[65vh] max-w-3xl place-items-center p-4"><div className="panel w-full rounded-xl bg-gradient-to-br from-blue-50 to-purple-50 p-6 text-center dark:from-slate-800 dark:to-slate-900"><CloudIllustration tone="blue"/><h1 className="mt-3 text-2xl font-bold">AI Software Modernizer</h1><p className="mt-2 text-slate-600 dark:text-slate-300">Opening your organization dashboard…</p></div></main>;
}
