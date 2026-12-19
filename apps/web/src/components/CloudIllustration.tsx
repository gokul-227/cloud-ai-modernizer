import type { ReactNode } from "react";

/** Original inline artwork for banners and empty states. Each scene draws its own subject. */
export type IllustrationScene = "overview" | "projects" | "workspaces" | "reviews" | "audit" | "members" | "integrations" | "keys" | "settings" | "guide" | "ai";
type Tone = "blue" | "purple" | "green" | "orange";

const palettes: Record<Tone, [string, string, string]> = {
  blue: ["#0866FF", "#8B5CF6", "#31A24C"], purple: ["#8B5CF6", "#0866FF", "#F7B928"],
  green: ["#31A24C", "#00A3A3", "#0866FF"], orange: ["#FF7A00", "#F02849", "#8B5CF6"],
};
const labels: Record<IllustrationScene, string> = {
  overview: "dashboard illustration", projects: "project portfolio illustration", workspaces: "team workspace illustration",
  reviews: "software review illustration", audit: "activity and audit illustration", members: "team members illustration",
  integrations: "connected tools illustration", keys: "access key illustration", settings: "settings illustration",
  guide: "guided setup illustration", ai: "AI provider illustration",
};

const bar = (x: number, y: number, width: number, fill = "#cbd9ea", height = 6) => <rect x={x} y={y} width={width} height={height} rx={height / 2} fill={fill} />;
const person = (x: number, y: number, fill: string, skin: string) => <g transform={`translate(${x} ${y})`}><circle r="13" fill={skin} /><path d="M-22 39c2-17 11-24 22-24s20 7 22 24z" fill={fill} /></g>;

function Scene({ scene }: { scene: IllustrationScene }) {
  switch (scene) {
    case "projects": return <>
      {[[34, 42, "#0866ff"], [94, 26, "#f7b928"], [154, 42, "#31a24c"]].map(([x, y, fill], i) => <g key={i} transform={`translate(${x} ${y})`}><path d="M0 12a8 8 0 0 1 8-8h14l7 8h19a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8z" fill={fill as string} /><rect x="6" y="24" width="44" height="42" rx="6" fill="#fff" />{bar(13, 33, 26)}{bar(13, 44, 30)}{bar(13, 55, 18, fill as string)}</g>)}
    </>;
    case "workspaces": return <>
      <path d="M120 66v22M62 100V88h116v12" fill="none" stroke="#b9c9dd" strokeWidth="4" />
      <rect x="88" y="26" width="64" height="42" rx="11" fill="#fff" />{bar(100, 38, 26, "#0866ff", 7)}{bar(100, 51, 40)}
      {[["#f7b928", 34], ["#31a24c", 92], ["#e4405f", 150]].map(([fill, x]) => <g key={fill}><rect x={x as number} y="96" width="56" height="34" rx="10" fill="#fff" /><circle cx={(x as number) + 15} cy="113" r="7" fill={fill as string} />{bar((x as number) + 27, 110, 20)}</g>)}
    </>;
    case "reviews": return <>
      <rect x="54" y="20" width="98" height="112" rx="13" fill="#fff" />{bar(68, 38, 44, "#0866ff", 8)}{bar(68, 56, 68)}{bar(68, 70, 56, "#f02849")}{bar(68, 84, 66)}{bar(68, 98, 38, "#f7b928")}{bar(68, 112, 54)}
      <circle cx="164" cy="84" r="27" fill="#eaf4ff" stroke="#ffca55" strokeWidth="7" /><path d="m183 104 18 18" stroke="#ffca55" strokeWidth="9" strokeLinecap="round" /><path d="m153 84 8 8 15-17" fill="none" stroke="#31a24c" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </>;
    case "audit": return <>
      <rect x="46" y="20" width="148" height="112" rx="13" fill="#fff" /><path d="M70 42v68" stroke="#dbe5f1" strokeWidth="4" />
      {["#0866ff", "#31a24c", "#f7b928", "#e4405f"].map((fill, i) => <g key={fill}><circle cx="70" cy={40 + i * 24} r="8" fill={fill} />{bar(88, 37 + i * 24, [74, 52, 84, 60][i])}</g>)}
    </>;
    case "members": return <>{person(72, 66, "#f7b928", "#fed7aa")}{person(168, 66, "#e4405f", "#fde68a")}<g transform="translate(120 52) scale(1.25)"><circle r="14" fill="#ffe0c2" /><path d="M-24 46c2-20 12-28 24-28s22 8 24 28z" fill="#fff" /></g><circle cx="196" cy="40" r="14" fill="#31a24c" /><path d="M196 33v14m-7-7h14" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>;
    case "integrations": return <>
      <path d="M66 42l42 26M174 42l-42 26M66 112l42-28M174 112l-42-28" stroke="#b9c9dd" strokeWidth="5" strokeDasharray="7 6" />
      {[[48, 34, "#31a24c"], [192, 34, "#f7b928"], [48, 118, "#e4405f"], [192, 118, "#8b5cf6"]].map(([x, y, fill], i) => <g key={i}><rect x={(x as number) - 20} y={(y as number) - 18} width="40" height="36" rx="11" fill="#fff" /><circle cx={x as number} cy={y as number} r="9" fill={fill as string} /></g>)}
      <circle cx="120" cy="76" r="27" fill="#fff" /><path d="M112 64v9m16-9v9m-20 0h24v5a12 12 0 0 1-24 0zm12 17v8" fill="none" stroke="#0866ff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </>;
    case "keys": return <>
      <circle cx="86" cy="76" r="30" fill="none" stroke="#ffca55" strokeWidth="15" /><path d="M116 76h84m-18 0v21m-24-21v15" stroke="#ffca55" strokeWidth="14" strokeLinecap="round" /><circle cx="184" cy="36" r="15" fill="#31a24c" /><path d="m177 36 5 5 9-10" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </>;
    case "settings": return <>
      <rect x="44" y="24" width="152" height="104" rx="14" fill="#fff" />{[["#0866ff", 112], ["#31a24c", 78], ["#f7b928", 148]].map(([fill, x], i) => <g key={fill}>{bar(62, 45 + i * 28, 116)}{bar(62, 45 + i * 28, (x as number) - 62, fill as string)}<circle cx={x as number} cy={48 + i * 28} r="9" fill={fill as string} stroke="#fff" strokeWidth="3" /></g>)}
    </>;
    case "guide": return <>
      <path d="M52 112c22 0 16-40 42-40s18 28 44 28 20-52 46-52" fill="none" stroke="#fff" strokeWidth="6" strokeDasharray="10 8" strokeLinecap="round" opacity=".85" />
      {[[52, 112, "#f7b928", "1"], [116, 88, "#e4405f", "2"], [184, 48, "#31a24c", "3"]].map(([x, y, fill, n]) => <g key={n}><circle cx={x as number} cy={y as number} r="20" fill="#fff" /><circle cx={x as number} cy={y as number} r="15" fill={fill as string} /><text x={x as number} y={(y as number) + 6} textAnchor="middle" fill="#fff" fontSize="16" fontWeight="800">{n}</text></g>)}
    </>;
    case "ai": return <>
      <path d="M76 52H46m30 24H40m36 24H46m118-48h30m-30 24h36m-36 24h30" stroke="#b9c9dd" strokeWidth="5" strokeLinecap="round" />
      <rect x="76" y="32" width="88" height="88" rx="18" fill="#fff" /><path d="M120 48c3 18 9 24 27 28-18 4-24 10-27 28-3-18-9-24-27-28 18-4 24-10 27-28z" fill="#8b5cf6" /><circle cx="146" cy="50" r="5" fill="#f7b928" />
    </>;
    default: return <>
      <rect x="36" y="22" width="168" height="108" rx="14" fill="#fff" />{bar(52, 38, 50, "#0866ff", 8)}
      {[[52, 30, "#0866ff"], [72, 46, "#8b5cf6"], [92, 22, "#31a24c"], [112, 54, "#f7b928"]].map(([x, h, fill]) => <rect key={x} x={x as number} y={116 - (h as number)} width="13" height={h as number} rx="4" fill={fill as string} />)}
      <circle cx="166" cy="84" r="23" fill="none" stroke="#e2e8f0" strokeWidth="11" /><path d="M166 61a23 23 0 0 1 20 34" fill="none" stroke="#e4405f" strokeWidth="11" strokeLinecap="round" />
    </>;
  }
}

/** `scene` picks the drawing. A soft tinted cloud behind it keeps white cards visible on white and on gradients. */
export function CloudIllustration({ tone = "blue", scene = "overview" }: { tone?: Tone; scene?: IllustrationScene }) {
  const [a, b, c] = palettes[tone];
  return <svg viewBox="0 0 240 152" role="img" aria-label={labels[scene]} className="mx-auto h-32 w-full max-w-56 drop-shadow-sm" xmlns="http://www.w3.org/2000/svg">
    <path d="M40 136c-20 0-34-14-34-32 0-17 13-30 30-32C42 38 70 14 104 14c28 0 50 14 62 36 6-4 14-6 22-6 25 0 45 19 46 43 4 5 6 11 6 18 0 18-14 31-33 31z" fill={a} opacity=".2" />
    <circle cx="22" cy="46" r="7" fill={b} /><circle cx="222" cy="34" r="6" fill={c} /><circle cx="214" cy="142" r="4" fill={b} />
    <Scene scene={scene} />
  </svg>;
}

export function IllustratedEmpty({ title, children, tone = "blue", scene }: { title: string; children: ReactNode; tone?: Tone; scene?: IllustrationScene }) {
  return <div className="rounded-xl bg-gradient-to-br from-blue-100 via-blue-50 to-purple-100 px-4 py-5 text-center dark:from-slate-800 dark:via-slate-800 dark:to-slate-900">
    <CloudIllustration tone={tone} scene={scene}/><h3 className="mt-2 text-base font-semibold">{title}</h3><div className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-300">{children}</div>
  </div>;
}
