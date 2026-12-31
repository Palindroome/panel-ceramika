import { createClient, type Session } from "@supabase/supabase-js";
import { BASE } from "@/lib/buddy-client";
import { currentPerson, PEOPLE, switchPerson } from "./person";

/** Replaces src/lib/supabase.ts in demo mode (see next.config.ts): the local backend answers instead of the database. */

function session(): Session | null {
  const { token, id } = currentPerson();
  if (!token || !id) return null;
  return {
    access_token: token,
    refresh_token: "demo",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: 4102444800, // 2100
    user: { id, aud: "authenticated", email: `${id}@example.com`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
}

export const supabase = createClient(BASE, "demo", {
  auth: {
    storageKey: "buddy-demo-auth",
    autoRefreshToken: false,
    detectSessionInUrl: false,
    // The chosen person is the only thing stored, so the session can never disagree with the bar.
    storage: {
      getItem: () => (typeof window === "undefined" ? null : JSON.stringify(session())),
      setItem: () => {},
      removeItem: () => {},
    },
  },
});

// Signing out makes the tester a guest. It never settles, because the panel would then open the sign-in screen.
supabase.auth.signOut = () => {
  switchPerson(PEOPLE.find((p) => p.role === "guest")!);
  return new Promise(() => {});
};
