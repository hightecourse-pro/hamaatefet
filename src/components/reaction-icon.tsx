import { reactionIconSrc } from "@/lib/emoji";

/**
 * A reaction emoji drawn the same on every device (the owner, 30.12): the Noto picture out of
 * /public/reactions when the emoji is in the list, the device's own font otherwise. Windows 10
 * shows the newer emoji (🫠 «נמסתי» among them) as an empty box in its font – the picture does not.
 */
export function ReactionIcon({ symbol, size = 26 }: { symbol: string; size?: number }) {
  const src = reactionIconSrc(symbol);
  if (!src) return <span aria-hidden="true">{symbol}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" aria-hidden="true" width={size} height={size} draggable={false} style={{ display: "block", width: size, height: size }} />;
}
