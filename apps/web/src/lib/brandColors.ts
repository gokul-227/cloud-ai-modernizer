// Non-CSS surfaces mirror the brand palette in globals.css.
export const brandColors = { primary: "#B5512F", deep: "#983E20", tint: "#FFF1EA", gold: "#8A5A00", glow: "#E9A23B" } as const;
/** Text-bearing brand gradient: white text reaches 4.5:1 at every stop. */
export const brandGradient = `linear-gradient(135deg, ${brandColors.primary} 0%, ${brandColors.deep} 55%, ${brandColors.gold} 100%)`;
