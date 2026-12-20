import type { ReactNode } from "react";

const palettes = [
  ["#0866ff", "#12b5cb"], ["#7c3aed", "#ec4899"], ["#2563eb", "#f7b928"], ["#ea580c", "#f59e0b"],
  ["#6d28d9", "#3b82f6"], ["#0891b2", "#22c55e"], ["#e11d48", "#fb923c"], ["#059669", "#14b8a6"],
];

const lines = (x: number, y: number, widths: number[], fill = "#cbd9ea") =>
  widths.map((width, i) => <rect key={i} x={x} y={y + i * 13} width={width} height="6" rx="3" fill={fill} />);

/** An old runtime version handing over to a new one. */
function Upgrade({ from, to, color }: { from: string; to: string; color: string }) {
  return <>
    <rect x="62" y="38" width="82" height="74" rx="14" fill="#fff" opacity=".72" />
    <text x="103" y="84" textAnchor="middle" fontSize="27" fontWeight="800" fill="#64748b">{from}</text>
    <path d="M156 75h40m-13-13 13 13-13 13" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="208" y="28" width="98" height="94" rx="17" fill="#fff" />
    <text x="257" y="84" textAnchor="middle" fontSize="33" fontWeight="800" fill={color}>{to}</text>
    <circle cx="302" cy="32" r="13" fill="#31a24c" /><path d="m296 32 4 4 8-8" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}

function motif(index: number, a: string, b: string): ReactNode {
  switch (index) {
    case 0: return <>
      <rect x="86" y="22" width="150" height="106" rx="13" fill="#fff" />
      {lines(102, 40, [70, 108, 52, 94, 78, 40])}
      <rect x="102" y="66" width="52" height="6" rx="3" fill="#f02849" />
      <circle cx="232" cy="84" r="31" fill="#eaf4ff" stroke="#ffca55" strokeWidth="8" /><path d="m254 107 24 23" stroke="#ffca55" strokeWidth="11" strokeLinecap="round" />
      <path d="m219 84 9 9 17-19" fill="none" stroke={a} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </>;
    case 1: return <>
      <path d="M116 75h52m24 0 50-35m-50 35h50m-50 0 50 35" fill="none" stroke="#fff" strokeWidth="5" strokeDasharray="7 6" />
      <rect x="58" y="43" width="62" height="64" rx="13" fill="#fff" opacity=".75" />{lines(70, 58, [38, 26, 34], "#94a3b8")}
      <circle cx="180" cy="75" r="21" fill="#fff" /><path d="M171 75h18m-7-7 7 7-7 7" fill="none" stroke={a} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {["#31a24c", b, "#f7b928"].map((fill, i) => <g key={fill}><rect x="240" y={22 + i * 37} width="64" height="31" rx="9" fill="#fff" /><circle cx="256" cy={37.5 + i * 37} r="7" fill={fill} /><rect x="269" y={34.5 + i * 37} width="25" height="6" rx="3" fill="#cbd9ea" /></g>)}
    </>;
    case 2: return <Upgrade from="2" to="3" color={a} />;
    case 3: return <Upgrade from="8" to="17" color={a} />;
    case 4: return <Upgrade from="4.8" to=".NET" color={a} />;
    case 5: return <>
      <path d="M112 75h36m64 0h36" stroke="#fff" strokeWidth="6" strokeDasharray="7 7" />
      <path d="M60 46v58c0 8 12 13 27 13s27-5 27-13V46" fill="#fff" /><ellipse cx="87" cy="46" rx="27" ry="12" fill="#ffca55" /><path d="M60 75c0 8 12 13 27 13s27-5 27-13" fill="none" stroke="#cbd9ea" strokeWidth="4" />
      <rect x="148" y="43" width="64" height="64" rx="15" fill="#fff" /><path d="M162 60h36l-13 17v15l-10-6v-9z" fill={a} />
      <rect x="248" y="35" width="62" height="80" rx="13" fill="#fff" />{[22, 38, 52].map((h, i) => <rect key={h} x={260 + i * 14} y={105 - h} width="9" height={h} rx="3" fill={[b, "#8b5cf6", "#f02849"][i]} />)}
    </>;
    case 6: return <>
      {[[62, 30], [62, 80], [262, 30], [262, 80]].map(([x, y], i) => <g key={i}><rect x={x} y={y} width="42" height="40" rx="9" fill="#fff" opacity=".86" /><path d={`M${x} ${y + 14}h42M${x + 21} ${y}v14`} stroke={["#f02849", "#31a24c", "#31a24c", "#f7b928"][i]} strokeWidth="5" /></g>)}
      <path d="M183 18c17 12 32 15 45 16 0 47-13 77-45 96-32-19-45-49-45-96 13-1 28-4 45-16z" fill="#fff" /><path d="m163 74 14 15 27-31" fill="none" stroke={a} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
    </>;
    default: return <>
      <rect x="72" y="22" width="224" height="106" rx="14" fill="#fff" />
      {[[88, 74, "#0866ff"], [132, 82, "#8b5cf6"], [172, 66, "#f7b928"], [220, 60, "#31a24c"]].map(([x, width, fill], i) => <g key={i}><path d={`M88 ${48 + i * 21}h192`} stroke="#e2e8f0" strokeWidth="2" /><rect x={x} y={34 + i * 21} width={width} height="11" rx="5.5" fill={fill as string} /></g>)}
    </>;
  }
}

/** Decorative cover for one guide; `variant` is the guide's position in GUIDES. */
export function GuideCover({ variant = 0 }: { variant?: number }) {
  const index = Math.abs(variant) % palettes.length;
  const [a, b] = palettes[index];
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl" style={{ background: `linear-gradient(125deg,${a},${b})` }}>
      <svg viewBox="0 0 366 150" className="block h-36 w-full">
        <circle cx="338" cy="12" r="58" fill="#fff" opacity=".13" /><circle cx="22" cy="142" r="50" fill="#fff" opacity=".12" />
        {variant === 9 ? <Upgrade from="8" to="21" color={a} /> : motif(variant >= 8 ? [0, 1, 0, 5, 7][variant - 8] ?? 0 : index, a, b)}
      </svg>
    </div>
  );
}
