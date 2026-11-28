// =============================================================================
//  PUBLIC TIMETABLE PAGE (index.qmd)
// =============================================================================
import { isConfigured, NOT_CONFIGURED_MESSAGE } from "./supabase.js";
import { initAuthBar } from "./auth.js";
import { fetchAllSessions } from "./data.js";
import { exportTimetable } from "./export.js";
import {
  todayISO, addDays, sundayOnOrAfter, formatDate, formatTimeRange, hasDefaultTimes,
  monthKey, monthLabel, filterSessions, describeFilters, escapeHtml, statusBadge,
  showMessage, friendlyError, setBusy, fillConfigText,
} from "./utils.js";

// ----- Page elements ---------------------------------------------------------
const messageBox = document.getElementById("page-message");
const highlight = document.getElementById("highlight");
const tbody = document.getElementById("sessions-body");
const monthSelect = document.getElementById("filter-month");
const searchInput = document.getElementById("filter-search");
const countLabel = document.getElementById("result-count");
const exportButtons = document.querySelectorAll("[data-export]");

// ----- Page state ------------------------------------------------------------
let allSessions = [];   // everything from the database
let shownSessions = []; // what the filters currently show (this is what gets exported)
const filters = { when: "upcoming", month: "", search: "" };

// ----- Start -----------------------------------------------------------------
fillConfigText();

if (!isConfigured) {
  showMessage(messageBox, "warning", NOT_CONFIGURED_MESSAGE);
  tbody.innerHTML = `<tr class="tt-placeholder"><td colspan="6">Not connected yet.</td></tr>`;
  exportButtons.forEach((b) => (b.disabled = true));
} else {
  initAuthBar(document.getElementById("auth-bar"));
  wireUpFilters();
  load();
}

async function load() {
  try {
    allSessions = await fetchAllSessions();
    fillMonthOptions();
    renderHighlight();
    render();
  } catch (error) {
    console.error(error);
    showMessage(messageBox, "danger", `Could not load the timetable. ${friendlyError(error)}`);
    tbody.innerHTML = `<tr class="tt-placeholder"><td colspan="6">
      Could not load the timetable. <button type="button" class="btn btn-sm btn-primary ms-2" id="retry">Try again</button>
    </td></tr>`;
    document.getElementById("retry").addEventListener("click", () => {
      tbody.innerHTML = `<tr class="tt-placeholder"><td colspan="6">Loading the timetable…</td></tr>`;
      load();
    });
  }
}

// ----- "This Sunday / Next Sunday" cards ------------------------------------
function cardLabel(session, index, today) {
  const comingSunday = sundayOnOrAfter(today);
  if (session.session_date === today) return "Today";
  if (session.session_date === comingSunday) return "This Sunday";
  if (session.session_date === addDays(comingSunday, 7)) return "Next Sunday";
  return index === 0 ? "Next session" : "After that";
}

function renderHighlight() {
  const today = todayISO();
  const next = allSessions.filter((s) => s.session_date >= today).slice(0, 2);
  if (!next.length) {
    highlight.innerHTML = `<div class="g-col-12"><div class="card tt-next"><div class="card-body text-body-secondary">
      No upcoming sessions in the timetable yet.</div></div></div>`;
    return;
  }
  highlight.innerHTML = next.map((s, i) => `
    <div class="g-col-12 g-col-md-6">
      <article class="card h-100 tt-next ${i === 0 ? "tt-next-first" : ""}">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <span class="tt-next-label">${cardLabel(s, i, today)}</span>
            ${statusBadge(s.status)}
          </div>
          <div class="tt-next-date">${formatDate(s.session_date)} · ${formatTimeRange(s.start_time, s.end_time)}</div>
          <div class="tt-next-speaker"><i class="bi bi-mic"></i>
            ${s.speaker ? escapeHtml(s.speaker) : `<span class="text-body-secondary">Speaker to be announced</span>`}</div>
          <div class="tt-next-theme">${s.theme ? escapeHtml(s.theme) : `<span class="text-body-secondary">Theme to be announced</span>`}</div>
          ${s.scripture ? `<div class="small"><i class="bi bi-book"></i> ${escapeHtml(s.scripture)}</div>` : ""}
          ${s.moderator ? `<div class="small"><i class="bi bi-person"></i> Moderator: ${escapeHtml(s.moderator)}</div>` : ""}
        </div>
      </article>
    </div>`).join("");
}

// ----- Filters -----------------------------------------------------------------
function fillMonthOptions() {
  const months = [...new Set(allSessions.map((s) => monthKey(s.session_date)))].sort();
  monthSelect.innerHTML = `<option value="">All months</option>` +
    months.map((m) => `<option value="${m}">${monthLabel(m)}</option>`).join("");
  monthSelect.value = months.includes(filters.month) ? filters.month : "";
}

function wireUpFilters() {
  document.querySelectorAll('input[name="when"]').forEach((radio) =>
    radio.addEventListener("change", () => {
      filters.when = radio.value;
      render();
    }));
  monthSelect.addEventListener("change", () => {
    filters.month = monthSelect.value;
    render();
  });
  let timer;
  searchInput.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.search = searchInput.value;
      render();
    }, 200);
  });
  exportButtons.forEach((button) => button.addEventListener("click", () => doExport(button)));
}

// ----- The table -------------------------------------------------------------
function cell(label, value, emptyText = "") {
  const content = value ? escapeHtml(value) : (emptyText ? `<span class="text-body-secondary">${emptyText}</span>` : "");
  // "is-empty" hides the line on phones (only when there is nothing at all to show).
  return `<td data-label="${label}" class="${content ? "" : "is-empty"}">${content}</td>`;
}

function render() {
  const today = todayISO();
  const nextDate = allSessions.find((s) => s.session_date >= today)?.session_date;
  shownSessions = filterSessions(allSessions, filters, { today });

  countLabel.textContent = `${describeFilters(filters)}: ${shownSessions.length} of ${allSessions.length}`;

  if (!shownSessions.length) {
    tbody.innerHTML = `<tr class="tt-placeholder"><td colspan="6">No sessions match these filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = shownSessions.map((s) => `
    <tr class="${s.session_date === nextDate ? "tt-row-next" : ""} ${s.status === "Cancelled" ? "tt-row-cancelled" : ""}">
      <td data-label="Date" class="tt-date">
        ${formatDate(s.session_date)}
        ${hasDefaultTimes(s) ? "" : `<div class="small text-body-secondary">${formatTimeRange(s.start_time, s.end_time)}</div>`}
      </td>
      ${cell("Speaker", s.speaker, "To be announced")}
      ${cell("Theme", s.theme)}
      ${cell("Scripture", s.scripture)}
      ${cell("Moderator", s.moderator)}
      <td data-label="Status">${statusBadge(s.status)}</td>
    </tr>`).join("");
}

// ----- Export ----------------------------------------------------------------
async function doExport(button) {
  if (!shownSessions.length) {
    showMessage(messageBox, "warning", "There is nothing to export. Change the filters so that some sessions are shown.", 6000);
    return;
  }
  setBusy(button, true, "Preparing…");
  try {
    const filename = await exportTimetable(button.dataset.export, shownSessions, {
      subtitle: describeFilters(filters),
    });
    showMessage(messageBox, "success", `Downloaded ${filename}`);
  } catch (error) {
    console.error(error);
    showMessage(messageBox, "danger", `Export failed. ${friendlyError(error)}`);
  } finally {
    setBusy(button, false);
  }
}
