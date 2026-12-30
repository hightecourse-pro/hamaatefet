import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { REACTION_ICON_HEXES } from "./reaction-icons";

/** One week's «אִימוּגִ'י»: the symbol, the name the team gave it, a one-line explanation, a short poem, a picture and a real song (a link, a file, or both). */
export interface EmojiWeek {
  id: string;
  week_start: string;
  symbol: string;
  name: string;
  description: string;
  poem: string;
  image_path: string;
  song_title: string;
  song_url: string;
  song_path: string;
  animate: boolean;
}

/** Icon reactions on one week (the team, 22.12; four icons since 23.12): counts per slot 1–4 (index 0 unused) and the viewer's own slot. */
export interface WeekReactions {
  counts: number[];
  mine: number | null;
}
export type EmojiReactions = Record<string, WeekReactions>;
export const emptyReactions = (): WeekReactions => ({ counts: [0, 0, 0, 0, 0], mine: null });

/** The counts of the given weeks for the signed-in viewer (rpc emoji_reaction_counts: active members and the team). */
export async function listEmojiReactions(supabase: SupabaseClient<Database>, weekIds: string[]): Promise<EmojiReactions> {
  if (!weekIds.length) return {};
  try {
    const { data } = await supabase.rpc("emoji_reaction_counts", { wids: weekIds });
    const out: EmojiReactions = {};
    for (const r of data ?? []) {
      const w = (out[r.week_id] ??= emptyReactions());
      if (r.slot >= 1 && r.slot <= 4) {
        w.counts[r.slot] = Number(r.n);
        if (r.mine) w.mine = r.slot;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** The reaction icons out of «תוכן האתר» (symbol + the meaning shown on hover); an empty symbol or a hyphen drops the slot. */
export function reactionSlots(copy: Record<string, string>): { slot: number; symbol: string; label: string }[] {
  const out: { slot: number; symbol: string; label: string }[] = [];
  for (let s = 1; s <= 4; s++) {
    const symbol = (copy[`emoji.react.${s}.symbol`] ?? "").trim();
    if (!symbol || symbol === "-") continue;
    out.push({ slot: s, symbol, label: (copy[`emoji.react.${s}.label`] ?? "").trim() });
  }
  return out;
}

/** The code points of an emoji as Noto names its file: hex joined by "_", without the FE0F presentation selector. */
export function emojiHex(symbol: string): string {
  return [...symbol].map((c) => c.codePointAt(0) ?? 0).filter((cp) => cp !== 0xfe0f).map((cp) => cp.toString(16)).join("_");
}

/** The fixed picture of a reaction emoji (/public/reactions, Noto Color Emoji), or null when it must come from the device's font. */
export function reactionIconSrc(symbol: string): string | null {
  const hex = emojiHex(symbol.trim());
  return REACTION_ICON_HEXES.has(hex) ? `/reactions/${hex}.svg` : null;
}

/** Every emoji that has a fixed picture – shown to the team in ניהול › אִימוּגִ'י. */
export function reactionIconSymbols(): string[] {
  return [...REACTION_ICON_HEXES].map((h) => h.split("_").map((x) => String.fromCodePoint(parseInt(x, 16))).join(""));
}

/** The public URL of an uploaded picture (bucket "emoji" is public). */
export function emojiImageUrl(path: string): string {
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/storage/v1/object/public/emoji/${path}`;
}

/** Today's date in Israel as YYYY-MM-DD. */
export function todayIsrael(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** The published weeks up to today, newest first (this week's is the first; two in one week → the one added last). RLS hides the future ones from members anyway. */
export async function listEmojiWeeks(supabase: SupabaseClient<Database>, limit = 60): Promise<EmojiWeek[]> {
  try {
    const { data } = await supabase
      .from("emoji_weeks")
      .select("id, week_start, symbol, name, description, poem, image_path, song_title, song_url, song_path, animate")
      .eq("published", true)
      .lte("week_start", todayIsrael())
      .order("week_start", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);
    return data ?? [];
  } catch {
    return [];
  }
}
