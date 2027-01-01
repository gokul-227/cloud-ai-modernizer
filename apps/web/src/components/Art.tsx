import {
  Activity, BookOpen, Building2, Cloud, Code2, CreditCard, FileSearch, Folder, HelpCircle, KeyRound, LayoutDashboard, ListChecks,
  LogIn, Map, Plug, ScanSearch, Settings, ShieldCheck, Sparkles, Ticket, Users, Workflow, Mail, Compass, type LucideIcon,
} from "lucide-react";
import { TONE_STOPS, type Tone } from "@/lib/palette";

// Original illustrations for this product, all in one style: a soft gradient backdrop, a paper window with a motif
// drawn from simple shapes, and a floating gradient badge carrying the subject's icon. Decorative only.
export type ArtScene =
  | "overview" | "projects" | "workspaces" | "reviews" | "audit" | "members" | "integrations" | "keys" | "settings"
  | "guide" | "ai" | "cloud" | "code" | "plan" | "security" | "data" | "pricing" | "login" | "error" | "scan"
  | "faq" | "contact" | "tickets" | "explore" | "usage";

type Motif = "bars" | "graph" | "list" | "code" | "cloud" | "shield" | "people" | "flow";

const SCENES: Record<ArtScene, [LucideIcon, Tone, Motif]> = {
  overview: [LayoutDashboard, "orange", "bars"], projects: [Folder, "orange", "list"], workspaces: [Building2, "teal", "list"],
  reviews: [FileSearch, "coral", "code"], audit: [Activity, "ink", "list"], members: [Users, "plum", "people"],
  integrations: [Plug, "teal", "flow"], keys: [KeyRound, "gold", "shield"], settings: [Settings, "ink", "list"],
  guide: [BookOpen, "plum", "list"], ai: [Sparkles, "plum", "flow"], cloud: [Cloud, "teal", "cloud"], code: [Code2, "coral", "code"],
  plan: [Map, "gold", "bars"], security: [ShieldCheck, "teal", "shield"], data: [Workflow, "teal", "graph"], pricing: [CreditCard, "gold", "bars"],
  login: [LogIn, "orange", "shield"], error: [Compass, "coral", "flow"], scan: [ScanSearch, "orange", "code"], faq: [HelpCircle, "plum", "list"],
  contact: [Mail, "teal", "list"], tickets: [Ticket, "gold", "list"], explore: [Compass, "orange", "graph"], usage: [ListChecks, "gold", "bars"],
};

export function sceneTone(scene: ArtScene): Tone { return SCENES[scene][1]; }

function MotifShapes({ motif, a, b, id }: { motif: Motif; a: string; b: string; id: string }) {
  const line = "var(--art-line)";
  switch (motif) {
    case "bars":
      return <g>{[38, 62, 48, 80, 66].map((h, i) => <rect key={i} x={112 + i * 24} y={150 - h} width="14" height={h} rx="4" fill={i === 3 ? `url(#${id}g)` : line} />)}
        <path d="M112 100 C 140 80, 160 96, 190 70 S 222 58, 232 48" fill="none" stroke={a} strokeWidth="3" strokeLinecap="round" /></g>;
    case "graph":
      return <g stroke={line} strokeWidth="3"><path d="M126 80 L176 64 M176 64 L220 96 M126 80 L150 130 M150 130 L220 96 M176 64 L184 130" />
        {[[126, 80], [176, 64], [220, 96], [150, 130], [184, 130]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 1 ? 11 : 8} fill={i === 1 ? `url(#${id}g)` : "var(--art-paper)"} stroke={i === 1 ? "none" : b} />)}</g>;
    case "code":
      return <g>{[[120, 66, 70], [132, 82, 84], [132, 98, 52], [120, 114, 96], [132, 130, 60]].map(([x, y, w], i) =>
        <rect key={i} x={x} y={y} width={w} height="7" rx="3.5" fill={i === 2 ? a : line} />)}
        <rect x="186" y="94" width="42" height="11" rx="5.5" fill={`url(#${id}g)`} opacity=".9" /></g>;
    case "cloud":
      return <g><path d="M134 124 a22 22 0 0 1 4-43 a30 30 0 0 1 56-6 a22 22 0 0 1 20 49 z" fill={`url(#${id}g)`} opacity=".85" />
        <rect x="148" y="132" width="60" height="7" rx="3.5" fill={line} /></g>;
    case "shield":
      return <g><path d="M174 58 l34 12 v24 c0 22-15 36-34 44 c-19-8-34-22-34-44 v-24 z" fill={`url(#${id}g)`} />
        <path d="M160 96 l10 10 l20 -22" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g>;
    case "people":
      return <g>{[[138, a], [174, b], [210, line]].map(([x, fill], i) => <g key={i}><circle cx={x as number} cy="82" r="14" fill={fill as string} opacity={i === 2 ? 1 : .9} />
        <rect x={(x as number) - 20} y="102" width="40" height="30" rx="15" fill={fill as string} opacity={i === 2 ? 1 : .55} /></g>)}</g>;
    case "flow":
      return <g><rect x="116" y="70" width="38" height="28" rx="8" fill={line} /><rect x="196" y="70" width="38" height="28" rx="8" fill={`url(#${id}g)`} />
        <rect x="156" y="116" width="38" height="28" rx="8" fill={line} />
        <path d="M154 84 H196 M175 98 V116" stroke={a} strokeWidth="3" strokeLinecap="round" strokeDasharray="2 7" /></g>;
    default:
      return <g>{[66, 88, 110, 132].map((y, i) => <g key={y}><circle cx="126" cy={y + 3} r="6" fill={i === 0 ? `url(#${id}g)` : line} />
        <rect x="140" y={y} width={i === 0 ? 86 : 70 - i * 6} height="7" rx="3.5" fill={line} /></g>)}</g>;
  }
}

/** Decorative illustration. `size` is the rendered width; height follows the 8:5 frame. */
export function Art({ scene, size = 240, className }: { scene: ArtScene; size?: number; className?: string }) {
  const [Icon, tone, motif] = SCENES[scene];
  const [a, b] = TONE_STOPS[tone];
  const id = `art-${scene}`;
  return (
    <svg viewBox="0 0 320 200" width={size} height={Math.round(size * 0.625)} aria-hidden focusable="false" className={className} data-art={scene}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d97757" /><stop offset=".52" stopColor="#b5512f" /><stop offset="1" stopColor="#e9a23b" /></linearGradient>
      </defs>
      <ellipse cx="190" cy="104" rx="128" ry="90" fill={`url(#${id}g)`} opacity=".16" />
      <circle cx="268" cy="40" r="26" fill={`url(#${id}h)`} opacity=".22" />
      <circle cx="58" cy="160" r="14" fill={`url(#${id}g)`} opacity=".3" />
      <g>
        <rect x="96" y="30" width="154" height="136" rx="14" fill="var(--art-paper)" stroke="var(--art-line)" strokeWidth="2" />
        <rect x="96" y="30" width="154" height="22" rx="11" fill={`url(#${id}g)`} opacity=".22" />
        {[110, 122, 134].map((x) => <circle key={x} cx={x} cy="41" r="3.5" fill="var(--art-line)" />)}
        <MotifShapes motif={motif} a={a} b={b} id={id} />
      </g>
      <g>
        <circle cx="78" cy="78" r="34" fill={`url(#${id}h)`} />
        <circle cx="78" cy="78" r="34" fill="none" stroke="var(--art-paper)" strokeWidth="4" />
        <Icon x={60} y={60} width={36} height={36} color="#fff" strokeWidth={2} />
      </g>
      <path d="M282 128 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4 l9 -4 z" fill={b} opacity=".8" />
      <circle cx="40" cy="48" r="4" fill={a} opacity=".6" />
    </svg>
  );
}

const NODE_ICONS: LucideIcon[] = [Code2, ShieldCheck, Cloud];
// Three layouts of the same code map, so neighbouring pages do not show the identical drawing.
const MAPS: [number, number][][] = [
  [[20, 74], [132, 12], [132, 128], [256, 70]], [[20, 20], [140, 74], [20, 132], [256, 74]], [[20, 74], [140, 74], [256, 16], [256, 130]],
];
const LINKS: [number, number][][] = [[[0, 1], [0, 2], [1, 3], [2, 3]], [[0, 1], [2, 1], [1, 3]], [[0, 1], [1, 2], [1, 3]]];

/** A small code map on a coloured page head: the page's own icon in the large node, the lines draw themselves once. */
export function HeadScene({ scene, size = 300, className }: { scene: ArtScene; size?: number; className?: string }) {
  const [Icon, tone, motif] = SCENES[scene];
  const layout = ["bars", "flow", "shield"].includes(motif) ? 0 : ["graph", "cloud", "people"].includes(motif) ? 2 : 1;
  const nodes = MAPS[layout];
  const main = layout === 0 ? 3 : 1;
  const fills = ["#ffb38e", "#ffc46b", "#ff7a66", "#8fe3d2"];
  let small = 0;
  return (
    <svg viewBox="0 0 340 204" width={size} height={Math.round(size * .6)} aria-hidden focusable="false" className={className} data-art={scene} data-scene-tone={tone}>
      {LINKS[layout].map(([a, b]) => {
        const [x1, y1] = [nodes[a][0] + 64, nodes[a][1] + 28], [x2, y2] = [nodes[b][0], nodes[b][1] + 28];
        return <path key={`${a}${b}`} className="draw" d={`M${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`} fill="none" stroke="#ffe3d3" strokeOpacity=".85" strokeWidth="3" />;
      })}
      {nodes.map(([x, y], i) => {
        const big = i === main;
        const Node = big ? Icon : NODE_ICONS[small++];
        const [w, h] = big ? [80, 72] : [64, 56];
        return <g key={i} transform={`translate(${x} ${big ? y - 8 : y})`}>
          <rect width={w} height={h} rx="18" fill={fills[i]} />
          <Node x={w / 2 - (big ? 18 : 13)} y={h / 2 - (big ? 18 : 13)} width={big ? 36 : 26} height={big ? 36 : 26} color="#240d05" strokeWidth={2} />
        </g>;
      })}
    </svg>
  );
}
