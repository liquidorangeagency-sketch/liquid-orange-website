import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.110.7';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** Kristan is the only user. Returns null when signed out. */
export async function currentUser() {
  const { data } = await db.auth.getUser();
  return data?.user ?? null;
}

/**
 * Magic-link sign-in: Supabase emails a one-time link, clicking it returns
 * here already authenticated. No password is ever set, stored or typed.
 * `shouldCreateUser` means the first sign-in also creates the account.
 */
export async function sendMagicLink(email) {
  const { error } = await db.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: window.location.href },
  });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  await db.auth.signOut();
}
