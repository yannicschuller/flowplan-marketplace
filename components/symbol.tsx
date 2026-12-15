// One of Fluent Emoji's 3D symbols (public/3d, MIT – see
// public/3d/LICENSE-FluentEmoji.txt), as flowplan.org and the plans site use
// them: decorative, with no box around it, 256 px files.
export type SymbolName = "package" | "locked";

export function Symbol3D({ name, size = 56, className }: { name: SymbolName; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className ? `symbol ${className}` : "symbol"} src={`/3d/${name}-256.webp`} alt="" width={size} height={size} loading="lazy" decoding="async" />;
}
