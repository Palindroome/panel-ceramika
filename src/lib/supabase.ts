import { createClient } from "@supabase/supabase-js";

/** Klucz publiczny (publishable), bezpieczny w kodzie frontendu; dostęp do danych pilnują polityki RLS. */
// The Buddy demo must never reach the live database: nothing answers on this loopback address.
const URL = process.env.NEXT_PUBLIC_BUDDY_DEMO === "1" ? "http://127.0.0.1:9" : "https://jvilvxdypgcgpjlybfcq.supabase.co";
const KEY = "sb_publishable_AsgxL9MwXxcNIKJscYLpmQ_gCnBWkzT";

export const supabase = createClient(URL, KEY);
