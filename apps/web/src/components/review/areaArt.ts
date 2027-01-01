import { Bug, ClipboardList, Cloud, Code2, Coins, Gauge, Network, ShieldCheck, Sparkles, type LucideIcon } from "lucide-react";
import type { Area, Finding } from "@/lib/api";

/** One icon and one colour per review area, used on every report card. */
export const AREA_ICON: Record<Area, LucideIcon> = {
  requirements: ClipboardList, architecture: Network, cloud: Cloud, features: Sparkles, bugs: Bug,
  security: ShieldCheck, code_quality: Code2, performance: Gauge, cost: Coins,
};
export const AREA_TONE: Record<Area, "plum" | "teal" | "coral" | "gold" | "orange"> = {
  requirements: "gold", architecture: "teal", cloud: "teal", features: "gold", bugs: "coral",
  security: "plum", code_quality: "orange", performance: "teal", cost: "gold",
};

export const RISK_LABEL: Record<Finding["severity"], string> = {
  critical: "Critical risk", high: "High risk", medium: "Medium risk", low: "Low risk", info: "For your information",
};
export function jobLabel(effort: Finding["effort"]) {
  return effort === "S" ? "Small job" : effort === "M" ? "Medium job" : effort === "L" ? "Large job" : "Size not known";
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** "Two" for 2; digits from 11. Lower case when it is not the first word. */
export function countWord(n: number, lower = false) {
  const w = WORDS[n] ?? String(n);
  return lower ? w.toLowerCase() : w;
}
