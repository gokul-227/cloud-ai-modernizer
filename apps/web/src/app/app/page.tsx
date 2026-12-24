"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";

export default function AppIndex() {
  const router = useRouter();
  useEffect(() => router.replace("/app/dashboard/"), [router]);
  return <main className="mx-auto max-w-3xl p-4"><Loading label="Opening your organization dashboard" /></main>;
}
