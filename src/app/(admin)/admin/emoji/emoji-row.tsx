"use client";

import { useState, type ReactNode } from "react";
import { EmojiForm, type EmojiRow } from "./emoji-form";
import { setEmojiPublished, deleteEmojiWeek } from "../actions";
import { ActionButton, Toggle } from "../ui";
import { civilDateLabel } from "@/lib/hebrew";

/** One week in the list: a summary line with the switches (and the members' icon reactions), and «עריכה» opening the full form. */
export function EmojiWeekRow({ w, current, defaultWeekStart, reactions = null }: { w: EmojiRow; current: boolean; defaultWeekStart: string; reactions?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="emoji-row" style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 14px", borderRadius: 16, background: w.published ? "#FBF1EA" : "#F6F0EC", border: current ? "2px solid #F0A35E" : "2px solid transparent", opacity: w.published ? 1 : 0.85 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <span aria-hidden="true" style={{ fontSize: 34, lineHeight: 1 }}>
            {w.symbol}
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 17, fontWeight: 600 }}>{w.name}</span>
              {current && <span style={{ fontSize: 12, padding: "1px 8px", borderRadius: 999, background: "#FCE3CC", color: "#9A4318", fontWeight: 700 }}>השבוע</span>}
              {!w.published && <span className="pill pill-hidden">מוסתר</span>}
            </span>
            <span style={{ fontSize: 13, color: "#6A4558" }}>
              מ-{civilDateLabel(w.week_start)}
              {w.description ? ` · „${w.description}“` : ""}
              {w.song_title ? ` · ♪ ${w.song_title}` : ""}
              {w.song_path ? " · קובץ שיר" : ""}
              {w.animate ? " · מונפש" : ""}
            </span>
            {reactions && (
              <span data-testid="emoji-reactions" style={{ fontSize: 13, color: "#9A4318", fontWeight: 600 }}>
                {reactions}
              </span>
            )}
          </span>
        </span>
        <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Toggle checked={w.published} label="מוצג" action={setEmojiPublished.bind(null, w.id)} />
          <button type="button" className="btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? "סגירה" : "עריכה"}
          </button>
          <ActionButton className="btn-sm-rust" confirm={`למחוק את «${w.name}»?`} action={deleteEmojiWeek.bind(null, w.id)}>
            מחיקה
          </ActionButton>
        </span>
      </div>
      {open && <EmojiForm week={w} defaultWeekStart={defaultWeekStart} onDone={() => setOpen(false)} />}
    </div>
  );
}
