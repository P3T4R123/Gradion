import "react-native-url-polyfill/auto";
import "react-native-get-random-values";
import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";

type LocalStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
export const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
export const webAppUrl = (process.env.EXPO_PUBLIC_WEB_APP_URL ?? "").trim().replace(/\/+$/, "");

const storage = globalThis.localStorage as LocalStorageLike;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
