"use client";

import { useActionState, useRef } from "react";
import { saveEmojiWeek, type AdminState } from "../actions";
import { emojiImageUrl } from "@/lib/emoji";

const LABEL = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, fontWeight: 600 } as const;

export interface EmojiRow {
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
  published: boolean;
}

/** New week (no `week`) or editing one: the symbol, its name, the one-line explanation, the poem, a picture, the song, animation, the week, shown/hidden. */
export function EmojiForm({ week, defaultWeekStart, onDone }: { week?: EmojiRow; defaultWeekStart: string; onDone?: () => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<AdminState, FormData>(
    async (prev, fd) => {
      const r = await saveEmojiWeek(week?.id ?? null, prev, fd);
      if (!r.error && !week) formRef.current?.reset();
      if (!r.error && week) onDone?.();
      return r;
    },
    { error: null }
  );
  return (
    <form ref={formRef} action={action} data-testid={week ? "emoji-edit-form" : "emoji-new-form"} style={{ display: "flex", flexDirection: "column", gap: 10, background: week ? "#FFFFFF" : "#FBF1EA", borderRadius: 16, padding: 14, border: week ? "1.5px solid #F0E2D8" : "none" }}>
      {!week && <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>אימוג׳י חדש</h2>}
      {state.error && (
        <p role="alert" className="flash flash-err" style={{ margin: 0 }}>
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="flash flash-ok" style={{ margin: 0 }}>
          {state.ok}
        </p>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <label style={{ ...LABEL, flex: "0 1 120px" }}>
          הסמל (האימוג׳י)
          <input className="fld fld-sm" name="symbol" defaultValue={week?.symbol ?? ""} required maxLength={16} placeholder="😊" style={{ fontSize: 28, textAlign: "center", height: 54 }} />
        </label>
        <label style={{ ...LABEL, flex: "1 1 200px" }}>
          השם שאנחנו נותנות לו
          <input className="fld fld-sm" name="name" defaultValue={week?.name ?? ""} required maxLength={60} placeholder="למשל: חיוך של בוקר" />
        </label>
        <label style={{ ...LABEL, flex: "0 1 170px" }}>
          השבוע מתחיל ב-
          <input className="fld fld-sm" name="week_start" type="date" defaultValue={week?.week_start ?? defaultWeekStart} required />
        </label>
      </div>
      <label style={LABEL}>
        תיאור הסמל (משפט ציטוט קצר – מוצג בלי תווית)
        <input className="fld fld-sm" name="description" defaultValue={week?.description ?? ""} maxLength={300} placeholder="למשל: החיוך שמתחיל יום" />
      </label>
      <label style={LABEL}>
        השיר (טקסט קצר שמסביר את הסמל; שורה לכל שורה)
        <textarea className="fld fld-sm" name="poem" defaultValue={week?.poem ?? ""} rows={4} maxLength={2000} style={{ minHeight: 96, lineHeight: 1.5 }} />
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <label style={{ ...LABEL, flex: "1 1 200px" }}>
          שם השיר האמיתי (מוצג על הקישור)
          <input className="fld fld-sm" name="song_title" defaultValue={week?.song_title ?? ""} maxLength={120} placeholder="למשל: שיר של יום חולין" />
        </label>
        <label style={{ ...LABEL, flex: "2 1 260px" }}>
          קישור לשיר (YouTube / Spotify…)
          <input className="fld fld-sm" name="song_url" type="url" dir="ltr" defaultValue={week?.song_url ?? ""} placeholder="https://" maxLength={500} />
        </label>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
        <label style={{ ...LABEL, flex: "1 1 240px" }}>
          תמונה או GIF מונפש (לא חובה; עד 5MB)
          <input className="fld fld-sm" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ padding: 8 }} />
        </label>
        {week?.image_path && (
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={emojiImageUrl(week.image_path)} alt="" style={{ width: 72, height: 54, objectFit: "cover", borderRadius: 10, border: "1.5px solid #F0E2D8" }} />
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, cursor: "pointer" }}>
              <input type="checkbox" name="remove_image" style={{ width: 16, height: 16, accentColor: "#6E0F1A" }} />
              להסיר את התמונה
            </label>
          </span>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, cursor: "pointer" }}>
          <input type="checkbox" name="animate" defaultChecked={week?.animate ?? true} style={{ width: 18, height: 18, accentColor: "#6E0F1A" }} />
          להנפיש את הסמל
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, cursor: "pointer" }}>
          <input type="checkbox" name="published" defaultChecked={week?.published ?? true} style={{ width: 18, height: 18, accentColor: "#6E0F1A" }} />
          מוצג לחברות (מתאריך תחילת השבוע)
        </label>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" className="btn-sm-green" disabled={pending}>
          {pending ? "…" : week ? "שמירה" : "הוספה"}
        </button>
        {week && onDone && (
          <button type="button" className="btn-sm" onClick={onDone}>
            סגירה
          </button>
        )}
      </div>
    </form>
  );
}
