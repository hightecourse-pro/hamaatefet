"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActive, displayName } from "@/lib/auth";
import { getContent } from "@/lib/content";
import { teamMessageEmail, sendEmailToMany } from "@/lib/email";
import { getSiteUrl } from "@/lib/site";

export type MessageKind = "bug" | "question" | "topic" | "ad";

export interface MessageState {
  error: string | null;
  sent?: boolean;
}

/**
 * A message to the team: a bug report from the floating widget, a question
 * from a section's "ask" button, a topic request in a team-only section, or an
 * advertising inquiry from the ad-slot invitation. Stored in team_messages (the
 * admin inbox) and mailed with reply-to = the member, so the team can answer
 * straight from the mail. Where the mail goes is editable in the content
 * registry per kind – bug → widget.bug_mail, question → widget.question_mail,
 * ad → ads.promo.mail (all default to the business address); a topic request,
 * or an empty/invalid address, goes to the active admins.
 */
const MAIL_ROUTE: Partial<Record<MessageKind, string>> = { bug: "widget.bug_mail", question: "widget.question_mail", ad: "ads.promo.mail" };

function parseMails(s: string): string[] {
  return s
    .split(/[,;\s]+/)
    .map((m) => m.trim())
    .filter((m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m));
}

export async function sendTeamMessage(kind: MessageKind, _prev: MessageState, fd: FormData): Promise<MessageState> {
  const { userId, profile, email } = await requireActive();
  const c = await getContent();
  const subject = String(fd.get("subject") ?? "").trim().slice(0, 140);
  const body = String(fd.get("body") ?? "").trim();
  const page = String(fd.get("page") ?? "").trim().slice(0, 200);
  const sectionId = String(fd.get("section_id") ?? "").trim() || null;
  // "טלפון או מייל לחזרה" on the advertising form – kept inside the body so the inbox and the mail show it.
  const contact = String(fd.get("contact") ?? "").trim().slice(0, 160);
  if (!["bug", "question", "topic", "ad"].includes(kind)) return { error: c.get("widget.err.save") };
  if (!body && !subject) return { error: c.get("widget.err.empty") };
  if (body.length > 4000) return { error: c.get("widget.err.long") };
  const text = (contact ? `${body || subject}\n${c.get("widget.contact_line", { פרטים: contact })}` : body) || subject;

  const supabase = await createClient();
  const { error } = await supabase.from("team_messages").insert({ user_id: userId, kind, section_id: sectionId, subject, body: text, page });
  if (error) return { error: c.get("widget.err.save") };

  // Tell the team (best effort) – the member's address as reply-to.
  try {
    const admin = createAdminClient();
    const [{ data: admins }, section] = await Promise.all([
      admin.from("profiles").select("email").eq("role", "admin").eq("status", "active"),
      sectionId ? admin.from("forum_sections").select("name").eq("id", sectionId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    let emails = (admins ?? []).map((a) => a.email).filter(Boolean);
    const routeKey = MAIL_ROUTE[kind];
    if (routeKey) {
      const own = parseMails(c.get(routeKey));
      if (own.length) emails = own;
    }
    if (emails.length) {
      const built = teamMessageEmail(c, { kindLabel: c.get(`widget.kind.${kind}`), name: displayName(profile), subject, body: text, section: section.data?.name ?? "", page }, `${getSiteUrl()}/admin/inbox`);
      await sendEmailToMany(emails, built.subject, built.html, email);
    }
  } catch (e) {
    console.log("[messages] admin alert failed", e);
  }
  revalidatePath("/admin/inbox");
  return { error: null, sent: true };
}
