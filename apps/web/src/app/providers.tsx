"use client";

import { followDisplay } from "@/lib/display";
import { watchErrors } from "@/lib/browser-errors";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { freshToken, refreshDelay, ApiError } from "@/lib/api";
import { VisitBeacon } from "@/components/VisitBeacon";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(followDisplay, []);
  useEffect(() => watchErrors(), []);
  useEffect(() => {
    const timer = setInterval(() => {
      if ((refreshDelay() ?? 1) <= 0) void freshToken().catch(() => undefined);
    }, 30000);
    return () => clearInterval(timer);
  }, []);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
        },
      }),
  );
  return <QueryClientProvider client={client}><VisitBeacon />{children}</QueryClientProvider>;
}
