import { createClient } from "@supabase/supabase-js";
// Plain ESM helper shared with the ops scripts (reads .env.deploy.local).
import { refFor, apiKeys } from "../tools/deploy-helpers.mjs";

/** The staging database with the service role – for the few states the UI cannot reach (a thread whose discussion window has passed). Staging only. */
export async function serviceClient() {
  const ref: string = refFor("staging");
  const { serviceRole } = await apiKeys(ref);
  return createClient(`https://${ref}.supabase.co`, serviceRole, { auth: { persistSession: false } });
}
