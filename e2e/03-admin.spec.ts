import { test, expect } from "@playwright/test";
import { STATE, account } from "./helpers";
import { serviceClient } from "./db";

test.use({ storageState: STATE.admin });

test.describe("admin", () => {
  test("members: list, filters, approve a pending member, export", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "משתתפות" })).toBeVisible();
    await expect(page.getByText("ממתינות לאישור").first()).toBeVisible();
    await page.goto("/admin?status=pending");
    const row = page.locator("tr", { hasText: account("pending").email });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "אישור" }).click();
    await expect(row.getByText("אושרה")).toBeVisible();
    await page.goto(`/admin?q=${encodeURIComponent(account("pending").email)}`);
    await expect(page.locator("tr", { hasText: account("pending").email }).getByText("פעילה")).toBeVisible();

    const r = await page.request.get("/admin/export/members");
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("text/csv");
    expect((await r.text()).startsWith("﻿")).toBe(true);
  });

  test("member page: edit details", async ({ page }) => {
    await page.goto(`/admin?q=${encodeURIComponent(account("guest").email)}`);
    await page.locator("tr", { hasText: account("guest").email }).getByRole("link", { name: "עריכה" }).click();
    await expect(page).toHaveURL(/\/admin\/members\//);
    await page.fill('[name="phone"]', "050-9999999");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByRole("status")).toContainText("נשמר");
  });

  test("forum: the team opens a rich discussion, edits a section, deletes any thread", async ({ page, browser }) => {
    await page.goto("/forum?section=content");
    await page.getByRole("button", { name: "דיון חדש" }).click();
    const composer = page.locator("#composer");
    await expect(composer).toBeVisible();
    await composer.locator('input[name="title"]').fill("QA דיון של הצוות");
    const editor = composer.locator('[data-rich-editor="body"]');
    await editor.click();
    await composer.getByRole("button", { name: "מודגש" }).click();
    await page.keyboard.type("טקסט מודגש");
    await composer.getByRole("button", { name: "מודגש" }).click();
    await page.keyboard.type(" ורגיל ");
    await composer.getByRole("button", { name: "אימוג׳י" }).click();
    await composer.getByRole("dialog", { name: "בחירת אימוג׳י" }).getByRole("button", { name: "💜" }).click();
    await composer.getByRole("button", { name: "שולחת לפורום" }).click();
    await expect(page).toHaveURL(/\/forum\/[0-9a-f-]+/);
    await expect(page.getByRole("heading", { name: "QA דיון של הצוות", level: 1 })).toBeVisible();
    await expect(page.locator("article b, article strong", { hasText: "טקסט מודגש" })).toBeVisible();
    await expect(page.getByText(/💜/)).toBeVisible();
    await expect(page.getByRole("button", { name: "הצמדה" })).toBeVisible();

    await page.goto("/admin/forum");
    await expect(page.getByRole("heading", { name: "מדורים" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "הדיונים" })).toBeVisible();
    await expect(page.getByText("QA דיון של הצוות")).toBeVisible();

    // Section editing: rename + the ask button, seen in the forum, then restored.
    const talk = page.locator('[data-testid="section-row"]', { hasText: "דיונים קבוצתיים" });
    await talk.getByRole("button", { name: "עריכה" }).click();
    await talk.getByRole("radio", { name: /שואלות את הצוות/ }).check();
    await talk.locator('input[name="action_label"]').fill("QA שאלה לרוחמה");
    await talk.locator('input[name="action_field1"]').fill("QA בקצרה");
    await talk.locator('input[name="discussion_days"]').fill("7");
    await talk.locator('input[name="description"]').fill("QA פירוט חדש");
    await talk.locator('textarea[name="rules"]').fill("QA כלל ראשון של המדור\nQA כלל שני");
    await talk.getByRole("button", { name: "שמירה" }).click();
    await expect(talk.getByRole("status")).toContainText("נשמר");
    await page.goto("/forum?section=talk");
    await expect(page.getByText("QA פירוט חדש")).toBeVisible();
    // The section's own house rules replace the general ones in the fold.
    await page.getByText("כללי הבית בדיונים קבוצתיים").click();
    await expect(page.getByText("QA כלל שני")).toBeVisible();
    // In a section of questions the team's only button is «שאלה ותשובה» (a plain thread there confused the team – the owner, 20.12); a member sees the section's one button – here the question.
    await expect(page.getByRole("button", { name: "דיון חדש" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "שאלה ותשובה" })).toBeVisible();
    const memberCtx = await browser.newContext({ storageState: STATE.member });
    const member = await memberCtx.newPage();
    await member.goto("/forum?section=talk");
    await expect(member.getByRole("button", { name: "דיון חדש" })).toHaveCount(0);
    await expect(member.getByRole("button", { name: "בקשה לנושא" })).toHaveCount(0);
    await member.getByRole("button", { name: "QA שאלה לרוחמה" }).click();
    await expect(member.getByText("QA בקצרה")).toBeVisible();
    await expect(member.getByTestId("composer-section-info")).toContainText("QA כלל שני");
    await member.fill('input[name="subject"]', "QA שאלה");
    await member.fill('textarea[name="body"]', "מתי המפגש הבא?");
    await member.getByRole("button", { name: "שולחת", exact: true }).click();
    await expect(member.getByRole("status")).toContainText("השאלה נשלחה");

    // The team publishes that question as Q&A: from the inbox straight into the section's form, with the expert's answer.
    await page.goto("/admin/inbox");
    const inboxCard = page.locator("article", { hasText: "QA שאלה" }).first();
    const qaHref = await inboxCard.getByRole("link", { name: "פרסום כשאלה ותשובה" }).getAttribute("href");
    expect(qaHref).toMatch(/^\/forum\?section=talk&qa=[0-9a-f-]{36}$/);
    await page.goto(qaHref!);
    const qa = page.getByTestId("qa-composer");
    await expect(qa.getByRole("heading", { name: "שאלה ותשובה בדיונים קבוצתיים" })).toBeVisible();
    await expect(qa.locator('input[name="title"]')).toHaveValue("QA שאלה");
    await expect(qa.locator('[data-rich-editor="question"]')).toContainText("מתי המפגש הבא?");
    await expect(qa.locator('input[name="days"]')).toHaveValue("7");
    await qa.locator('[data-rich-editor="answer"]').click();
    await page.keyboard.type("QA התשובה של המומחית");
    await qa.locator('input[name="answer_by"]').fill("רוחמה");
    await qa.getByRole("button", { name: "מפרסמת" }).click();
    await expect(page).toHaveURL(/\/forum\/[0-9a-f-]+/);
    const qaUrl = page.url();
    await expect(page.getByRole("heading", { name: "QA שאלה", level: 1 })).toBeVisible();
    await expect(page.getByTestId("qa-question")).toContainText("אתן שאלתן");
    await expect(page.getByTestId("qa-question")).toContainText("מתי המפגש הבא?");
    await expect(page.getByTestId("qa-answer")).toContainText("ורוחמה עונה:");
    // A Q&A never says who posted it – it is always the team (the owner, 20.12); its avatar is the team's mark, not a question mark (21.12).
    await expect(page.locator("article").first()).not.toContainText("מנהלת בדיקה");
    await expect(page.locator("article").first().getByTestId("team-mark")).toBeVisible();
    await expect(page.getByTestId("qa-answer")).toContainText("QA התשובה של המומחית");
    await expect(page.getByText(/אפשר להגיב עד/)).toBeVisible();
    await expect(page.getByTestId("thread-views")).toContainText("0 צפו");
    // The inbox message is handled by the publication.
    await page.goto("/admin/inbox?status=handled");
    await expect(page.locator("article", { hasText: "QA שאלה" }).first()).toBeVisible();
    // The member sees the Q&A in the list and discusses it; the team sees that she entered.
    await member.goto("/forum?section=talk");
    const qaRow = member.locator("a.trow", { hasText: "QA שאלה" });
    await expect(qaRow).toContainText("שאלה ותשובה");
    await expect(qaRow.getByTestId("thread-views")).toHaveCount(0);
    await member.goto(qaUrl);
    await expect(member.getByTestId("qa-answer")).toContainText("רוחמה עונה");
    await expect(member.getByRole("button", { name: "שולחת", exact: true })).toBeVisible();
    await page.goto(qaUrl);
    await expect(page.getByTestId("thread-views")).toContainText("1 צפו");
    // Counted again only when she comes back after a new comment (the team, 22.12): a plain return stays 1; after the team's reply it is 2.
    await member.goto(qaUrl);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("thread-views")).toContainText("1 צפו");
    // The editor is a client component: on the slow staging it may not be live yet right after a reload, so the reply is retried until it
    // lands in the comments list (the typed text alone, still in the editor, is not the posted comment).
    const posted = page.getByRole("region", { name: "התגובות" }).getByText("QA תגובה של הצוות").first();
    await expect(async () => {
      await page.locator('[data-rich-editor="comment"]').click();
      await page.keyboard.type("QA תגובה של הצוות");
      await page.getByRole("button", { name: "שולחת", exact: true }).click();
      await expect(posted).toBeVisible({ timeout: 12000 });
    }).toPass({ timeout: 60000 });
    await member.goto(qaUrl);
    await expect(member.getByRole("region", { name: "התגובות" }).getByText("QA תגובה של הצוות").first()).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("thread-views")).toContainText("2 צפו");
    // Seven days later (the window set on the database): closed for the members, still open for the team.
    const db = await serviceClient();
    const { error: closeErr } = await db.from("posts").update({ closes_at: new Date(Date.now() - 60_000).toISOString() }).eq("title", "QA שאלה").eq("kind", "qa");
    expect(closeErr).toBeNull();
    await member.goto(qaUrl);
    await expect(member.getByTestId("closed-note")).toBeVisible();
    await expect(member.getByRole("button", { name: "שולחת", exact: true })).toHaveCount(0);
    await expect(member.getByRole("button", { name: "השיבי" })).toHaveCount(0);
    await member.goto("/forum?section=talk");
    await expect(member.locator("a.trow", { hasText: "QA שאלה" })).toContainText("הדיון נסגר");
    await page.goto(qaUrl);
    await expect(page.getByText("הדיון נסגר")).toBeVisible();
    await expect(page.getByRole("button", { name: "שולחת", exact: true })).toBeVisible();
    await memberCtx.close();

    await page.goto("/admin/forum");
    await expect(page.locator('[data-testid="thread-row"]', { hasText: "QA שאלה" })).toContainText("שאלה ותשובה");
    await page.getByRole("button", { name: "+ מדור חדש" }).click();
    await page.locator('form [name="name"]').last().fill("QA מדור");
    await page.getByRole("button", { name: "הוספה" }).click();
    await expect(page.getByText("המדור נוסף.")).toBeVisible();

    // The team deletes any thread – here a member's (seeded) one.
    const row = page.locator('[data-testid="thread-row"]', { hasText: "QA דיון פתוח" });
    await expect(row).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await row.getByRole("button", { name: "מחיקה" }).click();
    await expect(page.locator('[data-testid="thread-row"]', { hasText: "QA דיון פתוח" })).toHaveCount(0);
  });

  test("forum: a section's own wording for its one button, and a proposal section with its own field labels", async ({ page, browser }) => {
    await page.goto("/admin/forum");
    const help = page.locator('[data-testid="section-row"]', { hasText: "עזרה הדדית" });
    await help.getByRole("button", { name: "עריכה" }).click();
    await help.locator('input[name="action_label"]').fill("QA אני רוצה לשאול…");
    await help.locator('input[name="action_title"]').fill("QA ספרי לנו מה קורה");
    await help.locator('input[name="action_submit"]').fill("QA שולחת לחברות");
    await help.getByRole("button", { name: "שמירה" }).click();
    await expect(help.getByRole("status")).toContainText("נשמר");
    await expect(help.getByText("«QA אני רוצה לשאול…»")).toBeVisible();

    const content = page.locator('[data-testid="section-row"]', { hasText: "תכנים" });
    await content.getByRole("button", { name: "עריכה" }).click();
    await content.getByRole("radio", { name: /שולחות הצעה או בקשה לצוות/ }).check();
    await content.locator('input[name="action_label"]').fill("QA הצעה למדור חדש");
    await content.locator('input[name="action_field1"]').fill("QA שם המדור");
    await content.locator('input[name="action_field2"]').fill("QA מה יהיה בו");
    await content.getByRole("button", { name: "שמירה" }).click();
    await expect(content.getByRole("status")).toContainText("נשמר");

    const memberCtx = await browser.newContext({ storageState: STATE.member });
    const member = await memberCtx.newPage();
    await member.goto("/forum?section=help");
    await expect(member.getByRole("button", { name: "דיון חדש" })).toHaveCount(0);
    await member.getByRole("button", { name: "QA אני רוצה לשאול…" }).click();
    await expect(member.locator("#composer").getByRole("heading", { name: "QA ספרי לנו מה קורה" })).toBeVisible();
    await expect(member.locator("#composer").getByRole("button", { name: "QA שולחת לחברות" })).toBeVisible();
    await member.goto("/forum?section=content");
    await expect(member.getByRole("button", { name: "בקשה לנושא" })).toHaveCount(0);
    await member.getByRole("button", { name: "QA הצעה למדור חדש" }).click();
    await expect(member.getByText("QA שם המדור")).toBeVisible();
    await expect(member.getByText("QA מה יהיה בו")).toBeVisible();
    await member.goto("/forum");
    await expect(member.getByRole("button", { name: "QA אני רוצה לשאול…" })).toHaveCount(0);
    await expect(member.getByRole("button", { name: "QA הצעה למדור חדש" })).toHaveCount(0);
    await memberCtx.close();

    await page.goto("/admin/forum");
    const again = page.locator('[data-testid="section-row"]', { hasText: "עזרה הדדית" });
    await again.getByRole("button", { name: "עריכה" }).click();
    await again.locator('input[name="action_label"]').fill("");
    await again.locator('input[name="action_title"]').fill("");
    await again.locator('input[name="action_submit"]').fill("");
    await again.getByRole("button", { name: "שמירה" }).click();
    await expect(again.getByRole("status")).toContainText("נשמר");
  });

  test("emoji of the week: add one, see it first beside the forum, edit it, delete it", async ({ page, browser }) => {
    await page.goto("/admin/emoji");
    await expect(page.getByRole("heading", { name: "אִימוּגִ'י", level: 1 })).toBeVisible();
    const form = page.getByTestId("emoji-new-form");
    await form.locator('input[name="symbol"]').fill("🎈");
    await form.locator('input[name="name"]').fill("QA בלון");
    await form.locator('input[name="description"]').fill("QA עולה למעלה");
    await form.locator('textarea[name="poem"]').fill("QA שורה של בלון");
    await form.locator('input[name="song_title"]').fill("QA שיר הבלון");
    await form.locator('input[name="song_url"]').fill("https://example.com/qa-balloon");
    // The picture and the song file go straight from the browser into the bucket (27.12).
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await form.locator('input[name="image"]').setInputFiles({ name: "qa-balloon.png", mimeType: "image/png", buffer: png });
    await form.locator('input[name="song"]').setInputFiles({ name: "qa-balloon.mp3", mimeType: "audio/mpeg", buffer: Buffer.alloc(4096, 7) });
    await form.getByRole("button", { name: "הוספה" }).click();
    await expect(form.getByRole("status")).toContainText("האימוג׳י נוסף", { timeout: 20000 });
    const row = page.locator('[data-testid="emoji-row"]', { hasText: "QA בלון" });
    await expect(row).toBeVisible();
    await expect(row).toContainText("השבוע");
    await expect(row).toContainText("קובץ שיר");

    const memberCtx = await browser.newContext({ storageState: STATE.member });
    const member = await memberCtx.newPage();
    await member.goto("/forum");
    const side = member.getByTestId("emoji-side");
    await expect(side.getByTestId("emoji-name")).toHaveText("QA בלון");
    await expect(side.getByText("QA עולה למעלה")).toBeVisible();
    await expect(side.getByRole("link", { name: /QA שיר הבלון/ })).toHaveAttribute("href", "https://example.com/qa-balloon");
    await expect(side.getByTestId("emoji-song")).toHaveAttribute("src", /\/object\/public\/emoji\/[0-9a-f-]{36}\.mp3$/);
    await expect(side.locator('img[src*="/object/public/emoji/"]')).toHaveAttribute("src", /\.png$/);
    await expect(side.getByText(/^1 מתוך \d+$/)).toBeVisible();
    // Her icon reaction reaches the team's list (the team, 22.12) – once the server has answered her click.
    const saved = member.waitForResponse((r) => r.request().method() === "POST" && /\/forum(\?|$)/.test(r.url()) && r.ok());
    await side.getByTestId("emoji-react-2").click();
    await expect(side.getByTestId("emoji-react-2")).toHaveAttribute("aria-pressed", "true");
    await saved;
    await page.reload();
    await expect(row.getByTestId("emoji-reactions")).toHaveText("1 הגיבה · 1");
    await expect(row.getByTestId("emoji-reactions").locator("img")).toHaveAttribute("src", "/reactions/1f610.svg");

    await row.getByRole("button", { name: "עריכה" }).click();
    const edit = row.getByTestId("emoji-edit-form");
    await edit.locator('input[name="name"]').fill("QA בלון אדום");
    await edit.getByRole("button", { name: "שמירה" }).click();
    await expect(page.locator('[data-testid="emoji-row"]', { hasText: "QA בלון אדום" })).toBeVisible();
    await member.reload();
    await expect(side.getByTestId("emoji-name")).toHaveText("QA בלון אדום");

    page.once("dialog", (d) => d.accept());
    await page.locator('[data-testid="emoji-row"]', { hasText: "QA בלון אדום" }).getByRole("button", { name: "מחיקה" }).click();
    await expect(page.locator('[data-testid="emoji-row"]', { hasText: "QA בלון אדום" })).toHaveCount(0);
    await member.reload();
    await expect(side.getByTestId("emoji-name")).toHaveText("QA פרח השבוע");
    await memberCtx.close();
  });

  test("members' list: the team opens the cheques to everyone and closes them again", async ({ page, browser }) => {
    await page.goto("/admin");
    const card = page.getByTestId("members-list-card");
    const sw = card.getByRole("checkbox");
    await expect(sw).not.toBeChecked();
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), sw.check()]);

    const guestCtx = await browser.newContext({ storageState: STATE.guest });
    const guest = await guestCtx.newPage();
    await guest.goto("/members");
    const row = guest.locator('[data-testid="member-row"]', { hasText: "חברה בדיקה" });
    await expect(row.getByTestId("member-cheques")).toContainText("המיליונים שלה · 1");

    await page.reload();
    await expect(card.getByRole("checkbox")).toBeChecked();
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), card.getByRole("checkbox").uncheck()]);
    await guest.reload();
    await expect(row.getByTestId("member-cheques")).toHaveCount(0);
    // The team itself always sees them.
    await page.goto("/members");
    await expect(page.locator('[data-testid="member-row"]', { hasText: "חברה בדיקה" }).getByTestId("member-cheques")).toContainText("המיליונים שלה · 1");
    await guestCtx.close();
  });

  test("forum: the daily digest card – switch, last run, a sample to me", async ({ page }) => {
    await page.goto("/admin/forum");
    const card = page.getByTestId("digest-card");
    await expect(card.getByRole("heading", { name: "הסיכום היומי במייל" })).toBeVisible();
    await expect(card.getByText("12:30").first()).toBeVisible();
    const sw = card.getByRole("checkbox", { name: "הסיכום היומי פעיל" });
    await expect(sw).toBeChecked();
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), sw.uncheck()]);
    await page.reload();
    await expect(card.getByRole("checkbox", { name: "הסיכום היומי פעיל" })).not.toBeChecked();
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), card.getByRole("checkbox", { name: "הסיכום היומי פעיל" }).check()]);
    await page.reload();
    await expect(card.getByRole("checkbox", { name: "הסיכום היומי פעיל" })).toBeChecked();
    // On staging the admin address is outside the allowlist, so the sample is blocked; the button still reports honestly.
    await card.getByRole("button", { name: /שליחת דוגמה אליי/ }).click();
    await expect(card.getByText(/^(נשלחה דוגמה|לא נשלח)/)).toBeVisible({ timeout: 20_000 });
  });

  test("ads: upload one, see it in the list, hide it, delete it", async ({ page }) => {
    await page.goto("/admin/ads");
    await expect(page.getByRole("heading", { name: "פרסומות", exact: true })).toBeVisible();
    await expect(page.getByText("300 פיקסלים").first()).toBeVisible();
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await page.locator('input[name="name"]').fill("QA פרסומת 2");
    await page.locator('input[name="image"]').setInputFiles({ name: "qa2.png", mimeType: "image/png", buffer: png });
    await page.locator('input[name="link_url"]').fill("https://example.com/qa2");
    await page.getByRole("button", { name: "העלאה" }).click();
    await expect(page.getByRole("status")).toContainText("הפרסומת הועלתה");
    const row = page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת 2" });
    await expect(row).toBeVisible();
    await expect(row.getByRole("img", { name: "QA פרסומת 2" })).toBeVisible();
    await expect(row.getByText("0 לחיצות")).toBeVisible();
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), row.getByRole("checkbox", { name: "מוצגת לחברות" }).uncheck()]);
    await page.reload();
    await expect(page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת 2" }).getByRole("checkbox", { name: "מוצגת לחברות" })).not.toBeChecked();
    page.once("dialog", (d) => d.accept());
    await page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת 2" }).getByRole("button", { name: "מחיקה" }).click();
    await expect(page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת 2" })).toHaveCount(0);
    // The seed's own ad is still there, still active.
    await expect(page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת" }).first()).toBeVisible();
  });

  test("ad promo: with no active ad the members see «יש לך משהו לפרסם?», the toggle hides it", async ({ page }) => {
    const posted = () => page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
    const seededAd = () => page.locator('[data-testid="ad-row"]', { hasText: "QA פרסומת" }).first().getByRole("checkbox", { name: "מוצגת לחברות" });
    await page.goto("/admin/ads");
    await Promise.all([posted(), seededAd().uncheck()]);

    await page.goto("/home");
    const promo = page.getByTestId("ad-promo-side");
    await expect(promo).toBeVisible();
    await expect(promo.getByText("פינת הפרסום")).toBeVisible();
    await expect(promo.getByText("יש לך משהו לפרסם?")).toBeVisible();
    await expect(promo.getByRole("link", { name: /chadofun@gmail\.com/ })).toHaveAttribute("href", /^mailto:chadofun@gmail\.com/);
    await expect(page.getByTestId("ad-side")).toHaveCount(0);
    await expect(page.getByTestId("ad-promo-bottom")).toBeHidden();
    // The button opens a short form (a mailto did nothing on machines without a mail program – the owner, 20.12).
    await promo.getByRole("button", { name: "דברי איתנו להצעת מחיר" }).click();
    await promo.locator('textarea[name="body"]').fill("QA רוצה לפרסם סדנה");
    await promo.locator('input[name="contact"]').fill("050-1234567");
    await promo.getByRole("button", { name: "שולחת", exact: true }).click();
    await expect(promo.getByRole("status")).toContainText("קיבלנו");
    await page.goto("/admin/inbox?status=new&kind=ad");
    const inquiry = page.locator("article", { hasText: "QA רוצה לפרסם סדנה" }).first();
    await expect(inquiry).toContainText("פנייה לפרסום");
    await expect(inquiry).toContainText("ליצירת קשר: 050-1234567");

    await page.goto("/admin/ads");
    await Promise.all([posted(), page.getByTestId("ads-promo-card").getByRole("checkbox").uncheck()]);
    await page.goto("/home");
    await expect(page.getByTestId("ad-promo-side")).toHaveCount(0);
    await expect(page.getByTestId("ad-side")).toHaveCount(0);

    // Back to the seeded state: promo on, the QA ad shown.
    await page.goto("/admin/ads");
    await Promise.all([posted(), page.getByTestId("ads-promo-card").getByRole("checkbox").check()]);
    await Promise.all([posted(), seededAd().check()]);
    await page.goto("/home");
    await expect(page.getByTestId("ad-side").getByRole("img", { name: "QA פרסומת" })).toBeVisible();
    await expect(page.getByTestId("ad-promo-side")).toHaveCount(0);
  });

  test("inbox: the team sees the requests, marks one handled, filters", async ({ page }) => {
    await page.goto("/admin/inbox");
    await expect(page.getByRole("heading", { name: "פניות" })).toBeVisible();
    // "QA תקלה" comes from the member spec's floating-button test; "QA שאלה" from the forum test above (handled there by its publication as Q&A).
    const card = page.locator("article", { hasText: "QA תקלה" }).first();
    await expect(card).toBeVisible();
    await expect(card.getByText("דיווח על תקלה")).toBeVisible();
    await card.getByRole("button", { name: "סימון כטופל" }).click();
    await expect(card.getByText(/טופל/)).toBeVisible();
    await page.goto("/admin/inbox?status=handled");
    await expect(page.locator("article", { hasText: "QA תקלה" })).toBeVisible();
    await expect(page.locator("article", { hasText: "QA שאלה" }).first()).toContainText("שאלה לצוות");
    await page.goto("/admin/inbox?status=new&kind=topic");
    await expect(page.locator("article").first()).toContainText("בקשה לנושא");
  });

  test("millionaire: proposals table", async ({ page }) => {
    await page.goto("/admin/millionaire");
    await expect(page.getByRole("heading", { name: /המיליונרית/ })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "מציעה" })).toBeVisible();
  });

  test("birthday: calendar of 12 months + edit", async ({ page }) => {
    await page.goto("/admin/birthday");
    await expect(page.getByRole("heading", { name: /לוח השנה/ })).toBeVisible();
    for (const m of ["תשרי", "חשון", "אלול"]) await expect(page.getByText(new RegExp(`^${m}`)).first()).toBeVisible();
    await page.getByRole("link", { name: "עריכת מסיבת טבת" }).click();
    await expect(page.getByRole("heading", { name: /מסיבת טבת/ })).toBeVisible();
    await page.fill('[name="topic"]', "QA נושא");
    const creating = await page.getByRole("button", { name: "יצירת המסיבה" }).isVisible();
    await page.getByRole("button", { name: creating ? "יצירת המסיבה" : "שמירה" }).click();
    if (creating) {
      await expect(page).toHaveURL(/\/admin\/birthday$/);
      await expect(page.getByText("נושא: QA נושא")).toBeVisible();
    } else {
      await expect(page.getByRole("status")).toContainText("נשמר");
    }
  });

  test("events: create a general event and see its registrants page", async ({ page }) => {
    await page.goto("/admin/events");
    await expect(page.getByRole("heading", { name: "מפגשים והרשמות" })).toBeVisible();
    await page.getByRole("link", { name: "+ מפגש חדש" }).click();
    await page.fill('[name="title"]', "QA מפגש בדיקה");
    await page.fill('[name="event_date"]', "2027-01-20");
    await page.fill('[name="location"]', "QA מקום");
    await page.getByRole("button", { name: "יצירת המפגש" }).click();
    await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]+/);
    await expect(page.getByRole("heading", { name: /נרשמות/ })).toBeVisible();
    const r = await page.request.get(page.url().replace("/admin/events/", "/admin/export/registrations/"));
    expect(r.status()).toBe(200);
  });

  test("site content: edit the home title, see it live, reset it", async ({ page }) => {
    await page.goto("/admin/content");
    await expect(page.getByRole("heading", { name: "תוכן האתר" })).toBeVisible();
    await page.getByRole("button", { name: /^תפריט ראשי/ }).click();
    const field = page.locator('[name="v:home.title"]');
    await field.fill("QA כותרת חדשה לבית");
    await page.locator("form").filter({ has: field }).getByRole("button", { name: "שמירת הקבוצה" }).click();
    await expect(page.getByRole("status")).toContainText("נשמר");
    await page.goto("/home");
    await expect(page.getByRole("heading", { name: "QA כותרת חדשה לבית" })).toBeVisible();

    await page.goto("/admin/content");
    await page.getByRole("button", { name: /^תפריט ראשי/ }).click();
    await page.locator('[name="reset:home.title"]').check();
    await page.locator("form").filter({ has: page.locator('[name="v:home.title"]') }).getByRole("button", { name: "שמירת הקבוצה" }).click();
    await expect(page.getByRole("status")).toContainText("נשמר");
    await page.goto("/home");
    await expect(page.getByRole("heading", { name: "איזו המעטפָאן את פותחת היום?" })).toBeVisible();
  });

  test("site content: form labels are editable too – search, edit, see it on the login screen, reset", async ({ page, browser }) => {
    await page.goto("/admin/content");
    await page.getByLabel("חיפוש טקסט").fill("field.email");
    await expect(page.getByText(/1 מתוך \d+ טקסטים/)).toBeVisible();
    const field = page.locator('[name="v:field.email"]');
    await expect(field).toBeVisible();
    await field.fill("QA כתובת מייל");
    await page.locator("form").filter({ has: field }).getByRole("button", { name: "שמירת השדות שמוצגים" }).click();
    await expect(page.getByRole("status")).toContainText("נשמר");

    // browser.newContext() inherits the admin storageState from test.use – start signed out explicitly.
    const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const login = await anon.newPage();
    await login.goto("/login");
    await expect(login.getByText("QA כתובת מייל")).toBeVisible();
    await anon.close();
    await page.goto("/profile");
    await expect(page.getByText("QA כתובת מייל")).toBeVisible();

    await page.goto("/admin/content");
    await page.getByLabel("חיפוש טקסט").fill("field.email");
    await page.locator('[name="reset:field.email"]').check();
    await page.locator("form").filter({ has: page.locator('[name="v:field.email"]') }).getByRole("button", { name: "שמירת השדות שמוצגים" }).click();
    await expect(page.getByRole("status")).toContainText("נשמר");
    await page.goto("/profile");
    await expect(page.getByText("QA כתובת מייל")).toHaveCount(0);
  });

  test("site content: the auth e-mail group saves and reports the push to the auth provider", async ({ page }) => {
    await page.goto("/admin/content");
    await page.getByRole("button", { name: /^מיילי אימות וסיסמה/ }).click();
    const field = page.locator('[name="v:authmail.confirm.intro"]');
    await expect(field).toBeVisible();
    await field.fill("QA עוד צעד אחד קטן");
    await page.locator("form").filter({ has: field }).getByRole("button", { name: "שמירת הקבוצה" }).click();
    // With SUPABASE_ACCESS_TOKEN on the project: "מיילי האימות עודכנו". Without it the text is saved and the push failure is reported.
    const note = page.locator('p[role="status"], p[role="alert"]').first();
    await expect(note).toContainText("נשמר");
    const pushed = (await note.textContent())?.includes("מיילי האימות עודכנו") ?? false;
    test.info().annotations.push({ type: "auth-templates-pushed", description: String(pushed) });

    await page.goto("/admin/content");
    await page.getByRole("button", { name: /^מיילי אימות וסיסמה/ }).click();
    await page.locator('[name="reset:authmail.confirm.intro"]').check();
    await page.locator("form").filter({ has: page.locator('[name="v:authmail.confirm.intro"]') }).getByRole("button", { name: "שמירת הקבוצה" }).click();
    await expect(page.locator('p[role="status"], p[role="alert"]').first()).toContainText("נשמר");
  });

  test("activity: a member's visits show on her page and on the activity dashboard", async ({ page, browser }) => {
    // The member opens three parts of the site; each visit is recorded once her page is out.
    const ctx = await browser.newContext({ storageState: STATE.member });
    const member = await ctx.newPage();
    for (const path of ["/home", "/forum", "/members"]) await member.goto(path, { waitUntil: "networkidle" });
    await ctx.close();

    await page.goto(`/admin?q=${encodeURIComponent(account("member").email)}`);
    await page.locator("tr", { hasText: account("member").email }).getByRole("link", { name: "עריכה" }).click();
    await expect(page).toHaveURL(/\/admin\/members\//);
    const block = page.getByTestId("member-activity");
    await expect(block).toContainText("פעילות באתר");
    await expect(async () => {
      await page.reload();
      await expect(block).toContainText("לאן נכנסה: ");
      await expect(block).toContainText("הפורום");
    }).toPass({ timeout: 30_000 });
    await expect(block).toContainText("כניסות");
    await expect(block).toContainText("תגובות");

    await page.goto("/admin/activity?range=7");
    await expect(page.getByRole("heading", { name: "פעילות", exact: true })).toBeVisible();
    await expect(page.getByTestId("activity-tiles")).toContainText("משתתפות שנכנסו");
    await expect(page.getByTestId("activity-areas")).toContainText("הפורום");
    await expect(page.getByTestId("activity-areas")).toContainText("המשתתפות");
    await expect(page.getByTestId("activity-top").getByRole("link", { name: "חברה בדיקה" })).toBeVisible();
    await expect(page.getByTestId("activity-content")).toContainText("תגובות");
    await page.getByRole("link", { name: "מאז ההתחלה" }).click();
    await expect(page).toHaveURL(/range=all/);
    await expect(page.getByTestId("activity-top").getByRole("link", { name: "חברה בדיקה" })).toBeVisible();
  });
});
