// =============================================================================
//  Logging in and out, and the "Signed in as ..." bar at the top of each page.
// =============================================================================
import { supabase } from "./supabase.js";
import { escapeHtml } from "./utils.js";

/**
 * Calls `callback(user)` now, and again every time someone logs in or out.
 * `user` is null when nobody is logged in.
 */
export function watchUser(callback) {
  let lastId; // undefined until the first report
  supabase.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    const id = user ? user.id : null;
    if (id === lastId) return; // ignore token refreshes for the same person
    lastId = id;
    // setTimeout: Supabase asks us not to make other Supabase calls directly
    // inside this listener.
    setTimeout(() => callback(user), 0);
  });
}

// Remember the answer per user so we only ask the database once per page load.
const editorChecks = new Map();

/**
 * Resolves to true if the logged-in user's email is in the "editors" table.
 * Rejects (throws) if the database could not be reached.
 */
export function checkIsEditor(user) {
  if (!user) return Promise.resolve(false);
  if (!editorChecks.has(user.id)) {
    editorChecks.set(user.id, supabase.rpc("is_editor").then(({ data, error }) => {
      if (error) {
        editorChecks.delete(user.id); // ask again next time
        throw error;
      }
      return data === true;
    }));
  }
  return editorChecks.get(user.id);
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signOut() {
  // scope "local" = log out on this device only.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
}

/** Address of another page on this site, e.g. pageUrl("reset-password.html"). */
export function pageUrl(file) {
  return new URL(file, window.location.href).href.split("#")[0].split("?")[0];
}

/**
 * Fills `container` with either a "Leaders' login" link or
 * "Signed in as name@example.com [Editor] [Log out]".
 */
export function initAuthBar(container, { showLoginLink = true } = {}) {
  if (!container) return;
  watchUser(async (user) => {
    if (!user) {
      container.innerHTML = showLoginLink
        ? `<a href="admin.html" class="link-secondary"><i class="bi bi-box-arrow-in-right"></i> Leaders' login</a>`
        : "";
      return;
    }
    const editor = await checkIsEditor(user).catch(() => false);
    container.innerHTML = `
      <span class="auth-email text-truncate"><i class="bi bi-person-circle"></i> ${escapeHtml(user.email)}</span>
      <span class="badge rounded-pill ${editor ? "bg-primary-subtle text-primary-emphasis" : "bg-secondary-subtle text-secondary-emphasis"}">${editor ? "Editor" : "View only"}</span>
      <button type="button" class="btn btn-sm btn-outline-secondary auth-logout">Log out</button>`;
    container.querySelector(".auth-logout").addEventListener("click", async () => {
      try {
        await signOut();
      } catch (e) {
        console.error(e);
        window.location.reload();
      }
    });
  });
}
