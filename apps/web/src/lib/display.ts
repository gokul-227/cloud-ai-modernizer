type Display = "light" | "dark" | "auto";

export function setDisplay(mode: Display) {
  const dark = mode === "dark" || (mode === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  try { localStorage.setItem("acf.theme", mode); } catch { /* Tab-only setting. */ }
}

export function followDisplay() {
  if (!window.matchMedia) return;
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const update = () => {
    try {
      const mode = localStorage.getItem("acf.theme");
      if (mode === "auto" || (!mode && /^\/(app|staff)\//.test(location.pathname))) {
        document.documentElement.classList.toggle("dark", query.matches);
      }
    } catch { /* Keep the tab's current selection. */ }
  };
  query.addEventListener?.("change", update);
  return () => query.removeEventListener?.("change", update);
}
