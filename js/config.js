// =============================================================================
//  SETTINGS  -  the only file most people will ever need to edit
// =============================================================================

export const CONFIG = {
  // ---------------------------------------------------------------------------
  // 1. SUPABASE CONNECTION
  // ---------------------------------------------------------------------------
  // Find these in Supabase: Project Settings -> "Data API" / "API Keys".
  //
  //   supabaseUrl     -> the "Project URL", e.g. https://abcdxyz.supabase.co
  //   supabaseAnonKey -> the "anon public" key (a long text starting "eyJ...")
  //                      OR the newer "publishable" key (starting "sb_publishable_").
  //                      Either one works.
  //
  // IS IT SAFE TO PUT THE KEY HERE? Yes. This key is meant to be public. It is
  // visible to anyone who opens the website anyway. The data is protected by
  // the Row Level Security rules in supabase/schema.sql: visitors can only READ
  // the timetable, and only logged-in editors can change it.
  //
  // NEVER put the "service_role" key or a "secret" key (sb_secret_...) here.
  // Those keys skip all security rules and must never be on a website.
  supabaseUrl: "https://tyaiveozjroatvepgtwo.supabase.co",
  supabaseAnonKey: "sb_publishable_lYRBAO5jKdV4sSi71clubQ_1geHFgDB",

  // ---------------------------------------------------------------------------
  // 2. NAMES AND TIMES SHOWN ON THE PAGES AND IN THE EXPORTS
  // ---------------------------------------------------------------------------
  // (The short title in the top menu bar is set separately in _quarto.yml.)
  churchName: "TAG SCT (CAMPUS MINISTRY)",
  className: "University Students Class",
  meetingTime: "Sundays 9:30–10:30 AM",

  // The usual class times. Used when a new session is added from the Admin page.
  defaultStartTime: "09:30",
  defaultEndTime: "10:30",
};
