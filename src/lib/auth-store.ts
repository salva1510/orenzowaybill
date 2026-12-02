import { useEffect, useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// Single app-wide auth subscription. Components read the session through
// useAuthUser(); the subscription starts once from the root route's effect.
let user: User | null = null;
let ready = false;
let initPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function initAuthListener(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const { data } = await supabase.auth.getSession();
      user = data.session?.user ?? null;
      ready = true;
      emit();
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
          user = session?.user ?? null;
          emit();
        }
      });
    } catch (error) {
      console.error("auth init failed", error);
      ready = true;
      emit();
    }
  })();
  return initPromise;
}

const getSnapshot = () => user;
const getReadySnapshot = () => ready;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAuthUser(): User | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// True once the first session read has settled, so a screen can wait instead
// of flashing a signed-out state before the stored session is restored.
export function useAuthReady(): boolean {
  return useSyncExternalStore(subscribe, getReadySnapshot, getReadySnapshot);
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
