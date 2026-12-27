"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { approvedEmail, pausedEmail, sendEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/site";
import { hebrewToday } from "@/lib/hebrew";
import { parseAgenda } from "@/lib/agenda";
import { CONTENT_GROUPS, contentFrom, getContent } from "@/lib/content";
import { pushAuthTemplates } from "@/lib/auth-mail";
import { sanitizeRich } from "@/lib/rich-text";
import { sendDigestSample } from "@/lib/digest";

export interface AdminState {
  error: string | null;
  ok?: string | null;
}

const ALL_ADMIN = ["/admin", "/admin/forum", "/admin/inbox", "/admin/millionaire", "/admin/birthday", "/admin/events", "/admin/ads", "/admin/emoji"];
function revalidateAdmin(extra: string[] = []) {
  for (const p of [...ALL_ADMIN, ...extra]) revalidatePath(p);
}

// ───────────────────────── members ─────────────────────────

export async function setMemberStatus(id: string, status: "active" | "paused" | "pending"): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: before } = await admin.from("profiles").select("status, email, first_name").eq("id", id).maybeSingle();
  if (!before) return { error: "לא מצאנו את המשתתפת." };
  const patch: { status: typeof status; approved_at?: string } = { status };
  if (status === "active" && before.status !== "active") patch.approved_at = new Date().toISOString();
  const { error } = await admin.from("profiles").update(patch).eq("id", id);
  if (error) return { error: "לא הצלחנו לעדכן." };
  if (status === "active" && before.status === "pending") {
    const built = approvedEmail(await getContent(), before.first_name, getSiteUrl());
    await sendEmail({ to: before.email, subject: built.subject, html: built.html });
  } else if (status === "paused" && before.status === "active") {
    const built = pausedEmail(await getContent(), before.first_name);
    await sendEmail({ to: before.email, subject: built.subject, html: built.html });
  }
  revalidateAdmin([`/admin/members/${id}`]);
  return { error: null, ok: status === "active" ? "אושרה ונשלח לה מייל." : status === "paused" ? "הושהתה." : "הוחזרה להמתנה." };
}

export async function updateMember(id: string, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const first_name = String(fd.get("first_name") ?? "").trim();
  const last_name = String(fd.get("last_name") ?? "").trim();
  const phone = String(fd.get("phone") ?? "").trim();
  const birth_month = Number(fd.get("birth_month") ?? 0) || null;
  const role = String(fd.get("role") ?? "member") === "admin" ? "admin" : "member";
  const over_30 = fd.get("over_30") === "on";
  const remind = fd.get("remind") === "on";
  if (!first_name) return { error: "שם פרטי חסר." };
  const admin = createAdminClient();
  const { error } = await admin.from("profiles").update({ first_name, last_name, phone, birth_month, role, over_30_confirmed: over_30, remind_birthday: remind }).eq("id", id);
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidateAdmin([`/admin/members/${id}`]);
  return { error: null, ok: "נשמר." };
}

export async function inviteMember(_prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const first_name = String(fd.get("first_name") ?? "").trim();
  const last_name = String(fd.get("last_name") ?? "").trim();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const phone = String(fd.get("phone") ?? "").trim();
  const birth_month = Number(fd.get("birth_month") ?? 0) || null;
  if (!first_name || !last_name) return { error: "שם פרטי ושם משפחה." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "כתובת המייל לא תקינה." };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { first_name, last_name, phone, birth_month, over_30: true, terms: false },
    redirectTo: `${getSiteUrl()}/welcome`,
  });
  if (error) return { error: error.code === "email_exists" ? "כבר יש משתתפת עם המייל הזה." : `לא הצלחנו להזמין: ${error.message}` };
  if (data.user) {
    await admin.from("profiles").update({ status: "active", approved_at: new Date().toISOString(), first_name, last_name, phone, birth_month }).eq("id", data.user.id);
  }
  revalidateAdmin();
  redirect("/admin?invited=1");
}

export async function deleteMember(id: string): Promise<AdminState> {
  const { userId } = await requireAdmin();
  if (id === userId) return { error: "אי אפשר למחוק את עצמך." };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin();
  redirect("/admin");
}

// ───────────────────────── forum ─────────────────────────

export async function setSectionVisible(id: string, visible: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("forum_sections").update({ visible }).eq("id", id);
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidateAdmin(["/forum", "/home"]);
  return { error: null };
}

const MEMBER_ACTIONS = new Set(["thread", "help_ask", "question", "request", "none"]);

/** The one member action of a section + its wording (button, form title, submit, fields) and the discussion window; post_mode (the RLS switch) follows from it. */
function readSectionAction(fd: FormData) {
  const raw = String(fd.get("member_action") ?? "request");
  const member_action = MEMBER_ACTIONS.has(raw) ? raw : "request";
  const days = Math.floor(Number(fd.get("discussion_days") ?? 0) || 0);
  return {
    member_action,
    post_mode: member_action === "thread" || member_action === "help_ask" ? "members" : "team",
    action_label: String(fd.get("action_label") ?? "").trim().slice(0, 60),
    action_title: String(fd.get("action_title") ?? "").trim().slice(0, 80),
    action_submit: String(fd.get("action_submit") ?? "").trim().slice(0, 60),
    action_field1: String(fd.get("action_field1") ?? "").trim().slice(0, 60),
    action_field2: String(fd.get("action_field2") ?? "").trim().slice(0, 60),
    discussion_days: days > 0 ? Math.min(days, 365) : null,
  };
}

export async function addSection(_prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  const act = readSectionAction(fd);
  const rules = String(fd.get("rules") ?? "").trim().slice(0, 2000);
  if (!name) return { error: "שם המדור חסר." };
  const key = "s" + Date.now().toString(36);
  const admin = createAdminClient();
  const { count } = await admin.from("forum_sections").select("id", { count: "exact", head: true });
  const { error } = await admin.from("forum_sections").insert({ key, name, description, ...act, rules, sort_order: (count ?? 0) + 1, icon: "M4 6h16M4 12h16M4 18h10", color: "#4A1942", tint: "#F1E2EE" });
  if (error) return { error: "לא הצלחנו להוסיף." };
  revalidateAdmin(["/forum", "/home"]);
  return { error: null, ok: "המדור נוסף." };
}

export async function setPost(id: string, patch: { status?: "published" | "hidden" | "pending"; pinned?: boolean }): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("posts").update(patch).eq("id", id);
  if (error) return { error: "לא הצלחנו לעדכן." };
  revalidateAdmin(["/forum", `/forum/${id}`]);
  return { error: null };
}

/** The team removes any thread (the owner, 2/11) – comments, likes and the image reference go with it. */
export async function adminDeletePost(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("posts").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin(["/forum"]);
  return { error: null, ok: "הדיון נמחק." };
}

export async function adminDeleteComment(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("comments").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin(["/forum"]);
  return { error: null, ok: "התגובה נמחקה." };
}

/** Name, description, the members' one action (+ wording), house rules, the «חדש!» badge, order. */
export async function updateSection(id: string, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  const act = readSectionAction(fd);
  const rules = String(fd.get("rules") ?? "").trim().slice(0, 2000);
  const is_new = fd.get("is_new") === "on";
  const visible = fd.get("visible") === "on";
  const sort_order = Number(fd.get("sort_order") ?? 0) || 0;
  if (!name) return { error: "שם המדור חסר." };
  const admin = createAdminClient();
  const { error } = await admin.from("forum_sections").update({ name, description, ...act, rules, is_new, visible, sort_order }).eq("id", id);
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidateAdmin(["/forum", "/home"]);
  return { error: null, ok: "נשמר." };
}

/** Only an empty section can go – threads keep their section. */
export async function deleteSection(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { count } = await admin.from("posts").select("id", { count: "exact", head: true }).eq("section_id", id);
  if (count) return { error: `לא ניתן למחוק – יש במדור ${count} דיונים. אפשר להסתיר אותו.` };
  const { error } = await admin.from("forum_sections").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin(["/forum", "/home"]);
  return { error: null, ok: "המדור נמחק." };
}

// ───────────────────────── team inbox ─────────────────────────

export async function setMessageStatus(id: string, status: "new" | "handled"): Promise<AdminState> {
  const { userId } = await requireAdmin();
  const admin = createAdminClient();
  const patch = status === "handled" ? { status, handled_at: new Date().toISOString(), handled_by: userId } : { status, handled_at: null, handled_by: null };
  const { error } = await admin.from("team_messages").update(patch).eq("id", id);
  if (error) return { error: "לא הצלחנו לעדכן." };
  revalidateAdmin(["/admin/inbox"]);
  return { error: null, ok: status === "handled" ? "סומן כטופל." : "הוחזר לפתוח." };
}

export async function deleteMessage(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("team_messages").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin(["/admin/inbox"]);
  return { error: null, ok: "נמחק." };
}

/** The launch bubble on the floating widget ("המעטפת בהרצה…") – on or off for everyone. */
export async function setLaunchNudge(enabled: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("settings").upsert({ key: "launch_nudge", value: { enabled }, updated_at: new Date().toISOString() });
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidatePath("/", "layout");
  return { error: null, ok: enabled ? "הבועה מוצגת." : "הבועה כבויה." };
}

// ───────────────────────── millionaire ─────────────────────────

export async function scheduleProposal(id: string, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: p } = await admin.from("hosting_proposals").select("*").eq("id", id).maybeSingle();
  if (!p) return { error: "ההצעה לא נמצאה." };
  const event_date = String(fd.get("event_date") ?? "") || null;
  const start_time = String(fd.get("start_time") ?? "") || null;
  const end_time = String(fd.get("end_time") ?? "") || null;
  const location = String(fd.get("location") ?? "").trim();
  const title = String(fd.get("title") ?? "").trim() || p.title;
  const capacity = Number(fd.get("capacity") ?? 0) || null;
  const price_ils = Number(fd.get("price_ils") ?? 0) || 0;
  if (!event_date) return { error: "בחרי תאריך." };
  const { data: ev, error } = await admin
    .from("events")
    .insert({ type: "millionaire", title, description: p.description, event_date, start_time, end_time, location, capacity, price_ils, kind: p.kind, host_name: p.display_name, host_user_id: p.user_id, published: true })
    .select("id")
    .single();
  if (error) return { error: "לא הצלחנו ליצור את המפגש." };
  await admin.from("hosting_proposals").update({ status: "scheduled", event_id: ev.id }).eq("id", id);
  revalidateAdmin(["/millionaire", "/home"]);
  return { error: null, ok: "נקבע מועד והמפגש פורסם." };
}

export async function setProposalStatus(id: string, status: "new" | "declined"): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("hosting_proposals").update({ status }).eq("id", id);
  if (error) return { error: "לא הצלחנו לעדכן." };
  revalidateAdmin();
  return { error: null };
}

// ───────────────────────── events (general + millionaire + birthday) ─────────────────────────

export async function saveEvent(id: string | null, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const type = String(fd.get("type") ?? "general");
  if (!["general", "millionaire", "birthday"].includes(type)) return { error: "סוג מפגש לא תקין." };
  const title = String(fd.get("title") ?? "").trim();
  if (!title) return { error: "שם המפגש חסר." };
  const patch = {
    type: type as "general" | "millionaire" | "birthday",
    title,
    description: String(fd.get("description") ?? "").trim(),
    event_date: String(fd.get("event_date") ?? "") || null,
    start_time: String(fd.get("start_time") ?? "") || null,
    end_time: String(fd.get("end_time") ?? "") || null,
    location: String(fd.get("location") ?? "").trim(),
    price_ils: Number(fd.get("price_ils") ?? 0) || 0,
    capacity: Number(fd.get("capacity") ?? 0) || null,
    topic: String(fd.get("topic") ?? "").trim(),
    host_name: String(fd.get("host_name") ?? "").trim(),
    published: fd.get("published") === "on",
    hebrew_month: Number(fd.get("hebrew_month") ?? 0) || null,
    hebrew_year: Number(fd.get("hebrew_year") ?? 0) || null,
  };
  if (patch.type === "birthday" && !patch.hebrew_month) return { error: "למסיבת יומולדת צריך חודש עברי." };
  if (patch.type === "birthday" && !patch.hebrew_year) patch.hebrew_year = hebrewToday().year;

  const admin = createAdminClient();
  let eventId = id;
  if (eventId) {
    const { error } = await admin.from("events").update(patch).eq("id", eventId);
    if (error) return { error: error.message.includes("events_birthday_month_idx") ? "כבר יש מסיבה לחודש הזה." : "לא הצלחנו לשמור." };
  } else {
    const { data, error } = await admin.from("events").insert(patch).select("id").single();
    if (error) return { error: error.message.includes("events_birthday_month_idx") ? "כבר יש מסיבה לחודש הזה." : "לא הצלחנו ליצור." };
    eventId = data.id;
  }
  if (fd.has("agenda")) {
    const items = parseAgenda(String(fd.get("agenda") ?? ""));
    await admin.from("event_agenda").delete().eq("event_id", eventId);
    if (items.length) await admin.from("event_agenda").insert(items.map((it) => ({ ...it, event_id: eventId! })));
  }
  revalidateAdmin(["/home", "/millionaire", "/birthday", `/admin/events/${eventId}`]);
  if (!id) redirect(type === "birthday" ? "/admin/birthday" : `/admin/events/${eventId}`);
  return { error: null, ok: "נשמר." };
}

export async function deleteEvent(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("events").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  revalidateAdmin(["/home", "/millionaire", "/birthday"]);
  redirect("/admin/events");
}

export async function removeRegistration(eventId: string, userId: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("registrations").delete().eq("event_id", eventId).eq("user_id", userId);
  if (error) return { error: "לא הצלחנו להסיר." };
  revalidateAdmin([`/admin/events/${eventId}`]);
  return { error: null };
}

// ───────────────────────── site content ─────────────────────────

/** Saves one group of the content registry: changed values are stored, "reset" boxes delete the override. */
export async function saveContentGroup(groupKey: string, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const group = CONTENT_GROUPS.find((g) => g.key === groupKey);
  if (!group) return { error: "קבוצה לא מוכרת." };
  const admin = createAdminClient();
  const upserts: { key: string; value: string; updated_at: string }[] = [];
  const deletes: string[] = [];
  for (const f of group.fields) {
    if (fd.get(`reset:${f.key}`) === "on") {
      deletes.push(f.key);
      continue;
    }
    const raw = fd.get(`v:${f.key}`);
    if (raw === null) continue;
    let value = String(raw).split(String.fromCharCode(13)).join("");
    if (f.kind === "rich") value = sanitizeRich(value);
    else value = value.trim();
    if (value === "" || value === f.default) deletes.push(f.key);
    else upserts.push({ key: f.key, value, updated_at: new Date().toISOString() });
  }
  if (deletes.length) await admin.from("site_content").delete().in("key", deletes);
  if (upserts.length) {
    const { error } = await admin.from("site_content").upsert(upserts);
    if (error) return { error: "לא הצלחנו לשמור." };
  }
  revalidatePath("/", "layout");
  // The auth-provider e-mails (and the footer they share) live outside the app: push them on save.
  if (group.key === "auth_emails" || group.key === "emails") {
    const { data: rows } = await admin.from("site_content").select("key, value");
    const r = await pushAuthTemplates(contentFrom(Object.fromEntries((rows ?? []).map((x) => [x.key, x.value]))), getSiteUrl());
    if (!r.ok) return { error: `נשמר באתר, אבל מיילי האימות אצל ספק ההזדהות לא עודכנו (${r.error}). נסי שוב או כתבי לצוות הטכני.` };
    return { error: null, ok: "נשמר. השינויים כבר באתר, ומיילי האימות עודכנו אצל ספק ההזדהות." };
  }
  return { error: null, ok: "נשמר. השינויים כבר באתר." };
}

// ───────────────────────── daily digest ─────────────────────────

/** The daily digest e-mail – on or off for everyone (each member keeps her own switch in «החשבון שלי»). */
export async function setDigestEnabled(enabled: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("settings").upsert({ key: "digest", value: { enabled }, updated_at: new Date().toISOString() });
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidateAdmin();
  return { error: null, ok: enabled ? "הסיכום היומי פעיל." : "הסיכום היומי כבוי." };
}

/** While no ad is active: show the invitation to advertise («המקום הזה יכול להיות שלך») or nothing. */
export async function setAdsPromoEnabled(enabled: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("settings").upsert({ key: "ads_promo", value: { enabled }, updated_at: new Date().toISOString() });
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidateAdmin(["/home", "/forum"]);
  return { error: null, ok: enabled ? "ההזמנה לפרסם מוצגת כשאין פרסומת." : "ההזמנה לפרסם כבויה – בלי פרסומת, אין משבצת." };
}

/** The last seven days as one digest, to the signed-in admin only; nothing is recorded. */
export async function sendDigestSampleToMe(): Promise<AdminState> {
  const { profile, email } = await requireAdmin();
  const r = await sendDigestSample(email, profile.first_name);
  if (r.ok) return { error: null, ok: `נשלחה דוגמה אל ${email} (${r.posts} דיונים חדשים, ${r.threads} שהמשיכו, ${r.events} מפגשים).` };
  if (r.error === "empty") return { error: "לא נשלח: לא היו דיונים או מפגשים חדשים בשבוע האחרון." };
  if (r.error === "blocked_by_allowlist") return { error: "לא נשלח: מחוץ לפרודקשן מיילים יוצאים רק לכתובות מאושרות." };
  return { error: `לא נשלח: ${r.error}` };
}

// ───────────────────────── advertisements ─────────────────────────

const AD_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export async function addAd(_prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const link_url = String(fd.get("link_url") ?? "").trim().slice(0, 500);
  const active = fd.get("active") === "on";
  const file = fd.get("image");
  if (!name) return { error: "תני לפרסומת שם." };
  if (link_url && !/^https?:\/\/\S+$/i.test(link_url)) return { error: "הקישור צריך להתחיל ב-https://" };
  if (!(file instanceof File) || file.size === 0) return { error: "בחרי קובץ תמונה." };
  const ext = AD_TYPES[file.type];
  if (!ext) return { error: "JPG, PNG, WebP או GIF בלבד." };
  if (file.size > 2 * 1024 * 1024) return { error: "התמונה גדולה מ-2MB." };
  const path = `${crypto.randomUUID()}.${ext}`;
  const admin = createAdminClient();
  const { error: upErr } = await admin.storage.from("ads").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (upErr) return { error: `ההעלאה נכשלה: ${upErr.message}` };
  const { error } = await admin.from("ads").insert({ name, image_path: path, link_url, active });
  if (error) {
    await admin.storage.from("ads").remove([path]);
    return { error: "לא הצלחנו לשמור." };
  }
  revalidatePath("/", "layout");
  revalidateAdmin();
  return { error: null, ok: "הפרסומת הועלתה." };
}

export async function setAdActive(id: string, active: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("ads").update({ active }).eq("id", id);
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidatePath("/", "layout");
  revalidateAdmin();
  return { error: null, ok: active ? "מוצגת." : "מוסתרת." };
}

export async function deleteAd(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: ad } = await admin.from("ads").select("image_path").eq("id", id).maybeSingle();
  const { error } = await admin.from("ads").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  if (ad?.image_path) await admin.storage.from("ads").remove([ad.image_path]);
  revalidatePath("/", "layout");
  revalidateAdmin();
  return { error: null, ok: "נמחקה." };
}

// ───────────────────────── the members' list ─────────────────────────

/** Who sees «המיליונים שלה» (the cheques) next to a name in /members: every member, or the team only. */
export async function setMembersCheques(all: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("settings").upsert({ key: "members_cheques", value: { visibility: all ? "all" : "admin" }, updated_at: new Date().toISOString() });
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidatePath("/members");
  revalidateAdmin();
  return { error: null, ok: all ? "הצ׳קים מוצגים לכל החברות." : "הצ׳קים מוצגים לצוות בלבד." };
}

// ───────────────────────── «אִימוּגִ'י» of the week ─────────────────────────

/** The team's files reach the bucket from the browser (emoji-form.tsx); the action only gets their names, and checks they are really there. */
async function emojiFileArrived(admin: ReturnType<typeof createAdminClient>, path: string): Promise<boolean> {
  const { data } = await admin.storage.from("emoji").list("", { limit: 5, search: path });
  return (data ?? []).some((o) => o.name === path);
}

/** One week's emoji – new (id null) or edited: symbol, name, explanation, poem, picture, song (link and/or file), animation, week, published. */
export async function saveEmojiWeek(id: string | null, _prev: AdminState, fd: FormData): Promise<AdminState> {
  await requireAdmin();
  const symbol = String(fd.get("symbol") ?? "").trim().slice(0, 16);
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  const description = String(fd.get("description") ?? "").trim().slice(0, 300);
  const poem = String(fd.get("poem") ?? "").replace(/\r/g, "").trim().slice(0, 2000);
  const song_title = String(fd.get("song_title") ?? "").trim().slice(0, 120);
  const song_url = String(fd.get("song_url") ?? "").trim().slice(0, 500);
  const week_start = String(fd.get("week_start") ?? "").trim();
  const animate = fd.get("animate") === "on";
  const published = fd.get("published") === "on";
  const removeImage = fd.get("remove_image") === "on";
  const removeSong = fd.get("remove_song") === "on";
  const imageNew = String(fd.get("image_path") ?? "").trim();
  const songNew = String(fd.get("song_path") ?? "").trim();
  if (!symbol) return { error: "הדביקי את האימוג׳י (הסמל)." };
  if (!name) return { error: "תני לאימוג׳י שם." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week_start)) return { error: "בחרי את תאריך תחילת השבוע." };
  if (song_url && !/^https?:\/\/\S+$/i.test(song_url)) return { error: "קישור השיר צריך להתחיל ב-https://" };
  if (imageNew && !/^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.test(imageNew)) return { error: "התמונה לא זוהתה, נסי להעלות שוב." };
  if (songNew && !/^[0-9a-f-]{36}\.(mp3|m4a|aac|ogg|wav)$/.test(songNew)) return { error: "קובץ השיר לא זוהה, נסי להעלות שוב." };
  const admin = createAdminClient();
  const fresh = [imageNew, songNew].filter(Boolean);
  for (const p of fresh) if (!(await emojiFileArrived(admin, p))) return { error: "הקובץ לא הגיע לאחסון, נסי להעלות שוב." };
  const image_path = imageNew ? imageNew : removeImage ? "" : undefined;
  const song_path = songNew ? songNew : removeSong ? "" : undefined;
  const patch = { symbol, name, description, poem, song_title, song_url, week_start, animate, published, ...(image_path !== undefined ? { image_path } : {}), ...(song_path !== undefined ? { song_path } : {}) };
  const before = id ? (await admin.from("emoji_weeks").select("image_path, song_path").eq("id", id).maybeSingle()).data : null;
  const { error } = id
    ? await admin.from("emoji_weeks").update(patch).eq("id", id)
    : await admin.from("emoji_weeks").insert({ ...patch, image_path: image_path ?? "", song_path: song_path ?? "" });
  if (error) {
    if (fresh.length) await admin.storage.from("emoji").remove(fresh);
    return { error: "לא הצלחנו לשמור." };
  }
  // A replaced or removed file leaves the bucket.
  const gone: string[] = [];
  if (before?.image_path && image_path !== undefined && before.image_path !== image_path) gone.push(before.image_path);
  if (before?.song_path && song_path !== undefined && before.song_path !== song_path) gone.push(before.song_path);
  if (gone.length) await admin.storage.from("emoji").remove(gone);
  revalidatePath("/forum");
  revalidateAdmin();
  return { error: null, ok: id ? "נשמר." : "האימוג׳י נוסף." };
}

export async function setEmojiPublished(id: string, published: boolean): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("emoji_weeks").update({ published }).eq("id", id);
  if (error) return { error: "לא הצלחנו לשמור." };
  revalidatePath("/forum");
  revalidateAdmin();
  return { error: null, ok: published ? "מוצג." : "מוסתר." };
}

export async function deleteEmojiWeek(id: string): Promise<AdminState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: w } = await admin.from("emoji_weeks").select("image_path, song_path").eq("id", id).maybeSingle();
  const { error } = await admin.from("emoji_weeks").delete().eq("id", id);
  if (error) return { error: "לא הצלחנו למחוק." };
  const files = [w?.image_path, w?.song_path].filter((p): p is string => !!p);
  if (files.length) await admin.storage.from("emoji").remove(files);
  revalidatePath("/forum");
  revalidateAdmin();
  return { error: null, ok: "נמחק." };
}
