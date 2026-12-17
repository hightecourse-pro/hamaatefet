import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/** One week's «אִימוּגִ'י»: the symbol, the name the team gave it, a one-line explanation, a short poem, a picture and a real song. */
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
  animate: boolean;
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
      .select("id, week_start, symbol, name, description, poem, image_path, song_title, song_url, animate")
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
