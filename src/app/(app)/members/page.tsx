import Link from "next/link";
import { requireActive } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MemberFrame } from "@/components/member-frame";
import { getContent } from "@/lib/content";
import { HEBREW_MONTHS, monthName } from "@/lib/hebrew";

export const metadata = { title: "המשתתפות" };

interface Cheque {
  title: string;
  kind: string;
  status: string;
}

/**
 * The members' list (the owner, 16.12): every active member – name and Hebrew
 * birth month only, never mail or phone. «המיליונים שלה» = the cheques she
 * signed in המיליונרית: her own always; everyone's when the team opened it in
 * ניהול › משתתפות (settings.members_cheques), and always for the team.
 */
export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; month?: string }> }) {
  const { userId, profile } = await requireActive();
  const isAdmin = profile.role === "admin";
  const { q, month } = await searchParams;
  const supabase = await createClient();
  const c = await getContent();
  const monthNum = Number(month) >= 1 && Number(month) <= 12 ? Number(month) : 0;

  const [{ data: rows }, { data: setting }] = await Promise.all([
    supabase.from("member_directory").select("id, first_name, last_name, birth_month").eq("status", "active").order("first_name").order("last_name").limit(1000),
    supabase.from("settings").select("value").eq("key", "members_cheques").maybeSingle(),
  ]);
  const chequesForAll = (setting?.value as { visibility?: string } | null)?.visibility === "all";
  const showCheques = isAdmin || chequesForAll;
  let members = rows ?? [];
  if (monthNum) members = members.filter((m) => m.birth_month === monthNum);
  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    members = members.filter((m) => `${m.first_name ?? ""} ${m.last_name ?? ""}`.toLowerCase().includes(term));
  }

  // The cheques: hers through her own access; everyone's (when open) through the service role, after the check above.
  const cheques = new Map<string, Cheque[]>();
  const ids = showCheques ? members.map((m) => m.id).filter((x): x is string => !!x) : members.some((m) => m.id === userId) ? [userId] : [];
  if (ids.length) {
    const client = showCheques ? createAdminClient() : supabase;
    const { data } = await client.from("hosting_proposals").select("user_id, title, kind, status").in("user_id", ids).neq("status", "declined").order("created_at", { ascending: false });
    for (const x of data ?? []) {
      const list = cheques.get(x.user_id) ?? [];
      list.push({ title: x.title, kind: x.kind, status: x.status });
      cheques.set(x.user_id, list);
    }
  }

  const href = (m: number) => `/members?${new URLSearchParams({ ...(q ? { q } : {}), ...(m ? { month: String(m) } : {}) }).toString()}`;

  return (
    <MemberFrame profile={profile} current="members">
      <section style={{ background: "#4A1942", color: "#FBE3D6", position: "relative", overflow: "hidden" }}>
        <div aria-hidden="true" style={{ position: "absolute", top: 18, left: "10%", width: 18, height: 18, borderRadius: "50%", background: "#F0A35E" }} />
        <div aria-hidden="true" style={{ position: "absolute", bottom: 20, left: "34%", width: 12, height: 12, borderRadius: 4, background: "#E07A8F", transform: "rotate(30deg)" }} />
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 24px 36px", display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16, position: "relative" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="hand" style={{ fontSize: 18, color: "#F6C9A6" }}>
              {c.get("members.tagline")}
            </span>
            <h1 style={{ margin: 0, fontSize: "clamp(36px, 5vw, 52px)", fontWeight: 700, lineHeight: 1, color: "#FFFFFF" }}>{c.get("members.title")}</h1>
            <p style={{ margin: "4px 0 0", fontSize: 16, maxWidth: 560, lineHeight: 1.5, whiteSpace: "pre-line" }}>{c.get("members.intro")}</p>
          </div>
          <form action="/members" method="get" style={{ position: "relative", display: "block" }}>
            {monthNum > 0 && <input type="hidden" name="month" value={monthNum} />}
            <label>
              <span className="sr-only">{c.get("members.search")}</span>
              <input type="search" name="q" defaultValue={q ?? ""} placeholder={c.get("members.search")} style={{ width: 250, height: 46, boxSizing: "border-box", borderRadius: 999, border: "none", padding: "0 44px 0 16px", fontSize: 16, background: "#FFF3EA", color: "#3A1530" }} />
            </label>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7A5566" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ position: "absolute", right: 16, top: 14 }}>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </form>
        </div>
      </section>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "0 24px 56px", display: "flex", flexDirection: "column", gap: 16 }}>
        <nav aria-label={c.get("members.month_all")} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: -22, position: "relative" }}>
          {[0, ...HEBREW_MONTHS.map((_, i) => i + 1)].map((m) => {
            const on = m === monthNum;
            return (
              <Link key={m} href={href(m)} className="chip" aria-current={on ? "page" : undefined} style={{ display: "inline-flex", alignItems: "center", height: 40, padding: "0 14px", borderRadius: 999, textDecoration: "none", fontSize: 14, fontWeight: 600, background: on ? "#4A1942" : "#FFFFFF", color: on ? "#FFF3EA" : "#3A1530", border: on ? "2px solid #4A1942" : "2px solid #F0E2D8", boxShadow: on ? "3px 3px 0 #F1E2EE" : "3px 3px 0 #F3E6DD" }}>
                {m === 0 ? c.get("members.month_all") : HEBREW_MONTHS[m - 1]}
              </Link>
            );
          })}
        </nav>

        <section aria-labelledby="members-list" style={{ background: "#FFFFFF", border: "2px solid #F0E2D8", borderRadius: 22, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8, padding: "14px 16px 10px" }}>
            <h2 id="members-list" style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
              <span className="grad">{monthNum ? c.get("members.month", { חודש: monthName(monthNum) }) : c.get("members.title")}</span>
            </h2>
            <span className="hand" style={{ fontSize: 15, color: "#7A5566" }}>
              {c.get("members.count", { מספר: members.length })}
            </span>
          </div>
          {members.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px 16px 32px", color: "#6A4558", fontSize: 16, borderTop: "1px solid #F3E6DD" }}>{c.get("members.empty")}</div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {members.map((m) => {
                const me = m.id === userId;
                const name = `${m.first_name ?? ""} ${m.last_name ?? ""}`.trim() || c.get("general.member_fallback");
                const list = m.id ? (cheques.get(m.id) ?? []) : [];
                const canSee = showCheques || me;
                return (
                  <li key={m.id ?? name} data-testid="member-row" style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 14px", borderTop: "1px solid #F3E6DD", background: me ? "#FFFBF8" : undefined }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span aria-hidden="true" style={{ flex: "none", width: 38, height: 38, borderRadius: "50%", background: me ? "#F6D9CB" : "#F1E2EE", color: me ? "#6E0F1A" : "#4A1942", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 16 }}>
                        {(m.first_name || m.last_name || "מ").charAt(0)}
                      </span>
                      <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <b style={{ fontSize: 16 }}>{name}</b>
                        {me && <span style={{ padding: "0 8px", borderRadius: 999, background: "#F1E2EE", color: "#4A1942", fontSize: 12, fontWeight: 600 }}>{c.get("forum.thread.you")}</span>}
                      </span>
                      <span style={{ padding: "3px 12px", borderRadius: 999, background: "#FCE3CC", color: "#9A4318", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>{m.birth_month ? c.get("members.month", { חודש: monthName(m.birth_month) }) : c.get("members.month_none")}</span>
                    </div>
                    {canSee && list.length > 0 && (
                      <details style={{ marginRight: 50 }}>
                        <summary data-testid="member-cheques" style={{ cursor: "pointer", listStyle: "none", display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: "#FBEDE4", color: "#6E0F1A", fontSize: 14, fontWeight: 600 }}>
                          <span aria-hidden="true">$</span>
                          {me ? c.get("members.cheques.mine") : c.get("members.cheques.hers")} · {list.length}
                        </summary>
                        <ul style={{ margin: "8px 0 0", padding: "0 0 0 0", listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                          {list.map((x, i) => (
                            <li key={i} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 15, padding: "8px 12px", background: "#FFFDF8", border: "1.5px dashed #D9B79E", borderRadius: 12 }}>
                              <b>{x.title}</b>
                              <span style={{ padding: "1px 9px", borderRadius: 999, background: "#F1E2EE", color: "#4A1942", fontSize: 12, fontWeight: 600 }}>{c.get(`mill.kind.${x.kind}`)}</span>
                              <span style={{ fontSize: 13, color: "#7A5566" }}>{c.get(x.status === "scheduled" ? "members.cheques.status.scheduled" : "members.cheques.status.new")}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </MemberFrame>
  );
}
