// =============================================================================
//  The single shared connection to Supabase, used by every page.
// =============================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm";
import { CONFIG } from "./config.js";

// Remember what the address bar looked like BEFORE Supabase reads it.
// A password-reset email link brings people back with "#...type=recovery..."
// (or "#error=..." if the link has expired) at the end of the address.
const initialHash = window.location.hash || "";
export const cameFromRecoveryLink = initialHash.includes("type=recovery");
export const linkError = new URLSearchParams(initialHash.replace(/^#/, "")).get("error_description");

// Has someone pasted the real Supabase details into js/config.js yet?
export const isConfigured =
  CONFIG.supabaseUrl.startsWith("https://") &&
  !CONFIG.supabaseUrl.includes("YOUR-PROJECT") &&
  !CONFIG.supabaseAnonKey.startsWith("YOUR-");

// The client is null until config.js has been filled in.
export const supabase = isConfigured
  ? createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
      auth: {
        persistSession: true,     // stay logged in after a page reload
        autoRefreshToken: true,   // renew the login automatically
        detectSessionInUrl: true, // pick up the login from password-reset links
        // "implicit" makes reset links work even when the email is opened on a
        // different phone or browser from the one that asked for it.
        flowType: "implicit",
      },
    })
  : null;

// Message shown on every page when config.js has not been filled in yet.
export const NOT_CONFIGURED_MESSAGE =
  "This site is not connected to its database yet. Open js/config.js and paste in " +
  "your Supabase Project URL and anon key (see step 7 of the README).";
