import { createAdminClient } from "@/lib/supabase/admin";

/**
 * What the team sees of the members' activity (the owner, 21.12): every page of the member
 * area records a visit (table `visits`, through record_visit()); `visit_stats` folds them per
 * member and part. Service role – call after requireAdmin().
 */
export const AREAS: { key: string; label: string }[] = [
  { key: "home", label: "הבית" },
  { key: "forum", label: "הפורום" },
  { key: "thread", label: "דיון (עמוד של דיון)" },
  { key: "members", label: "המשתתפות" },
  { key: "millionaire", label: "המיליונרית" },
  { key: "birthday", label: "חוגגות חודש טוב" },
  { key: "profile", label: "החשבון שלי" },
];
export const areaLabel = (key: string): string => AREAS.find((a) => a.key === key)?.label ?? key;

export interface Range {
  key: string;
  label: string;
  days: number | null;
}
export const RANGES: Range[] = [
  { key: "7", label: "7 ימים", days: 7 },
  { key: "30", label: "30 ימים", days: 30 },
  { key: "90", label: "90 ימים", days: 90 },
  { key: "all", label: "מאז ההתחלה", days: null },
];
export const rangeOf = (param: string | undefined): Range => RANGES.find((r) => r.key === param) ?? RANGES[1];
export const sinceOf = (range: Range): string | null => (range.days ? new Date(Date.now() - range.days * 86400_000).toISOString() : null);

export interface StatRow {
  user_id: string;
  area: string | null;
  visits: number;
  entries: number;
  days: number;
  first_at: string;
  last_at: string;
}

export async function visitStats(since: string | null, uid: string | null = null): Promise<StatRow[]> {
  const { data, error } = await createAdminClient().rpc("visit_stats", { since, uid });
  if (error) {
    console.error("[activity] visit_stats:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({ ...r, visits: Number(r.visits), entries: Number(r.entries), days: Number(r.days) }));
}

export interface MemberActivity {
  visits: number;
  entries: number;
  days: number;
  first_at: string | null;
  last_at: string | null;
  areas: { key: string; label: string; visits: number; last_at: string }[];
}

/** One member's whole history, totals first. */
export async function memberActivity(id: string): Promise<MemberActivity> {
  const rows = await visitStats(null, id);
  const total = rows.find((r) => r.area === null);
  const areas = rows
    .filter((r): r is StatRow & { area: string } => r.area !== null)
    .sort((a, b) => b.visits - a.visits)
    .map((r) => ({ key: r.area, label: areaLabel(r.area), visits: r.visits, last_at: r.last_at }));
  return { visits: total?.visits ?? 0, entries: total?.entries ?? 0, days: total?.days ?? 0, first_at: total?.first_at ?? null, last_at: total?.last_at ?? null, areas };
}

export interface UsageStats {
  activeMembers: number;
  visitors: number;
  visits: number;
  entries: number;
  areas: { key: string; label: string; visits: number; members: number }[];
  top: { id: string; name: string; visits: number; entries: number; days: number; last_at: string }[];
  absent: { id: string; name: string }[];
  content: { label: string; count: number }[];
}

/** The whole community over a range – the team's own visits left out. */
export async function usageStats(since: string | null): Promise<UsageStats> {
  const admin = createAdminClient();
  const gte = <T extends { gte: (c: string, v: string) => T }>(q: T) => (since ? q.gte("created_at", since) : q);
  const [rows, { data: profiles }, posts, qa, comments, cheques, regs, messages, reactions] = await Promise.all([
    visitStats(since),
    admin.from("profiles").select("id, first_name, last_name, role, status"),
    gte(admin.from("posts").select("id", { count: "exact", head: true }).eq("kind", "thread")),
    gte(admin.from("posts").select("id", { count: "exact", head: true }).eq("kind", "qa")),
    gte(admin.from("comments").select("id", { count: "exact", head: true })),
    gte(admin.from("hosting_proposals").select("id", { count: "exact", head: true })),
    gte(admin.from("registrations").select("event_id", { count: "exact", head: true })),
    gte(admin.from("team_messages").select("id", { count: "exact", head: true })),
    (since ? admin.from("emoji_reactions").select("week_id", { count: "exact", head: true }).gte("at", since) : admin.from("emoji_reactions").select("week_id", { count: "exact", head: true })),
  ]);
  const people = new Map((profiles ?? []).map((p) => [p.id, p]));
  const isMember = (id: string) => people.get(id)?.role === "member";
  const nameOf = (id: string) => {
    const p = people.get(id);
    return p ? `${p.first_name} ${p.last_name}`.trim() || "(ללא שם)" : "(נמחקה)";
  };
  const areaMap = new Map<string, { visits: number; members: Set<string> }>();
  const totals = { visits: 0, entries: 0 };
  const visitors = new Set<string>();
  const top: UsageStats["top"] = [];
  for (const r of rows) {
    if (!isMember(r.user_id)) continue;
    if (r.area === null) {
      totals.visits += r.visits;
      totals.entries += r.entries;
      visitors.add(r.user_id);
      top.push({ id: r.user_id, name: nameOf(r.user_id), visits: r.visits, entries: r.entries, days: r.days, last_at: r.last_at });
      continue;
    }
    const a = areaMap.get(r.area) ?? { visits: 0, members: new Set<string>() };
    a.visits += r.visits;
    a.members.add(r.user_id);
    areaMap.set(r.area, a);
  }
  const areas = [...areaMap.entries()].map(([key, a]) => ({ key, label: areaLabel(key), visits: a.visits, members: a.members.size })).sort((x, y) => y.visits - x.visits);
  const active = (profiles ?? []).filter((p) => p.role === "member" && p.status === "active");
  const absent = active.filter((p) => !visitors.has(p.id)).map((p) => ({ id: p.id, name: nameOf(p.id) })).sort((a, b) => a.name.localeCompare(b.name, "he"));
  top.sort((a, b) => b.entries - a.entries || b.visits - a.visits);
  return {
    activeMembers: active.length,
    visitors: visitors.size,
    visits: totals.visits,
    entries: totals.entries,
    areas,
    top: top.slice(0, 15),
    absent,
    content: [
      { label: "דיונים שנפתחו", count: posts.count ?? 0 },
      { label: "שאלות ותשובות שפורסמו", count: qa.count ?? 0 },
      { label: "תגובות לאימוג׳י", count: reactions.count ?? 0 },
      { label: "תגובות", count: comments.count ?? 0 },
      { label: "צ׳קים שנחתמו במיליונרית", count: cheques.count ?? 0 },
      { label: "הרשמות למפגשים", count: regs.count ?? 0 },
      { label: "פניות לצוות", count: messages.count ?? 0 },
    ],
  };
}
