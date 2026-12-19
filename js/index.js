// =============================================================================
//  PUBLIC TIMETABLE PAGE (index.qmd)
// =============================================================================
import { isConfigured, NOT_CONFIGURED_MESSAGE } from "./supabase.js";
import { initAuthBar } from "./auth.js";
import { fetchAllSessions } from "./data.js";
import { exportTimetable } from "./export.js";
import {
  todayISO, monthKey, monthLabel, filterSessions, describeFilters, escapeHtml, statusBadge,
  dateBlock, showMessage, friendlyError, setBusy, fillConfigText,
} from "./utils.js";

// ----- Page elements ---------------------------------------------------------
const messageBox = document.getElementById("page-message"); // problems loading (top of the page)
const toast = document.getElementById("toast");             // short messages (bottom of the screen)
const tbody = document.getElementById("sessions-body");
const monthSelect = document.getElementById("filter-month");
const searchInput = document.getElementById("filter-search");
const resultTitle = document.getElementById("result-title");
const countLabel = document.getElementById("result-count");
const exportButtons = document.querySelectorAll("[data-export]");

// Keep the message area at the end of <body> so it always floats above the page.
document.body.appendChild(toast);

// ----- Page state ------------------------------------------------------------
let allSessions = [];   // everything from the database
let shownSessions = []; // what the filters currently show (this is exactly what gets downloaded)
// when: "all" | "future" | "past". The list starts with ALL Sundays.
const filters = { when: "all", month: "", search: "" };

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

/** The small numbers on the All / Future / Past buttons (they follow the month and search too). */
function updateCounts(today) {
  for (const when of ["all", "future", "past"]) {
    const n = filterSessions(allSessions, { ...filters, when }, { today }).length;
    document.querySelector(`[data-count="${when}"]`).textContent = n;
  }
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

  updateCounts(today);
  resultTitle.textContent = describeFilters(filters);
  countLabel.textContent = `Showing ${shownSessions.length} of ${allSessions.length}`;
  exportButtons.forEach((b) => (b.disabled = shownSessions.length === 0));

  if (!shownSessions.length) {
    tbody.innerHTML = `<tr class="tt-placeholder"><td colspan="6">
      <i class="bi bi-calendar-x d-block fs-3 mb-1" aria-hidden="true"></i>No Sundays match these filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = shownSessions.map((s) => {
    const isNext = s.session_date === nextDate;
    const label = s.session_date === today ? "Today" : "Next";
    return `
    <tr class="${isNext ? "tt-row-next" : ""} ${s.status === "Cancelled" ? "tt-row-cancelled" : ""}">
      <td data-label="Date" class="tt-date">${dateBlock(s, {
        past: s.session_date < today,
        extra: isNext ? `<span class="badge rounded-pill text-bg-primary tt-next-badge">${label}</span>` : "",
      })}</td>
      ${cell("Speaker", s.speaker, "To be announced")}
      ${cell("Theme", s.theme)}
      ${cell("Scripture", s.scripture)}
      ${cell("Moderator", s.moderator)}
      <td data-label="Status" class="tt-status-cell">${statusBadge(s.status)}</td>
    </tr>`;
  }).join("");
}

// ----- Download (PDF / Excel / CSV) --------------------------------------------
// Only the Sundays shown in the list are downloaded, in the same order.
// The file name says which choice was used, e.g. timetable_past_2026-12-19_0845.pdf
async function doExport(button) {
  if (!shownSessions.length) {
    showMessage(toast, "warning", "There is nothing to download. Change the filters so that some Sundays are shown.", 6000);
    return;
  }
  setBusy(button, true, "Preparing…");
  try {
    const filename = await exportTimetable(button.dataset.export, shownSessions, {
      subtitle: describeFilters(filters),
      filePrefix: `timetable_${filters.when}`,
    });
    const n = shownSessions.length;
    showMessage(toast, "success", `Downloaded ${filename} (${n} Sunday${n === 1 ? "" : "s"}).`);
  } catch (error) {
    console.error(error);
    showMessage(toast, "danger", `Download failed. ${friendlyError(error)}`);
  } finally {
    setBusy(button, false);
  }
}
