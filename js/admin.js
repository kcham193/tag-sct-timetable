// =============================================================================
//  ADMIN PAGE (admin.qmd)
//  Login -> check the editors list -> editing tools.
// =============================================================================
import { CONFIG } from "./config.js";
import { isConfigured, NOT_CONFIGURED_MESSAGE } from "./supabase.js";
import { initAuthBar, watchUser, checkIsEditor, signIn } from "./auth.js";
import {
  fetchAllSessions, insertSessions, updateSession, deleteSession, fetchHistory, fetchTimetableAsOf,
} from "./data.js";
import { exportTimetable } from "./export.js";
import {
  STATUSES, pad2, toISODate, todayISO, addDays, sundayOnOrAfter, sundaysBetween, isSunday,
  formatDate, formatTime, formatDateTime, fileStamp, shortTime, dateBlock,
  filterSessions, describeFilters, escapeHtml, showMessage, clearMessage, setBusy, friendlyError,
  fillConfigText,
} from "./utils.js";

const $ = (id) => document.getElementById(id);
const toast = $("admin-message"); // the message area at the bottom of the screen

// Move the pop-up forms and the message area to the end of <body>. Quarto's page
// layout would otherwise keep them underneath the dark pop-up background, where
// they cannot be tapped.
document.querySelectorAll(".modal").forEach((modal) => document.body.appendChild(modal));
document.body.appendChild(toast);

// ----- Which part of the page is visible --------------------------------------
const views = {
  loading: $("view-loading"),
  login: $("view-login"),
  notEditor: $("view-not-editor"),
  editor: $("view-editor"),
};
function showView(name) {
  for (const [key, element] of Object.entries(views)) element.hidden = key !== name;
}

// ----- Page state ------------------------------------------------------------
let allSessions = [];
const filters = { when: "all", month: "", search: "" }; // when: "all" | "future" | "past"
let editorToolsWired = false;
let editingId = null;   // id of the session open in the edit form (null = adding a new one)
let deletingId = null;  // id of the session waiting for delete confirmation

// ----- Start -----------------------------------------------------------------
fillConfigText(); // church name from config.js

if (!isConfigured) {
  showView("login");
  showMessage($("login-message"), "warning", NOT_CONFIGURED_MESSAGE);
  $("login-button").disabled = true;
} else {
  initAuthBar($("auth-bar"), { showLoginLink: false });
  wireUpLogin();
  watchUser(onUserChanged); // runs now, and again after every login/logout
}

async function onUserChanged(user) {
  if (!user) {
    showView("login");
    return;
  }
  showView("loading");
  let editor;
  try {
    editor = await checkIsEditor(user);
  } catch (error) {
    showMessage(toast, "danger", `Could not check your editing permission. ${friendlyError(error)} Please reload the page.`);
    return;
  }
  if (!editor) {
    $("not-editor-email").textContent = user.email;
    showView("notEditor");
    return;
  }
  showView("editor");
  if (!editorToolsWired) {
    wireUpEditorTools();
    editorToolsWired = true;
  }
  await loadSessions();
}

// =============================================================================
//  LOGIN
// =============================================================================
function wireUpLogin() {
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const box = $("login-message");
    const button = $("login-button");
    const email = $("login-email").value.trim();
    const password = $("login-password").value;
    if (!email || !password) {
      showMessage(box, "warning", "Please enter your email and password.");
      return;
    }
    setBusy(button, true, "Logging in…");
    try {
      await signIn(email, password); // watchUser() will then switch the view
      $("login-password").value = "";
      clearMessage(box);
    } catch (error) {
      showMessage(box, "danger", friendlyError(error));
    } finally {
      setBusy(button, false);
    }
  });
}

// =============================================================================
//  TAB 1: THE EDITABLE TIMETABLE
// =============================================================================
function findSession(id) {
  return allSessions.find((s) => s.id === id);
}

async function loadSessions() {
  try {
    allSessions = await fetchAllSessions();
    renderTable();
    updateGeneratePreview();
  } catch (error) {
    console.error(error);
    showMessage(toast, "danger", `Could not load the timetable. ${friendlyError(error)}`);
    $("admin-body").innerHTML = `<tr class="tt-placeholder"><td colspan="7">Could not load. Try the refresh button.</td></tr>`;
  }
}

function cell(label, value, emptyText = "") {
  const content = value ? escapeHtml(value) : (emptyText ? `<span class="text-body-secondary">${emptyText}</span>` : "");
  // "is-empty" hides the line on phones (only when there is nothing at all to show).
  return `<td data-label="${label}" class="${content ? "" : "is-empty"}">${content}</td>`;
}

function statusDropdown(s) {
  const options = STATUSES.map((st) => `<option ${st === s.status ? "selected" : ""}>${st}</option>`).join("");
  return `<select class="form-select form-select-sm tt-status-select tt-status-${s.status.toLowerCase()}"
            data-id="${s.id}" aria-label="Status for ${formatDate(s.session_date)}">${options}</select>`;
}

function renderTable() {
  const body = $("admin-body");
  const today = todayISO();
  const rows = filterSessions(allSessions, filters, { today, searchNotes: true });
  $("admin-title").textContent = describeFilters(filters);
  $("admin-count").textContent = `Showing ${rows.length} of ${allSessions.length}`;

  if (!rows.length) {
    body.innerHTML = `<tr class="tt-placeholder"><td colspan="7">
      No sessions match. Use "Add session", or the "Generate Sundays" tab to add many at once.</td></tr>`;
    return;
  }

  body.innerHTML = rows.map((s) => `
    <tr data-id="${s.id}" class="tt-clickable ${s.status === "Cancelled" ? "tt-row-cancelled" : ""}">
      <td data-label="Date" class="tt-date">${dateBlock(s, {
        past: s.session_date < today,
        extra: s.notes ? `<i class="bi bi-sticky text-body-secondary ms-2" title="Has notes"></i>` : "",
      })}</td>
      ${cell("Speaker", s.speaker, "Not set")}
      ${cell("Theme", s.theme, "Not set")}
      ${cell("Scripture", s.scripture)}
      ${cell("Moderator", s.moderator)}
      <td data-label="Status">${statusDropdown(s)}</td>
      <td class="tt-actions">
        <button type="button" class="btn btn-sm btn-outline-primary" data-action="edit" data-id="${s.id}"
                aria-label="Edit ${formatDate(s.session_date)}"><i class="bi bi-pencil"></i><span class="d-md-none ms-1">Edit</span></button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${s.id}"
                aria-label="Delete ${formatDate(s.session_date)}"><i class="bi bi-trash"></i><span class="d-md-none ms-1">Delete</span></button>
      </td>
    </tr>`).join("");
}

/** Changing the status straight from the dropdown in the list. */
async function changeStatus(select) {
  const session = findSession(select.dataset.id);
  const previous = session.status;
  const next = select.value;
  select.disabled = true;
  try {
    const updated = await updateSession(session.id, { status: next });
    Object.assign(session, updated);
    renderTable();
    showMessage(toast, "success", `${formatDate(session.session_date)} is now "${next}".`, 3000);
  } catch (error) {
    select.value = previous;
    select.disabled = false;
    showMessage(toast, "danger", `Could not change the status. ${friendlyError(error)}`);
  }
}

// ----- The add / edit form (Bootstrap modal) ---------------------------------
const sessionModal = () => window.bootstrap.Modal.getOrCreateInstance($("session-modal"));
const deleteModal = () => window.bootstrap.Modal.getOrCreateInstance($("delete-modal"));

/** The first Sunday from today that does not have a session yet. */
function suggestNewDate() {
  const taken = new Set(allSessions.map((s) => s.session_date));
  let date = sundayOnOrAfter(todayISO());
  for (let i = 0; i < 520 && taken.has(date); i++) date = addDays(date, 7);
  return date;
}

function openSessionModal(session) {
  editingId = session ? session.id : null;
  $("session-modal-title").textContent = session ? `Edit session · ${formatDate(session.session_date)}` : "Add a session";
  clearMessage($("modal-message"));
  $("f-date").value = session ? session.session_date : suggestNewDate();
  $("f-start").value = shortTime(session?.start_time) || CONFIG.defaultStartTime;
  $("f-end").value = shortTime(session?.end_time) || CONFIG.defaultEndTime;
  $("f-speaker").value = session?.speaker ?? "";
  $("f-moderator").value = session?.moderator ?? "";
  $("f-theme").value = session?.theme ?? "";
  $("f-scripture").value = session?.scripture ?? "";
  $("f-status").value = session?.status ?? "Pending";
  $("f-notes").value = session?.notes ?? "";
  updateDateHint();
  sessionModal().show();
}

/** The little line under the date: warns about duplicates and non-Sundays. */
function updateDateHint() {
  const value = $("f-date").value;
  const hint = $("f-date-hint");
  if (!value) {
    hint.className = "form-text";
    hint.textContent = "";
  } else if (allSessions.some((s) => s.session_date === value && s.id !== editingId)) {
    hint.className = "form-text text-danger";
    hint.textContent = `There is already a session on ${formatDate(value)}.`;
  } else if (!isSunday(value)) {
    hint.className = "form-text text-warning-emphasis";
    hint.textContent = `${formatDate(value)} is not a Sunday. That is allowed (for example, a special session).`;
  } else {
    hint.className = "form-text";
    hint.textContent = formatDate(value);
  }
}

async function saveSession(event) {
  event.preventDefault();
  const id = editingId;
  const box = $("modal-message");
  const button = $("session-save");
  const text = (fieldId) => $(fieldId).value.trim() || null; // empty box -> empty in the database

  const changes = {
    session_date: $("f-date").value,
    start_time: $("f-start").value || CONFIG.defaultStartTime,
    end_time: $("f-end").value || CONFIG.defaultEndTime,
    speaker: text("f-speaker"),
    moderator: text("f-moderator"),
    theme: text("f-theme"),
    scripture: text("f-scripture"),
    status: $("f-status").value,
    notes: text("f-notes"),
  };

  // Check the form before sending anything
  if (!changes.session_date) {
    showMessage(box, "danger", "Please choose a date.");
    return;
  }
  if (changes.end_time <= changes.start_time) {
    showMessage(box, "danger", "The end time must be later than the start time.");
    return;
  }
  if (allSessions.some((s) => s.session_date === changes.session_date && s.id !== id)) {
    showMessage(box, "danger",
      `There is already a session on ${formatDate(changes.session_date)}. Edit that one instead, or choose another date.`);
    return;
  }

  setBusy(button, true, "Saving…");
  try {
    if (id) await updateSession(id, changes);
    else await insertSessions([changes]);
    sessionModal().hide();
    showMessage(toast, "success", `${id ? "Saved" : "Added"} the session on ${formatDate(changes.session_date)}.`);
    await loadSessions();
  } catch (error) {
    showMessage(box, "danger", friendlyError(error));
  } finally {
    setBusy(button, false);
  }
}

// ----- Delete ------------------------------------------------------------------
function openDeleteModal(session) {
  deletingId = session.id;
  $("delete-date").textContent = formatDate(session.session_date);
  deleteModal().show();
}

async function confirmDelete() {
  const session = findSession(deletingId);
  const button = $("delete-confirm");
  if (!session) return;
  setBusy(button, true, "Deleting…");
  try {
    await deleteSession(session.id);
    showMessage(toast, "success", `Deleted the session on ${formatDate(session.session_date)}.`);
    await loadSessions();
  } catch (error) {
    showMessage(toast, "danger", `Could not delete. ${friendlyError(error)}`);
  } finally {
    setBusy(button, false);
    deleteModal().hide();
  }
}

// =============================================================================
//  TAB 2: GENERATE SUNDAYS
// =============================================================================
const MAX_SUNDAYS = 260; // about 5 years - stops accidental huge ranges

function generatePlan() {
  const from = $("gen-from").value;
  const to = $("gen-to").value;
  if (!from || !to) return { error: "Choose both dates." };
  if (to < from) return { error: 'The "To" date must be after the "From" date.' };
  const sundays = sundaysBetween(from, to);
  if (sundays.length > MAX_SUNDAYS) return { error: "That is more than 5 years of Sundays. Please choose a shorter range." };
  const existing = new Set(allSessions.map((s) => s.session_date));
  return { sundays, missing: sundays.filter((d) => !existing.has(d)) };
}

function updateGeneratePreview() {
  const plan = generatePlan();
  const preview = $("gen-preview");
  const button = $("gen-button");
  if (plan.error) {
    preview.className = "form-text text-danger";
    preview.textContent = plan.error;
    button.disabled = true;
    button.textContent = "Add Sundays";
    return;
  }
  const { sundays, missing } = plan;
  preview.className = "form-text";
  preview.textContent = `${sundays.length} Sunday${sundays.length === 1 ? "" : "s"} in this range: ` +
    `${sundays.length - missing.length} already in the timetable, ${missing.length} missing.`;
  button.disabled = missing.length === 0;
  button.textContent = missing.length
    ? `Add ${missing.length} missing Sunday${missing.length === 1 ? "" : "s"}`
    : "Nothing to add";
}

async function generateSundays(event) {
  event.preventDefault();
  const plan = generatePlan();
  if (plan.error || !plan.missing.length) return;
  const button = $("gen-button");
  setBusy(button, true, "Adding…");
  try {
    await insertSessions(plan.missing.map((date) => ({
      session_date: date,
      start_time: CONFIG.defaultStartTime,
      end_time: CONFIG.defaultEndTime,
      status: "Pending",
    })));
    const first = plan.missing[0];
    const last = plan.missing[plan.missing.length - 1];
    showMessage(toast, "success",
      `Added ${plan.missing.length} Sunday${plan.missing.length === 1 ? "" : "s"} (${formatDate(first)} to ${formatDate(last)}).`);
  } catch (error) {
    const extra = error.code === "23505" ? " Someone may have just added some of these dates. The list has been refreshed; please try again." : "";
    showMessage(toast, "danger", friendlyError(error) + extra);
  } finally {
    setBusy(button, false);
    await loadSessions(); // also refreshes the preview text
  }
}

// =============================================================================
//  TAB 3: HISTORY
// =============================================================================
const HISTORY_PAGE_SIZE = 50;
let historyOffset = 0;
let historyLoaded = false;

const FIELD_LABELS = {
  session_date: "Date",
  start_time: "Starts",
  end_time: "Ends",
  speaker: "Speaker",
  theme: "Theme",
  scripture: "Scripture",
  moderator: "Moderator",
  status: "Status",
  notes: "Notes",
};

const blankToNull = (v) => (v === undefined || v === "" ? null : v);

function displayValue(field, value) {
  if (blankToNull(value) === null) return "(empty)";
  if (field === "session_date") return formatDate(value);
  if (field === "start_time" || field === "end_time") return formatTime(value);
  return String(value);
}

function describeChange(h) {
  if (h.action === "INSERT") {
    const row = h.new_row || {};
    const details = ["speaker", "theme"].filter((f) => row[f]).map((f) => `${FIELD_LABELS[f]}: ${row[f]}`);
    return `<span class="badge rounded-pill bg-success-subtle text-success-emphasis">Added</span>` +
      (details.length ? ` <span class="small">${escapeHtml(details.join(" · "))}</span>` : "");
  }
  if (h.action === "DELETE") return `<span class="badge rounded-pill bg-danger-subtle text-danger-emphasis">Deleted</span>`;

  const changed = Object.keys(FIELD_LABELS)
    .filter((f) => blankToNull(h.old_row?.[f]) !== blankToNull(h.new_row?.[f]));
  if (!changed.length) return `<span class="small text-body-secondary">No visible change</span>`;
  return `<ul class="tt-changes">${changed.map((f) => `
    <li><strong>${FIELD_LABELS[f]}:</strong>
      <span class="tt-old">${escapeHtml(displayValue(f, h.old_row?.[f]))}</span> →
      <span class="tt-new">${escapeHtml(displayValue(f, h.new_row?.[f]))}</span></li>`).join("")}</ul>`;
}

function historyRow(h) {
  const date = h.new_row?.session_date || h.old_row?.session_date;
  const who = h.changed_by_email
    ? escapeHtml(h.changed_by_email)
    : `<span class="text-body-secondary">System (Supabase dashboard)</span>`;
  return `
    <tr>
      <td data-label="When" class="text-nowrap">${formatDateTime(new Date(h.changed_at))}</td>
      <td data-label="Who" class="tt-who">${who}</td>
      <td data-label="Session" class="text-nowrap">${date ? formatDate(date) : ""}</td>
      <td data-label="What changed">${describeChange(h)}</td>
    </tr>`;
}

async function loadHistory(fromStart) {
  const body = $("history-body");
  if (fromStart) {
    historyOffset = 0;
    body.innerHTML = `<tr class="tt-placeholder"><td colspan="4">Loading…</td></tr>`;
  }
  try {
    const rows = await fetchHistory(historyOffset, HISTORY_PAGE_SIZE);
    historyLoaded = true;
    const html = rows.map(historyRow).join("");
    if (fromStart) {
      body.innerHTML = html || `<tr class="tt-placeholder"><td colspan="4">No changes recorded yet.</td></tr>`;
    } else {
      body.insertAdjacentHTML("beforeend", html);
    }
    historyOffset += rows.length;
    $("history-more").hidden = rows.length < HISTORY_PAGE_SIZE;
  } catch (error) {
    showMessage(toast, "danger", `Could not load the history. ${friendlyError(error)}`);
    if (fromStart) body.innerHTML = `<tr class="tt-placeholder"><td colspan="4">Could not load the history.</td></tr>`;
  }
}

/** Date object -> "2026-11-29T08:45" (the format of <input type="datetime-local">) */
function toDatetimeLocal(date) {
  return `${toISODate(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

async function exportAsOf(button) {
  const value = $("asof-when").value;
  const when = value ? new Date(value) : null; // read as local time
  if (!when || Number.isNaN(when.getTime())) {
    showMessage(toast, "warning", "Please choose a date and time first.");
    return;
  }
  setBusy(button, true, "Preparing…");
  try {
    const rows = await fetchTimetableAsOf(when);
    if (!rows.length) {
      showMessage(toast, "warning", `The timetable was empty on ${formatDateTime(when)} (nothing had been recorded yet).`);
      return;
    }
    const filename = await exportTimetable(button.dataset.asof, rows, {
      subtitle: `As it was on ${formatDateTime(when)}`,
      includeNotes: true,
      filePrefix: `timetable_as-of_${fileStamp(when)}_exported`,
    });
    showMessage(toast, "success", `Downloaded ${filename} (${rows.length} sessions).`);
  } catch (error) {
    console.error(error);
    showMessage(toast, "danger", `Export failed. ${friendlyError(error)}`);
  } finally {
    setBusy(button, false);
  }
}

// =============================================================================
//  Connect all the buttons (done once, the first time an editor logs in)
// =============================================================================
function wireUpEditorTools() {
  // Filters
  document.querySelectorAll('input[name="admin-when"]').forEach((radio) =>
    radio.addEventListener("change", () => {
      filters.when = radio.value;
      renderTable();
    }));
  let timer;
  $("admin-search").addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.search = $("admin-search").value;
      renderTable();
    }, 200);
  });
  $("refresh").addEventListener("click", async () => {
    await loadSessions();
    showMessage(toast, "success", "The list is up to date.", 2000);
  });

  // Table: edit / delete buttons, status dropdowns, tapping a row
  $("add-session").addEventListener("click", () => openSessionModal(null));
  const body = $("admin-body");
  body.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) {
      const session = findSession(button.dataset.id);
      if (!session) return;
      if (button.dataset.action === "edit") openSessionModal(session);
      else openDeleteModal(session);
      return;
    }
    if (event.target.closest("select, a, button, input")) return;
    const row = event.target.closest("tr[data-id]");
    if (row) openSessionModal(findSession(row.dataset.id));
  });
  body.addEventListener("change", (event) => {
    if (event.target.matches(".tt-status-select")) changeStatus(event.target);
  });

  // Add / edit form
  $("f-status").innerHTML = STATUSES.map((s) => `<option>${s}</option>`).join("");
  $("f-date").addEventListener("input", updateDateHint);
  $("session-form").addEventListener("submit", saveSession);
  $("delete-confirm").addEventListener("click", confirmDelete);

  // Generate Sundays (default: the next 6 months)
  $("gen-from").value = sundayOnOrAfter(todayISO());
  $("gen-to").value = addDays($("gen-from").value, 7 * 26);
  $("gen-from").addEventListener("input", updateGeneratePreview);
  $("gen-to").addEventListener("input", updateGeneratePreview);
  $("generate-form").addEventListener("submit", generateSundays);

  // History (loaded the first time the tab is opened)
  $("tab-btn-history").addEventListener("shown.bs.tab", () => {
    if (!historyLoaded) loadHistory(true);
  });
  $("history-refresh").addEventListener("click", () => loadHistory(true));
  $("history-more").addEventListener("click", () => loadHistory(false));
  $("asof-when").value = toDatetimeLocal(new Date());
  document.querySelectorAll("[data-asof]").forEach((button) =>
    button.addEventListener("click", () => exportAsOf(button)));
}
