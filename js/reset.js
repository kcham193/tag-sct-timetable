// =============================================================================
//  PASSWORD RESET PAGE (reset-password.qmd)
// =============================================================================
import { supabase, isConfigured, cameFromRecoveryLink, linkError, NOT_CONFIGURED_MESSAGE } from "./supabase.js";
import { pageUrl } from "./auth.js";
import { showMessage, clearMessage, setBusy, friendlyError } from "./utils.js";

const $ = (id) => document.getElementById(id);
const messageBox = $("reset-message");

const views = ["view-checking", "view-request", "view-new-password", "view-done"];
function showView(id) {
  views.forEach((v) => ($(v).hidden = v !== id));
}

if (!isConfigured) {
  showView("view-request");
  showMessage(messageBox, "warning", NOT_CONFIGURED_MESSAGE);
  $("request-button").disabled = true;
} else {
  start();
}

async function start() {
  wireUpForms();

  // The reset link had a problem (usually: it expired or was already used).
  if (linkError) {
    showMessage(messageBox, "danger",
      `That reset link did not work (${linkError}). Links expire after a while and can only be used once. ` +
      "Please ask for a new one below.");
  }

  // Supabase fires PASSWORD_RECOVERY when someone arrives from the email link.
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY" && session) setTimeout(() => showNewPasswordForm(session.user), 0);
  });

  // Anyone who is logged in (including via the email link) can set a new password here.
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    showNewPasswordForm(data.session.user);
  } else {
    if (cameFromRecoveryLink && !linkError) {
      showMessage(messageBox, "warning", "We could not log you in from that link. Please ask for a new one below.");
    }
    showView("view-request");
  }
}

function showNewPasswordForm(user) {
  if (!$("view-done").hidden) return; // already finished
  $("reset-email").textContent = user.email;
  showView("view-new-password");
}

function wireUpForms() {
  // Step 1: send the email
  $("request-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("request-email").value.trim();
    const button = $("request-button");
    if (!email) {
      showMessage(messageBox, "warning", "Please enter your email address.");
      return;
    }
    setBusy(button, true, "Sending…");
    try {
      // The link in the email will bring the person back to THIS page.
      // (This address must be in Supabase -> Authentication -> URL Configuration -> Redirect URLs.)
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: pageUrl("reset-password.html"),
      });
      if (error) throw error;
      // For privacy, Supabase gives the same answer whether or not the email has an account.
      showMessage(messageBox, "success",
        `If ${email} belongs to an account, a reset link is on its way. Please check your inbox (and spam folder).`, 0);
    } catch (error) {
      showMessage(messageBox, "danger", friendlyError(error));
    } finally {
      setBusy(button, false);
    }
  });

  // Step 2: save the new password
  $("new-password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("new-password").value;
    const again = $("new-password-2").value;
    const button = $("new-password-button");
    if (password.length < 8) {
      showMessage(messageBox, "warning", "The password must be at least 8 characters long.");
      return;
    }
    if (password !== again) {
      showMessage(messageBox, "warning", "The two passwords are not the same. Please type them again.");
      return;
    }
    setBusy(button, true, "Saving…");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      clearMessage(messageBox);
      $("new-password-form").reset();
      showView("view-done");
    } catch (error) {
      showMessage(messageBox, "danger", friendlyError(error));
    } finally {
      setBusy(button, false);
    }
  });
}
