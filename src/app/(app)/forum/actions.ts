"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActive } from "@/lib/auth";
import { sanitizeRich, isRichEmpty, richToText } from "@/lib/rich-text";
import { getContent } from "@/lib/content";
import { listEmojiReactions, emptyReactions } from "@/lib/emoji";

export interface ForumState {
  error: string | null;
  ok?: boolean;
  /** The new thread, so the composer can send her there. */
  postId?: string;
}

/** When a thread opened now stops taking comments – by the section's discussion window (null = never). */
function closesAt(days: number | null | undefined): string | null {
  return days && days > 0 ? new Date(Date.now() + days * 24 * 3600 * 1000).toISOString() : null;
}

/**
 * Opens a thread. The team may post in every section; a member only in a
 * section whose post_mode is "members" (the owner, 2/11). RLS enforces the same.
 * A section with a discussion window gives the thread its closing time.
 */
export async function createPost(_prev: ForumState, fd: FormData): Promise<ForumState> {
  const { userId, profile } = await requireActive();
  const c = await getContent();
  const section = String(fd.get("section") ?? "");
  const title = String(fd.get("title") ?? "").trim();
  const body = sanitizeRich(String(fd.get("body") ?? ""));
  const imagePath = String(fd.get("image_path") ?? "").trim() || null;
  if (!title) return { error: c.get("forum.err.title") };
  if (isRichEmpty(body)) return { error: c.get("forum.err.body") };
  if (title.length > 140) return { error: c.get("forum.err.title_long") };
  if (richToText(body).length > 20000) return { error: c.get("forum.err.body_long") };

  const [key, helpKind] = section.split(":");
  const supabase = await createClient();
  const { data: sec } = await supabase.from("forum_sections").select("id, post_mode, discussion_days").eq("key", key).maybeSingle();
  if (!sec) return { error: c.get("forum.err.section") };
  if (profile.role !== "admin" && sec.post_mode !== "members") return { error: c.get("forum.err.section_closed") };
  if (imagePath && !imagePath.startsWith(`${userId}/`)) return { error: c.get("forum.err.image") };

  const { data: created, error } = await supabase
    .from("posts")
    .insert({
      section_id: sec.id,
      author_id: userId,
      title,
      body,
      image_path: imagePath,
      help_kind: key === "help" && (helpKind === "asking" || helpKind === "offering") ? helpKind : null,
      closes_at: closesAt(sec.discussion_days),
    })
    .select("id")
    .single();
  if (error) return { error: c.get("forum.err.publish") };
  revalidatePath("/forum");
  revalidatePath("/admin/forum");
  return { error: null, ok: true, postId: created.id };
}

/**
 * The team's question-and-answer (the owner, 16.12): the weekly question with
 * the expert's answer, published as one thread the members discuss until it
 * closes (days from now; empty = the section's window). When the question came
 * from the team inbox, that message is marked handled.
 */
export async function createQa(_prev: ForumState, fd: FormData): Promise<ForumState> {
  const { userId, profile } = await requireActive();
  const c = await getContent();
  if (profile.role !== "admin") return { error: c.get("forum.err.team_only") };
  const key = String(fd.get("section") ?? "").trim();
  const title = String(fd.get("title") ?? "").trim();
  const body = sanitizeRich(String(fd.get("question") ?? ""));
  const answer = sanitizeRich(String(fd.get("answer") ?? ""));
  const answer_by = String(fd.get("answer_by") ?? "").trim().slice(0, 60);
  const days = Math.floor(Number(fd.get("days") ?? 0) || 0);
  const messageId = String(fd.get("message_id") ?? "").trim() || null;
  if (!title) return { error: c.get("forum.err.title") };
  if (title.length > 140) return { error: c.get("forum.err.title_long") };
  if (isRichEmpty(body)) return { error: c.get("forum.err.body") };
  if (isRichEmpty(answer)) return { error: c.get("forum.err.answer") };
  if (richToText(body).length > 20000 || richToText(answer).length > 20000) return { error: c.get("forum.err.body_long") };

  const supabase = await createClient();
  const { data: sec } = await supabase.from("forum_sections").select("id, discussion_days").eq("key", key).maybeSingle();
  if (!sec) return { error: c.get("forum.err.section") };
  const { data: created, error } = await supabase
    .from("posts")
    .insert({ section_id: sec.id, author_id: userId, title, body, answer, answer_by, kind: "qa", closes_at: closesAt(days > 0 ? Math.min(days, 365) : sec.discussion_days) })
    .select("id")
    .single();
  if (error) return { error: c.get("forum.err.publish") };
  if (messageId) {
    try {
      await createAdminClient().from("team_messages").update({ status: "handled", handled_at: new Date().toISOString(), handled_by: userId }).eq("id", messageId).eq("status", "new");
    } catch (e) {
      console.log("[forum] inbox message not marked", e);
    }
  }
  revalidatePath("/forum");
  revalidatePath("/admin/forum");
  revalidatePath("/admin/inbox");
  return { error: null, ok: true, postId: created.id };
}

/**
 * One icon on the emoji of the week (the team, 22.12): slot 1–4 sets or replaces her
 * reaction, 0 takes it back. Returns the week's fresh counts so the card updates in place.
 */
export async function reactEmoji(weekId: string, slot: number): Promise<{ error: string | null; counts?: number[]; mine?: number | null }> {
  await requireActive();
  const supabase = await createClient();
  const bad = !/^[0-9a-f-]{36}$/i.test(weekId) || !Number.isInteger(slot) || slot < 0 || slot > 4;
  const { error } = bad ? { error: new Error("bad input") } : await supabase.rpc("react_emoji", { wid: weekId, s: slot });
  if (error) return { error: (await getContent()).get("emoji.react.err") };
  const r = (await listEmojiReactions(supabase, [weekId]))[weekId] ?? emptyReactions();
  revalidatePath("/forum");
  return { error: null, counts: r.counts, mine: r.mine };
}

export async function toggleLike(postId: string): Promise<{ error: string | null }> {
  const { userId } = await requireActive();
  const supabase = await createClient();
  const { data: existing } = await supabase.from("post_likes").select("post_id").eq("post_id", postId).eq("user_id", userId).maybeSingle();
  const { error } = existing
    ? await supabase.from("post_likes").delete().eq("post_id", postId).eq("user_id", userId)
    : await supabase.from("post_likes").insert({ post_id: postId, user_id: userId });
  if (error) return { error: (await getContent()).get("forum.err.like") };
  revalidatePath("/forum");
  revalidatePath(`/forum/${postId}`);
  return { error: null };
}

/**
 * Everyone active may comment – rich text and emoji welcome. `replyTo` quotes
 * one comment of the same thread (WhatsApp style). A closed thread takes
 * comments from the team only (RLS says the same).
 */
export async function addComment(postId: string, bodyHtml: string, replyTo?: string | null): Promise<{ error: string | null }> {
  const { userId, profile } = await requireActive();
  const c = await getContent();
  const body = sanitizeRich(bodyHtml);
  if (isRichEmpty(body)) return { error: c.get("forum.err.comment_empty") };
  if (richToText(body).length > 4000) return { error: c.get("forum.err.comment_long") };
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("closes_at").eq("id", postId).maybeSingle();
  if (post?.closes_at && profile.role !== "admin" && new Date(post.closes_at).getTime() <= Date.now()) return { error: c.get("forum.err.closed") };
  let reply_to: string | null = null;
  if (replyTo) {
    const { data: parent } = await supabase.from("comments").select("id").eq("id", replyTo).eq("post_id", postId).maybeSingle();
    reply_to = parent?.id ?? null;
  }
  const { error } = await supabase.from("comments").insert({ post_id: postId, author_id: userId, body, reply_to });
  if (error) return { error: c.get("forum.err.comment_save") };
  revalidatePath("/forum");
  revalidatePath(`/forum/${postId}`);
  return { error: null };
}

/** Her own thread – or any thread, for the team (RLS: author or admin). */
export async function deletePost(postId: string): Promise<{ error: string | null }> {
  await requireActive();
  const supabase = await createClient();
  const { error, count } = await supabase.from("posts").delete({ count: "exact" }).eq("id", postId);
  if (error || !count) return { error: (await getContent()).get("forum.err.delete") };
  revalidatePath("/forum");
  revalidatePath("/admin/forum");
  return { error: null };
}

/** Her own comment – or any comment, for the team (RLS: author or admin). */
export async function deleteComment(commentId: string, postId: string): Promise<{ error: string | null }> {
  await requireActive();
  const supabase = await createClient();
  const { error, count } = await supabase.from("comments").delete({ count: "exact" }).eq("id", commentId);
  if (error || !count) return { error: (await getContent()).get("forum.err.delete") };
  revalidatePath("/forum");
  revalidatePath(`/forum/${postId}`);
  return { error: null };
}
