import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { RANGES, rangeOf, sinceOf, usageStats } from "@/lib/activity";
import { civilDateLabel, timeAgo } from "@/lib/hebrew";

export const metadata = { title: "פעילות" };

/** The first day visits were counted: the day this screen went live. */
const COUNTING_SINCE = "2026-12-21";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const { range: rangeParam } = await searchParams;
  const range = rangeOf(rangeParam);
  const stats = await usageStats(sinceOf(range));
  const maxArea = Math.max(1, ...stats.areas.map((a) => a.visits));
  const tile = (label: string, value: string | number, note?: string, color = "#4A1942") => (
    <div style={{ flex: "1 1 160px", background: "#FBF1EA", borderRadius: 16, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 15, color: "#6A4558" }}>{label}</span>
      <span style={{ fontSize: 32, fontWeight: 700, color, lineHeight: 1.1 }}>{value}</span>
      {note && <span style={{ fontSize: 13, color: "#7A5566" }}>{note}</span>}
    </div>
  );

  return (
    <section style={{ background: "#FFFFFF", border: "2px solid #F0E2D8", borderRadius: 24, padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>
          <span className="grad">פעילות</span>
        </h1>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} aria-label="טווח">
          {RANGES.map((r) => {
            const on = r.key === range.key;
            return (
              <Link key={r.key} href={`/admin/activity?range=${r.key}`} aria-pressed={on} style={{ display: "inline-flex", alignItems: "center", height: 42, padding: "0 16px", borderRadius: 999, fontSize: 15, textDecoration: "none", background: on ? "#4A1942" : "#FFFFFF", color: on ? "#FFF3EA" : "#4A1942", border: on ? "2px solid #4A1942" : "2px solid #EAD3C6", fontWeight: on ? 600 : 400 }}>
                {r.label}
              </Link>
            );
          })}
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 15, color: "#6A4558", lineHeight: 1.6 }}>
        מי נכנסה, לאן ומה בשימוש – בלי הביקורים של הצוות. <b>כניסה</b> = פתיחת האתר אחרי חצי שעה לפחות של שקט; <b>ביקור</b> = פתיחת חלק באתר (ריענון של אותו חלק בתוך דקה לא נספר). הספירה התחילה ב-{civilDateLabel(COUNTING_SINCE)}.
      </p>

      <div data-testid="activity-tiles" style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {tile("משתתפות שנכנסו", stats.visitors, `מתוך ${stats.activeMembers} פעילות`)}
        {tile("כניסות", stats.entries, undefined, "#6E0F1A")}
        {tile("ביקורים", stats.visits, undefined, "#A3304A")}
        {tile("לא נכנסו בכלל", stats.absent.length, "משתתפות פעילות בלי ביקור בטווח", "#9A4318")}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ flex: "1 1 320px", background: "#FBF1EA", borderRadius: 16, padding: 16 }}>
          <strong style={{ fontSize: 17 }}>לאן נכנסו</strong>
          <table className="tbl" data-testid="activity-areas" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                <th>חלק באתר</th>
                <th>ביקורים</th>
                <th>משתתפות</th>
                <th aria-label="חלק יחסי"></th>
              </tr>
            </thead>
            <tbody>
              {stats.areas.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ color: "#6A4558" }}>
                    עדיין אין ביקורים בטווח הזה.
                  </td>
                </tr>
              )}
              {stats.areas.map((a) => (
                <tr key={a.key}>
                  <td>{a.label}</td>
                  <td>{a.visits}</td>
                  <td>{a.members}</td>
                  <td style={{ width: "30%" }}>
                    <span aria-hidden="true" style={{ display: "block", height: 10, borderRadius: 999, background: "linear-gradient(90deg, #F0A35E, #A3304A)", width: `${Math.max(4, Math.round((a.visits / maxArea) * 100))}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ flex: "1 1 280px", background: "#FBF1EA", borderRadius: 16, padding: 16 }}>
          <strong style={{ fontSize: 17 }}>מה בשימוש</strong>
          <table className="tbl" data-testid="activity-content" style={{ marginTop: 8 }}>
            <tbody>
              {stats.content.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td style={{ fontWeight: 700, color: "#4A1942" }}>{c.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ background: "#FBF1EA", borderRadius: 16, padding: 16 }}>
        <strong style={{ fontSize: 17 }}>הפעילות ביותר</strong>
        <div style={{ overflowX: "auto", marginTop: 8 }}>
          <table className="tbl" data-testid="activity-top">
            <thead>
              <tr>
                <th>שם</th>
                <th>כניסות</th>
                <th>ביקורים</th>
                <th>ימי פעילות</th>
                <th>ביקור אחרון</th>
              </tr>
            </thead>
            <tbody>
              {stats.top.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ color: "#6A4558" }}>
                    עדיין אין ביקורים בטווח הזה.
                  </td>
                </tr>
              )}
              {stats.top.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link href={`/admin/members/${m.id}`} style={{ color: "#3A1530", fontWeight: 500 }}>
                      {m.name}
                    </Link>
                  </td>
                  <td>{m.entries}</td>
                  <td>{m.visits}</td>
                  <td>{m.days}</td>
                  <td style={{ color: "#6A4558" }}>{timeAgo(m.last_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <details style={{ background: "#FBF1EA", borderRadius: 16, padding: "12px 16px" }}>
        <summary style={{ cursor: "pointer", fontSize: 17, fontWeight: 700 }}>לא נכנסו בטווח הזה ({stats.absent.length})</summary>
        {stats.absent.length === 0 ? (
          <p style={{ margin: "8px 0 0", color: "#6A4558" }}>כל המשתתפות הפעילות נכנסו. איזה יופי.</p>
        ) : (
          <p style={{ margin: "8px 0 0", fontSize: 15, color: "#5A3348", lineHeight: 1.8 }}>
            {stats.absent.map((m, i) => (
              <span key={m.id}>
                {i > 0 && " · "}
                <Link href={`/admin/members/${m.id}`} style={{ color: "#3A1530" }}>
                  {m.name}
                </Link>
              </span>
            ))}
          </p>
        )}
      </details>
    </section>
  );
}
