"use client";

import { useRef, useState } from "react";
import { emojiImageUrl, emptyReactions, reactionSlots, type EmojiReactions, type EmojiWeek, type WeekReactions } from "@/lib/emoji";
import { ReactionIcon } from "@/components/reaction-icon";
import { civilDateLabel } from "@/lib/hebrew";
import { tx, type Copy } from "@/lib/copy";
import { reactEmoji } from "@/app/(app)/forum/actions";

const ARROW = { width: 36, height: 36, borderRadius: "50%", border: "1.5px solid #EAD3C6", background: "#FFFFFF", color: "#6E0F1A", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" } as const;

/**
 * «אִימוּגִ'י» – the emoji of the week beside the forum (the owner, 16.12): the
 * symbol (animated when the team says so), the name the team gave it, a one-line
 * explanation, a short poem, a picture and a link to a real song. Arrows browse
 * the previous weeks (at the bottom of the card); it always opens on this week's. `weeks` are newest first.
 * Under the content, four icons to react with (the team, 22.12; the owner, 23.12: no caption above them,
 * and no «מתלבטת»): the meaning shows on hover only, one icon per member per week, another icon
 * replaces it, the same one again takes it back.
 */
export function EmojiPanel({ weeks, place, copy, reactions }: { weeks: EmojiWeek[]; place: "side" | "inline"; copy: Copy; reactions?: EmojiReactions }) {
  const t = (k: string, vars?: Record<string, string | number>) => tx(copy, k, vars);
  const [i, setI] = useState(0);
  const [rx, setRx] = useState<EmojiReactions>(reactions ?? {});
  const [err, setErr] = useState<string | null>(null);
  // Clicks are applied at once and sent one after the other; only the newest answer is applied.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const seq = useRef(0);
  if (!weeks.length) return null;
  const w = weeks[Math.min(i, weeks.length - 1)];
  // Newest first: "previous week" moves to a higher index, "next week" to a lower one.
  const hasPrev = i < weeks.length - 1;
  const hasNext = i > 0;
  // «מגישה: דקלה» under the column's name (the owner, 20.12); a hyphen in «תוכן האתר» hides the line.
  const credit = (copy["emoji.credit"] ?? "").trim();
  const slots = reactionSlots(copy);
  const r: WeekReactions = rx[w.id] ?? emptyReactions();

  function react(slot: number) {
    const wid = w.id;
    const cur = rx[wid] ?? emptyReactions();
    const remove = cur.mine === slot;
    const next: WeekReactions = { counts: [...cur.counts], mine: remove ? null : slot };
    if (cur.mine) next.counts[cur.mine] = Math.max(0, next.counts[cur.mine] - 1);
    if (!remove) next.counts[slot] += 1;
    setErr(null);
    setRx((m) => ({ ...m, [wid]: next }));
    const my = ++seq.current;
    queue.current = queue.current.then(async () => {
      const res = await reactEmoji(wid, remove ? 0 : slot).catch((): Awaited<ReturnType<typeof reactEmoji>> => ({ error: "" }));
      if (my !== seq.current) return;
      if (res.error !== null) {
        setRx((m) => ({ ...m, [wid]: cur }));
        setErr(res.error || null);
      } else if (res.counts) {
        setRx((m) => ({ ...m, [wid]: { counts: res.counts ?? next.counts, mine: res.mine ?? null } }));
      }
    });
  }

  return (
    <aside className={place === "side" ? "emoji-side" : "emoji-inline"} data-testid={`emoji-${place}`} aria-label={t("emoji.title")} style={{ background: "#FFFFFF", border: "2px solid #F0E2D8", borderRadius: 22, padding: "16px 16px 14px", flexDirection: "column", gap: 10, boxShadow: "6px 6px 0 #FCE3CC" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <span style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>
            <span className="grad">{t("emoji.title")}</span>
          </span>
          <span className="hand" style={{ fontSize: 15, color: "#A3304A" }}>
            {t("emoji.subtitle")}
          </span>
          {credit && credit !== "-" && (
            <span data-testid="emoji-credit" style={{ fontSize: 13, color: "#9A7F8C", marginTop: 2 }}>
              {credit}
            </span>
          )}
        </div>
      </div>
      <div key={w.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 6 }}>
        <span className={w.animate ? "emoji-anim" : undefined} aria-hidden="true" style={{ fontSize: 72, lineHeight: 1.15, display: "inline-block" }}>
          {w.symbol}
        </span>
        <span data-testid="emoji-name" style={{ fontSize: 22, fontWeight: 700, color: "#4A1942" }}>
          {w.name}
        </span>
        {w.description && (
          <span className="hand" style={{ fontSize: 18, color: "#A3304A", lineHeight: 1.4 }}>
            „{w.description}“
          </span>
        )}
        {w.poem && <p style={{ margin: "6px 0 0", fontSize: 14, lineHeight: 1.6, color: "#5A3348", whiteSpace: "pre-line" }}>{w.poem}</p>}
        {w.image_path && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={emojiImageUrl(w.image_path)} alt={w.song_title || w.name} style={{ display: "block", width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 16, border: "1.5px solid #F0E2D8", marginTop: 6 }} />
        )}
        {w.song_url ? (
          <a href={w.song_url} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 4, padding: "6px 14px", borderRadius: 999, background: "#FBEDE4", color: "#6E0F1A", fontWeight: 600, fontSize: 15, textDecoration: "none" }}>
            <span aria-hidden="true">♪</span>
            {w.song_title || t("emoji.song")}
          </a>
        ) : w.song_path && w.song_title ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 4, padding: "6px 14px", borderRadius: 999, background: "#FBEDE4", color: "#6E0F1A", fontWeight: 600, fontSize: 15 }}>
            <span aria-hidden="true">♪</span>
            {w.song_title}
          </span>
        ) : null}
        {w.song_path && (
          // The song as a file (the team, 27.12): a player in the card; nothing downloads before she presses play.
          <audio controls preload="none" src={emojiImageUrl(w.song_path)} data-testid="emoji-song" aria-label={w.song_title || t("emoji.song")} style={{ width: "100%", marginTop: 4 }} />
        )}
      </div>
      {slots.length > 0 && (
        <div data-testid="emoji-react" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, paddingTop: 6 }}>
          <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
            {slots.map((s) => {
              const n = r.counts[s.slot] ?? 0;
              const mine = r.mine === s.slot;
              return (
                <button key={s.slot} type="button" className={"emoji-react" + (mine ? " is-mine" : "")} aria-pressed={mine} aria-label={s.label} data-testid={`emoji-react-${s.slot}`} onClick={() => react(s.slot)}>
                  <ReactionIcon symbol={s.symbol} />
                  {n > 0 && <span className="emoji-react-count">{n}</span>}
                  <span className="emoji-tip" aria-hidden="true">
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>
          {err && (
            <span role="alert" style={{ fontSize: 13, color: "#9A4318" }}>
              {err}
            </span>
          )}
        </div>
      )}
      {/* The arrows live at the bottom (the owner, 20.12): previous week on the right, next on the left, the date between them. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderTop: "1px dashed #EBD4C8", paddingTop: 10 }}>
        <button type="button" onClick={() => hasPrev && setI(i + 1)} disabled={!hasPrev} aria-label={t("emoji.prev")} style={{ ...ARROW, opacity: hasPrev ? 1 : 0.35 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
        <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, fontSize: 12, color: "#9A7F8C", lineHeight: 1.3, textAlign: "center" }}>
          <span>{t("emoji.week", { תאריך: civilDateLabel(w.week_start) })}</span>
          {weeks.length > 1 && <span>{t("emoji.counter", { מספר: i + 1, סהכ: weeks.length })}</span>}
        </span>
        <button type="button" onClick={() => hasNext && setI(i - 1)} disabled={!hasNext} aria-label={t("emoji.next")} style={{ ...ARROW, opacity: hasNext ? 1 : 0.35 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
