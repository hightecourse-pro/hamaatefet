// node tools/seed-fixtures.mjs <staging>
// The test accounts the E2E suite and the sanity script log in as. Idempotent:
// existing accounts are reset to their canonical state. NEVER run against production.
import { createClient } from "@supabase/supabase-js";
import { HDate } from "@hebcal/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, refFor, apiKeys } from "./deploy-helpers.mjs";

const env = process.argv[2];
if (env !== "staging") {
  console.log("usage: node tools/seed-fixtures.mjs staging   (production is never seeded)");
  process.exit(1);
}
const ref = refFor(env);
const { serviceRole } = await apiKeys(ref);
const admin = createClient(`https://${ref}.supabase.co`, serviceRole, { auth: { persistSession: false } });

// Hebrew month, Tishrei-first (same mapping as src/lib/hebrew.ts).
const hd = new HDate(new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jerusalem" })));
const hm = hd.getMonth();
const thisMonth = hm === 13 ? 6 : hm >= 7 ? hm - 6 : hm + 6;
const otherMonth = (thisMonth % 12) + 1;
const thisYear = hd.getFullYear();

export const FIXTURES = JSON.parse(readFileSync(join(ROOT, "e2e", "fixtures.json"), "utf8"));

async function upsertUser(f) {
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  let user = list.users.find((u) => u.email === f.email);
  const meta = { first_name: f.first_name, last_name: f.last_name, phone: f.phone, birth_month: f.birth_month === "this" ? thisMonth : f.birth_month === "other" ? otherMonth : f.birth_month, over_30: true, terms: true };
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({ email: f.email, password: f.password, email_confirm: true, user_metadata: meta });
    if (error) throw new Error(`create ${f.email}: ${error.message}`);
    user = data.user;
  } else {
    await admin.auth.admin.updateUserById(user.id, { password: f.password, email_confirm: true, user_metadata: meta });
  }
  const { error } = await admin
    .from("profiles")
    .update({
      first_name: meta.first_name,
      last_name: meta.last_name,
      phone: meta.phone,
      birth_month: meta.birth_month,
      over_30_confirmed: true,
      terms_accepted_at: new Date().toISOString(),
      role: f.role,
      status: f.status,
      approved_at: f.status === "active" ? new Date().toISOString() : null,
      remind_birthday: true,
      daily_digest: true,
    })
    .eq("id", user.id);
  if (error) throw new Error(`profile ${f.email}: ${error.message}`);
  return user.id;
}

const ids = {};
for (const f of FIXTURES.accounts) ids[f.key] = await upsertUser(f);
console.log("accounts:", Object.keys(ids).join(", "));

// Clean what the suite creates, so every run starts from the same place.
const qaIds = Object.values(ids);
await admin.from("posts").delete().in("author_id", qaIds);
await admin.from("comments").delete().in("author_id", qaIds);
await admin.from("hosting_proposals").delete().in("user_id", qaIds);
await admin.from("registrations").delete().in("user_id", qaIds);
await admin.from("topic_team").delete().in("user_id", qaIds);
await admin.from("events").delete().like("title", "QA %");
await admin.from("team_messages").delete().in("user_id", qaIds);
await admin.from("forum_sections").delete().like("name", "QA %");
// Section modes the specs rely on: «עזרה הדדית» is open to everyone, the rest team-only, no ask buttons.
const SECTION_RESET = { action_label: "", action_title: "", action_submit: "", action_field1: "", action_field2: "", discussion_days: null, rules: "" };
await admin.from("forum_sections").update({ member_action: "help_ask", post_mode: "members", ...SECTION_RESET }).eq("key", "help");
await admin.from("forum_sections").update({ member_action: "request", post_mode: "team", ...SECTION_RESET }).in("key", ["content", "bts", "talk"]);
await admin.from("settings").upsert({ key: "launch_nudge", value: { enabled: true } });
await admin.from("settings").upsert({ key: "digest", value: { enabled: true } });
// The members' list: the cheques («המיליונים שלה») for the team only, until the owner opens them (the specs flip it and flip it back).
await admin.from("settings").upsert({ key: "members_cheques", value: { visibility: "admin" } });
await admin.from("settings").upsert({ key: "ads_promo", value: { enabled: true } });

// «אִימוּגִ'י» of the week: this week's (yesterday, so a week the admin spec adds "today" comes first) and last week's, for the arrows.
await admin.from("emoji_weeks").delete().like("name", "QA %");
{
  // «QA פרח השבוע» starts TODAY: the team keeps a real emoji for the current week on staging, and the panel sorts week_start desc, created_at desc – a seeded row of today, inserted at run start, is the newest and shows first.
  const israel = (daysAgo) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - daysAgo * 24 * 3600 * 1000));
  const { error: emojiErr } = await admin.from("emoji_weeks").insert([
    { week_start: israel(0), symbol: "🌸", name: "QA פרח השבוע", description: "QA פריחה קטנה של תחילת שבוע", poem: "QA שורה ראשונה של השיר\nQA שורה שנייה", song_title: "QA שיר של פרח", song_url: "https://example.com/qa-song", animate: true, published: true },
    { week_start: israel(8), symbol: "☀️", name: "QA שמש של שבוע שעבר", description: "QA חום של שבוע שעבר", poem: "", song_title: "", song_url: "", animate: false, published: true },
  ]);
  if (emojiErr) throw new Error("qa emoji insert: " + emojiErr.message);
}

// The advertisement slot: one QA ad (a generated 300×250 PNG) so the suite can see the slot and count a click.
await admin.from("ads").delete().like("name", "QA %");
{
  const { deflateSync, crc32 } = await import("node:zlib");
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const w = 300, h = 250;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const edge = x < 8 || y < 8 || x >= w - 8 || y >= h - 8;
      raw[o] = edge ? 0x6e : 0xf6; raw[o + 1] = edge ? 0x0f : 0xd9; raw[o + 2] = edge ? 0x1a : 0xcb;
    }
  }
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  const { error: upErr } = await admin.storage.from("ads").upload("qa/qa-ad.png", png, { contentType: "image/png", upsert: true });
  if (upErr) throw new Error("qa ad upload: " + upErr.message);
  const { error: adErr } = await admin.from("ads").insert({ name: "QA פרסומת", image_path: "qa/qa-ad.png", link_url: "https://example.com/qa", active: true });
  if (adErr) throw new Error("qa ad insert: " + adErr.message);
}
await admin.from("site_content").delete().like("value", "QA %");
await admin.from("site_content").delete().eq("key", "home.title");

// A discussion opened by the team, for the member specs to like and comment on.
const { data: talk } = await admin.from("forum_sections").select("id").eq("key", "talk").single();
await admin.from("posts").insert({
  section_id: talk.id,
  author_id: ids.admin,
  title: "QA דיון פתוח",
  body: "<p>דיון לבדיקה עם <strong>מודגש</strong> ואימוג׳י 😊</p>",
  status: "published",
});

// This month's birthday party gets a date (a weekday – never Friday/Shabbat), so RSVP and the host view can be exercised.
const in10 = new Date(Date.now() + 10 * 24 * 3600 * 1000);
while ([5, 6].includes(in10.getUTCDay())) in10.setUTCDate(in10.getUTCDate() + 1);
const dateStr = in10.toISOString().slice(0, 10);
const { data: party } = await admin.from("events").select("id").eq("type", "birthday").eq("hebrew_year", thisYear).eq("hebrew_month", thisMonth).maybeSingle();
const partyPatch = { title: `מסיבת ${["תשרי", "חשון", "כסלו", "טבת", "שבט", "אדר", "ניסן", "אייר", "סיון", "תמוז", "אב", "אלול"][thisMonth - 1]}`, event_date: dateStr, start_time: "20:00", end_time: "22:30", location: "מינהל קהילתי בית וגן, רח׳ לויכטר 9", topic: "", published: true };
let partyId = party?.id;
if (partyId) await admin.from("events").update(partyPatch).eq("id", partyId);
else {
  const { data } = await admin.from("events").insert({ type: "birthday", hebrew_year: thisYear, hebrew_month: thisMonth, ...partyPatch }).select("id").single();
  partyId = data.id;
}
const { count: agendaCount } = await admin.from("event_agenda").select("id", { count: "exact", head: true }).eq("event_id", partyId);
if (!agendaCount) {
  await admin.from("event_agenda").insert([
    { event_id: partyId, sort_order: 1, time_label: "20:00", title: "מתכנסות: עוגה, חטיפים ובלונים", body: "פינת צילום, ברכה קטנה בכניסה.", questions: [] },
    { event_id: partyId, sort_order: 2, time_label: "20:30", title: "הנושא המרכזי של הערב", body: "בהובלת בעלות השמחה.", questions: ["מה הדבר שהכי שימח אותך השנה?", "מה היית אומרת לעצמך לפני עשר שנים?"] },
    { event_id: partyId, sort_order: 3, time_label: "22:00", title: "משאלות וברכות", body: "כל אחת מוסיפה משאלה למעטפה של בעלות השמחה.", questions: [] },
  ]);
}
// A millionaire evening to RSVP to.
const { data: evening } = await admin.from("events").select("id").eq("type", "millionaire").eq("title", "ערב סיפורים עם רות").maybeSingle();
const eveningDate = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString().slice(0, 10);
if (!evening) {
  await admin.from("events").insert({ type: "millionaire", title: "ערב סיפורים עם רות", description: "סיפור אחד, שלא סיפרתי לאף אחת.", event_date: eveningDate, start_time: "20:30", end_time: "22:00", location: "אצל רות, בית וגן", kind: "story", host_name: "רות", capacity: 12, published: true });
} else {
  // Its date drifts into the past between runs; the millionaire page lists future evenings only.
  await admin.from("events").update({ event_date: eveningDate, published: true }).eq("id", evening.id);
}
console.log(`fixtures ready on ${env}: this month=${thisMonth}, party ${dateStr}`);
