"use client";

import { useActionState, useState } from "react";
import { usePathname } from "next/navigation";
import { sendTeamMessage, type MessageState } from "@/app/(app)/messages/actions";
import { tx, type Copy } from "@/lib/copy";

const LABEL = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, fontWeight: 600, textAlign: "right", color: "#3A1530" } as const;

/**
 * The invitation to advertise, in the ad slot while no ad is active (the owner,
 * 17.12 + 20.12): a small quiet card – «יש לך משהו לפרסם?» – whose button opens a
 * short form instead of a mailto (which did nothing on machines without a mail
 * program). The form sends an "ad" message to the team inbox and to the address
 * in the content registry (ads.promo.mail); the address is also shown as a link.
 */
export function AdPromo({ place, copy }: { place: "side" | "bottom"; copy: Copy }) {
  const t = (k: string, vars?: Record<string, string>) => tx(copy, k, vars);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<MessageState, FormData>(sendTeamMessage.bind(null, "ad"), { error: null });
  const Tag = place === "side" ? "aside" : "div";
  const title = t("ads.promo.title").trim();
  const mail = t("ads.promo.mail").split(/[,;\s]+/).find((m) => m.includes("@")) ?? "";
  return (
    <Tag className={place === "side" ? "ad-side" : "ad-bottom"} data-testid={`ad-promo-${place}`} aria-label={t("ads.promo.text")}>
      <div className="ad-promo">
        {title && <span className="ad-promo-eyebrow">{title}</span>}
        <strong style={{ fontSize: 17, lineHeight: 1.3, color: "#3A1530" }}>{t("ads.promo.text")}</strong>
        {!open && (
          <button type="button" className="ad-promo-cta" onClick={() => setOpen(true)} aria-expanded={false}>
            {t("ads.promo.cta")}
          </button>
        )}
        {open &&
          (state.sent ? (
            <p role="status" className="flash flash-ok" style={{ margin: 0, fontSize: 14 }}>
              {t("ads.promo.form_sent")}
            </p>
          ) : (
            <form action={action} aria-label={t("ads.promo.form_title")} style={{ width: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
              <input type="hidden" name="page" value={pathname} />
              {state.error && (
                <p role="alert" className="flash flash-err" style={{ margin: 0, fontSize: 14 }}>
                  {state.error}
                </p>
              )}
              <label style={LABEL}>
                {t("ads.promo.form_body")}
                <textarea className="fld" name="body" rows={3} required placeholder={t("ads.promo.form_placeholder")} style={{ fontSize: 14 }} />
              </label>
              <label style={LABEL}>
                {t("ads.promo.form_contact")}
                <input className="fld fld-sm" name="contact" maxLength={160} />
              </label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                <button type="submit" className="btn-primary" disabled={pending} style={{ height: 40, fontSize: 14, padding: "0 16px" }}>
                  {pending ? t("ads.promo.form_sending") : t("ads.promo.form_send")}
                </button>
                <button type="button" className="btn-link" onClick={() => setOpen(false)} style={{ fontSize: 13 }}>
                  {t("ads.promo.form_close")}
                </button>
              </div>
            </form>
          ))}
        {mail && (
          <a href={`mailto:${mail}`} style={{ fontSize: 12, color: "#9A7F8C", textDecoration: "none" }}>
            {t("ads.promo.form_or_mail", { מייל: mail })}
          </a>
        )}
      </div>
    </Tag>
  );
}
