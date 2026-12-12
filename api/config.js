// What the admin page needs to talk to Supabase. Both values are public by design.
import { env, json } from "./_lib/core.js";

export function GET() {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_PUBLISHABLE_KEY");
  return url && key ? json({ url, key }) : json({ error: "unconfigured" }, 503);
}
