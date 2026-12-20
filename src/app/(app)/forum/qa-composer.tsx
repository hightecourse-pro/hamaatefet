"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { createQa, type ForumState } from "./actions";
import { SectionInfo } from "./composer";
import { RichEditor } from "@/components/rich-editor";
import { tx, type Copy } from "@/lib/copy";

const LABEL = { display: "flex", flexDirection: "column", gap: 6, fontSize: 15, fontWeight: 500 } as const;

/** A question copied from the team inbox (ניהול › פניות › «פרסום כשאלה ותשובה»). */
export interface QaPrefill {
  messageId: string;
  title: string;
  bodyHtml: string;
}

/**
 * The team's question-and-answer form (the owner, 16.12): the weekly question
 * (anonymised by the team as needed) with the expert's answer, published as one
 * thread the members discuss for a limited number of days.
 */
export function QaComposer({ section, info, defaultDays, prefill, copy, onCancel }: { section: { key: string; name: string }; info: { description: string; rulesTitle: string; rules: string[] }; defaultDays: number | null; prefill?: QaPrefill | null; copy: Copy; onCancel?: () => void }) {
  const t = (k: string, vars?: Record<string, string>) => tx(copy, k, vars);
  const editorLabels = { bold: copy["editor.bold"], italic: copy["editor.italic"], underline: copy["editor.underline"], list: copy["editor.list"], link: copy["editor.link"], linkPrompt: copy["editor.link_prompt"], emoji: copy["editor.emoji"], emojiPicker: copy["editor.emoji_picker"] };
  const router = useRouter();
  const [state, action, pending] = useActionState<ForumState, FormData>(async (prev, fd) => {
    const r = await createQa(prev, fd);
    if (r.ok && r.postId) router.push(`/forum/${r.postId}`);
    return r;
  }, { error: null });

  return (
    <section id="composer" data-testid="qa-composer" style={{ background: "#FFF4E8", border: "2px solid #F5D7BD", borderRadius: 22, padding: 20, display: "flex", flexDirection: "column", gap: 12, boxShadow: "6px 6px 0 #B5532F" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{t("forum.qa.title_in", { מדור: section.name })}</h2>
        {onCancel && (
          <button type="button" className="btn-link" onClick={onCancel} style={{ fontSize: 14 }}>
            {t("forum.composer.cancel")}
          </button>
        )}
      </div>
      <p style={{ margin: 0, fontSize: 15, color: "#5A3348" }}>{t("forum.qa.intro")}</p>
      {prefill && (
        <p role="note" className="flash flash-ok" style={{ margin: 0 }}>
          {t("forum.qa.from_inbox")}
        </p>
      )}
      <SectionInfo description={info.description} rulesTitle={info.rulesTitle} rules={info.rules} />
      {state.ok && (
        <p role="status" className="flash flash-ok" style={{ margin: 0 }}>
          {t("forum.qa.published")}
        </p>
      )}
      {state.error && (
        <p role="alert" className="flash flash-err" style={{ margin: 0 }}>
          {state.error}
        </p>
      )}
      <form action={action} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <input type="hidden" name="section" value={section.key} />
        {prefill && <input type="hidden" name="message_id" value={prefill.messageId} />}
        <label style={LABEL}>
          {t("forum.composer.post_title")}
          <input className="fld" name="title" type="text" defaultValue={prefill?.title ?? ""} placeholder={t("forum.composer.post_title_placeholder")} maxLength={140} required style={{ height: 50 }} />
        </label>
        <div style={LABEL}>
          {t("forum.qa.question_field")}
          <RichEditor name="question" initialHtml={prefill?.bodyHtml ?? ""} placeholder={t("forum.composer.body_placeholder")} minHeight={100} labels={editorLabels} />
        </div>
        <div style={LABEL}>
          {t("forum.qa.answer_field")}
          <RichEditor name="answer" placeholder={t("forum.composer.body_placeholder")} minHeight={140} labels={editorLabels} />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <label style={{ ...LABEL, flex: "2 1 220px" }}>
            {t("forum.qa.answer_by")}
            <input className="fld" name="answer_by" type="text" maxLength={60} defaultValue={t("forum.qa.answer_by_default")} style={{ height: 50 }} />
          </label>
          <label style={{ ...LABEL, flex: "1 1 160px" }}>
            {t("forum.qa.days")}
            <input className="fld" name="days" type="number" min={1} max={365} defaultValue={defaultDays ?? ""} style={{ height: 50 }} />
          </label>
        </div>
        <div>
          <button type="submit" className="btn-primary" disabled={pending} style={{ height: 48, padding: "0 24px" }}>
            {pending ? t("forum.composer.busy") : t("forum.qa.publish")}
          </button>
        </div>
      </form>
    </section>
  );
}
