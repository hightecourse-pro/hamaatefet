import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIsrael } from "@/lib/emoji";
import { getContent } from "@/lib/content";
import { EmojiForm } from "./emoji-form";
import { EmojiWeekRow } from "./emoji-row";

export const metadata = { title: "אִימוּגִ'י" };

/**
 * «אִימוּגִ'י» (the owner, 16.12): every week a symbol with a name the team gives
 * it, a one-line explanation, a short poem, a picture and a link to a real song.
 * Shown beside the forum from its week's start; the members browse the previous
 * weeks with arrows.
 */
export default async function AdminEmojiPage() {
  await requireAdmin();
  const admin = createAdminClient();
  const [{ data: weeks }, { data: rx }, c] = await Promise.all([
    admin.from("emoji_weeks").select("*").order("week_start", { ascending: false }).order("created_at", { ascending: false }),
    admin.from("emoji_reactions").select("week_id, slot"),
    getContent(),
  ]);
  const rows = weeks ?? [];
  // Icon reactions per week (the team, 22.12): «N הגיבו · 🙂 2 · 😉 1», the symbols as «תוכן האתר» has them.
  const perWeek = new Map<string, number[]>();
  for (const r of rx ?? []) {
    const a = perWeek.get(r.week_id) ?? [0, 0, 0, 0, 0];
    if (r.slot >= 1 && r.slot <= 4) a[r.slot] += 1;
    perWeek.set(r.week_id, a);
  }
  const reactionLine = (id: string): string => {
    const a = perWeek.get(id);
    if (!a) return "";
    const total = a.reduce((x, y) => x + y, 0);
    const parts: string[] = [];
    for (let s = 1; s <= 4; s++) if (a[s]) parts.push(`${c.get(`emoji.react.${s}.symbol`)} ${a[s]}`);
    return `${total === 1 ? "1 הגיבה" : `${total} הגיבו`} · ${parts.join(" · ")}`;
  };
  const today = todayIsrael();
  const currentId = rows.find((w) => w.published && w.week_start <= today)?.id ?? null;

  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 360px", background: "#FFFFFF", border: "2px solid #F0E2D8", borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>
          <span className="grad">{"אִימוּגִ'י"}</span>
        </h1>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "#5A3348" }}>
          הפינה בצד ימין של הפורום (ובטלפון – מתחת לכפתורים): כל שבוע סמל אחד עם השם שנתנו לו, משפט הסבר (מוצג כציטוט, בלי תווית), שיר קצר, תמונה וקישור לשיר אמיתי. החברות רואות את האימוג׳י של השבוע הנוכחי ומדפדפות בחיצים לשבועות הקודמים. אימוג׳י עם תאריך עתידי מחכה עד שהשבוע שלו מתחיל.
        </p>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "#3A1530", background: "#FFF4E8", border: "2px solid #F5D7BD", borderRadius: 14, padding: "10px 14px" }}>
          <b>הסמל:</b> מדביקים אימוג׳י בשדה (במחשב: מקש Windows + נקודה פותח את לוח האימוג׳ים). «להנפיש» = הסמל מתנדנד בעדינות; אפשר לכבות לכל סמל בנפרד. <b>קבצים:</b> תמונה או GIF עד 12MB; את השיר אפשר לצרף כקישור, כקובץ (MP3 / M4A, עד 25MB – מתנגן בכרטיס) או שניהם.
        </p>
        <EmojiForm defaultWeekStart={today} />
      </div>

      <div style={{ flex: "999 1 420px", minWidth: 0, background: "#FFFFFF", border: "2px solid #F0E2D8", borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>
            <span className="grad">האימוג׳ים לפי שבועות</span>
          </h2>
          <span style={{ fontSize: 15, color: "#6A4558" }}>{rows.length} בסך הכול</span>
        </div>
        {rows.length === 0 && <span style={{ fontSize: 15, color: "#6A4558" }}>עוד אין אימוג׳י. הראשון מחכה בטופס.</span>}
        {rows.map((w) => (
          <EmojiWeekRow key={w.id} w={w} current={w.id === currentId} defaultWeekStart={today} reactions={reactionLine(w.id)} />
        ))}
      </div>
    </section>
  );
}
