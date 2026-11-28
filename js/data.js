// =============================================================================
//  Reading and writing the timetable in Supabase.
// =============================================================================
import { supabase } from "./supabase.js";

/**
 * Loads every session, oldest first.
 * Supabase returns at most 1000 rows per request, so we ask page by page.
 */
export async function fetchAllSessions() {
  const pageSize = 1000;
  const all = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("sessions")
      .select("*")
      .order("session_date", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < pageSize) return all;
  }
}

export async function insertSessions(rows) {
  const { data, error } = await supabase.from("sessions").insert(rows).select();
  if (error) throw error;
  return data;
}

export async function updateSession(id, changes) {
  const { data, error } = await supabase.from("sessions").update(changes).eq("id", id).select();
  if (error) throw error;
  // When the security rules block an update, Supabase changes 0 rows instead of failing.
  if (!data.length) throw { code: "42501", message: "Not allowed" };
  return data[0];
}

export async function deleteSession(id) {
  const { data, error } = await supabase.from("sessions").delete().eq("id", id).select();
  if (error) throw error;
  if (!data.length) throw { code: "42501", message: "Not allowed" };
}

/** Recent changes from the history log, newest first. */
export async function fetchHistory(offset = 0, limit = 50) {
  const { data, error } = await supabase
    .from("session_history")
    .select("*")
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return data;
}

/** The timetable exactly as it was at a moment in the past (rebuilt from history). */
export async function fetchTimetableAsOf(date) {
  const { data, error } = await supabase.rpc("timetable_as_of", { as_of: date.toISOString() });
  if (error) throw error;
  return data;
}
