import { API_URL } from "./api";

export function watchErrors(send = fetch) {
  let remaining = 3;
  function report(event: Event) {
    if (remaining-- <= 0) return;
    const suffix = event.type === "unhandledrejection" ? "?rejection=true" : "";
    void send(API_URL + "/api/v1/browser-error" + suffix, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
    }).catch(() => undefined);
  }
  window.addEventListener("error", report);
  window.addEventListener("unhandledrejection", report);
  return () => {
    window.removeEventListener("error", report);
    window.removeEventListener("unhandledrejection", report);
  };
}
