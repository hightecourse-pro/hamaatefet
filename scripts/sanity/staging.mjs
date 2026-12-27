// Staging sanity – runs after EVERY staging deploy. Real browser, real pages,
// asserts on what rendered (a 200 with an empty card is a broken page).
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const BASE = process.env.SANITY_BASE ?? "https://hamaatefet-staging.vercel.app";
const FIX = JSON.parse(readFileSync(new URL("../../e2e/fixtures.json", import.meta.url), "utf8")).accounts;
const ADMIN = FIX.find((a) => a.key === "admin");
const MEMBER = FIX.find((a) => a.key === "member");

const out = [];
const ok = (name, cond, extra = "") => out.push(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " - " + extra : ""}`);
const browser = await chromium.launch();

async function login(page, who) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', who.email);
  await page.fill('input[name="password"]', who.password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.href.includes("/login"), { timeout: 45000 });
}

try {
  for (const [path, needle] of [["/login", "היי, טוב שבאת!"], ["/signup", "מצטרפת למעטפת"], ["/terms", "תקנון"], ["/api/health", '"ok":true']]) {
    const r = await fetch(`${BASE}${path}`);
    ok(`public ${path}`, r.status === 200 && (await r.text()).includes(needle), `status=${r.status}`);
  }
  {
    const html = await (await fetch(`${BASE}/login`)).text();
    ok("public /login sponsor logos", html.includes("beit-vegan.png") && html.includes("had-o-pan.png"));
  }
  {
    const r = await fetch(`${BASE}/api/cron/daily-digest`);
    ok("cron daily-digest refuses without secret", r.status === 401, `status=${r.status}`);
  }
  for (const path of ["/home", "/forum", "/members", "/admin", "/admin/activity", "/admin/ads", "/admin/emoji"]) {
    const r = await fetch(`${BASE}${path}`, { redirect: "manual" });
    ok(`gated ${path} redirects`, r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login"), `status=${r.status}`);
  }

  const m = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await login(m, MEMBER);
  const checks = [
    ["/home", ["איזו המעטפָאן", "הפורום", "המיליונרית", "חודש טוב"]],
    ["/forum", ["הפורום", "כללי הבית", "יש לך משהו לספר לנו?", "אִימוּגִ'י", "QA פרח השבוע", "נמסתי"]],
    ["/members", ["המשתתפות", "חברה בדיקה", "ילידת", "חברות"]],
    ["/millionaire", ["המיליונרית", "איך זה עובד?", "הצ׳ק שלך"]],
    ["/birthday", ["חוגגות", "המפגש החודשי הקרוב", "מה מחכה לנו במפגש"]],
    ["/profile", ["החשבון שלי", "מתי נולדת?", "פרטים אישיים"]],
  ];
  for (const [path, needles] of checks) {
    await m.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const text = (await m.textContent("body")) ?? "";
    ok(`member ${path}`, needles.every((n) => text.includes(n)), needles.filter((n) => !text.includes(n)).join(","));
  }
  {
    await m.goto(`${BASE}/home`, { waitUntil: "networkidle" });
    const n = await m.locator('[data-testid="ad-side"] img').count();
    ok("member /home advertisement slot (QA ad from the seed)", n === 1, `imgs=${n}`);
  }

  const a = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  await login(a, ADMIN);
  const adminChecks = [
    ["/admin", ["משתתפות", "ממתינות לאישור", "ייצוא לאקסל", "רשימת המשתתפות לחברות"]],
    ["/admin/activity", ["פעילות", "לאן נכנסו", "מה בשימוש", "הפעילות ביותר", "לא נכנסו בטווח הזה"]],
    ["/admin/forum", ["מדורים", "הדיונים", "עריכה", "הסיכום היומי במייל", "שליחת דוגמה אליי", "צפו"]],
    ["/admin/ads", ["פרסומות", "העלאת פרסומת", "300 פיקסלים", "יש לך משהו לפרסם?"]],
    ["/admin/emoji", ["אִימוּגִ'י", "אימוג׳י חדש", "QA פרח השבוע", "השבוע"]],
    ["/admin/inbox", ["פניות", "המעטפת בהרצה", "פנייה לפרסום"]],
    ["/admin/content", ["תוכן האתר", "חיפוש טקסט", "תפריט ראשי", "שדות הטפסים", "מיילים מהמערכת", "מיילי אימות וסיסמה"]],
    ["/admin/millionaire", ["הצעות אירוח"]],
    ["/admin/birthday", ["לוח השנה", "תשרי", "אלול"]],
    ["/admin/events", ["מפגשים והרשמות", "מפגש חדש"]],
  ];
  for (const [path, needles] of adminChecks) {
    await a.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const text = (await a.textContent("body")) ?? "";
    ok(`admin ${path}`, needles.every((n) => text.includes(n)), needles.filter((n) => !text.includes(n)).join(","));
  }
} catch (e) {
  out.push(`FAIL crashed - ${String(e).slice(0, 300)}`);
} finally {
  await browser.close();
}
console.log("===== STAGING SANITY =====");
for (const r of out) console.log(r);
const fails = out.filter((r) => r.startsWith("FAIL")).length;
console.log(`${out.length - fails}/${out.length} passed`);
process.exit(fails ? 1 : 0);
