"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { featureFor, pageCategory, referrerType, track, trackOnce } from "@/lib/analytics";
import { captureAttribution } from "@/lib/attribution";

/**
 * One anonymous landing_viewed per tab session (page category and referrer type only: no URL, no id,
 * no cookie), first-touch attribution capture, feature_used once per app screen per tab session, and
 * support_requested when a contact email link is opened. Renders nothing.
 */
export function VisitBeacon() {
  const pathname = usePathname() ?? "/";
  useEffect(() => {
    captureAttribution();
    if (!pathname.startsWith("/app") && !pathname.startsWith("/staff") && !pathname.startsWith("/accept")) {
      trackOnce("landing", "landing_viewed", {
        page: pageCategory(pathname), referrer: referrerType(document.referrer, location.host),
      });
    }
    const feature = featureFor(pathname);
    if (feature) trackOnce(`feature.${feature}`, "feature_used", { feature });
  }, [pathname]);
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.("a[href^='mailto:']");
      if (link) track("support_requested", { channel: "email" });
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
