import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/** .env.deploy.local, as the ops scripts read it (Playwright's transpiler cannot load their ESM helper). */
function deployEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(".env.deploy.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return out;
}

/** The staging database with the service role – for the few states the UI cannot reach (a thread whose discussion window has passed). Staging only. */
export async function serviceClient() {
  const E = deployEnv();
  const ref = E.STAGING_REF;
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${E.SUPABASE_ACCESS_TOKEN}` } });
  if (!r.ok) throw new Error(`api-keys ${r.status}`);
  const keys = (await r.json()) as { name: string; api_key: string }[];
  const serviceRole = keys.find((k) => k.name === "service_role")?.api_key;
  if (!serviceRole) throw new Error("no service_role key for staging");
  return createClient(`https://${ref}.supabase.co`, serviceRole, { auth: { persistSession: false } });
}
