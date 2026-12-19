// =============================================================================
//  Small helpers shared by all pages: dates, filtering, messages.
//  (No database code in here - see data.js and auth.js for that.)
// =============================================================================
import { CONFIG } from "./config.js";

export const STATUSES = ["Pending", "Confirmed", "Done", "Cancelled"];

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

// ---------------------------------------------------------------------------
// Dates. The database stores dates as text like "2026-11-29" (year-month-day).
// We always treat them as LOCAL dates so they never shift by a day.
// ---------------------------------------------------------------------------
export function pad2(n) {
  return String(n).padStart(2, "0");
}

/** Date object -> "2026-11-29" */
export function toISODate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** "2026-11-29" -> Date object (midnight, local time) */
export function parseISODate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Today's date as "2026-11-29" */
export function todayISO() {
  return toISODate(new Date());
}

/** "2026-11-29" plus n days -> "2026-12-06" (n can be negative) */
export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function isSunday(iso) {
  return parseISODate(iso).getDay() === 0;
}

/** The first Sunday on or after the given date. */
export function sundayOnOrAfter(iso) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return toISODate(d);
}

/** Every Sunday between two dates (both included), as "YYYY-MM-DD" strings. */
export function sundaysBetween(fromISO, toISO) {
  const list = [];
  for (let d = sundayOnOrAfter(fromISO); d <= toISO; d = addDays(d, 7)) list.push(d);
  return list;
}

/** "2026-11-29" -> "Sun 29 Nov 2026" */
export function formatDate(iso) {
  if (!iso) return "";
  const d = parseISODate(iso);
  return `${DAY_SHORT[d.getDay()]} ${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** "09:30:00" -> "9:30 AM" */
export function formatTime(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  return `${h % 12 === 0 ? 12 : h % 12}:${pad2(m)} ${suffix}`;
}

/** ("09:30:00", "10:30:00") -> "9:30–10:30 AM" */
export function formatTimeRange(start, end) {
  if (!start && !end) return "";
  if (!end) return formatTime(start);
  const a = formatTime(start);
  const b = formatTime(end);
  // Drop the first "AM"/"PM" when both times share it: "9:30–10:30 AM".
  if (a.slice(-2) === b.slice(-2)) return `${a.slice(0, -3)}–${b}`;
  return `${a}–${b}`;
}

/** "09:30:00" -> "09:30" (the format used by <input type="time">) */
export function shortTime(t) {
  return t ? t.slice(0, 5) : "";
}

/** True when a session uses the usual class times from config.js. */
export function hasDefaultTimes(session) {
  return shortTime(session.start_time) === CONFIG.defaultStartTime &&
         shortTime(session.end_time) === CONFIG.defaultEndTime;
}

/** Date object -> "29 Nov 2026, 08:45" */
export function formatDateTime(date) {
  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]} ${date.getFullYear()}, ` +
         `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Date object -> "2026-11-29_0845" (used in export file names) */
export function fileStamp(date) {
  return `${toISODate(date)}_${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/** "2026-11-29" -> "2026-11" */
export function monthKey(iso) {
  return iso.slice(0, 7);
}

/** "2026-11" -> "November 2026" */
export function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return `${MONTH_LONG[m - 1]} ${y}`;
}

// ---------------------------------------------------------------------------
// Filtering the list of sessions (used by both the public and admin pages).
//   filters = { when: "all" | "future" | "past", month: "" | "2026-11", search: "" }
//   "future" includes today, so on a Sunday the class of that day is still shown.
// ---------------------------------------------------------------------------
const SEARCH_FIELDS = ["speaker", "theme", "scripture", "moderator", "status"];

export function filterSessions(sessions, filters, { today = todayISO(), searchNotes = false } = {}) {
  const words = (filters.search || "").toLowerCase().split(/\s+/).filter(Boolean);
  const fields = searchNotes ? [...SEARCH_FIELDS, "notes"] : SEARCH_FIELDS;

  let rows = sessions.filter((s) => {
    if (filters.when === "future" && s.session_date < today) return false;
    if (filters.when === "past" && s.session_date >= today) return false;
    if (filters.month && monthKey(s.session_date) !== filters.month) return false;
    if (words.length) {
      const text = [formatDate(s.session_date), ...fields.map((f) => s[f] || "")].join(" ").toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });

  rows.sort((a, b) => a.session_date.localeCompare(b.session_date));
  if (filters.when === "past") rows.reverse(); // most recent first
  return rows;
}

/** The names of the three choices: All / Future / Past. */
export const WHEN_LABELS = { all: "All Sundays", future: "Future Sundays", past: "Past Sundays" };

/** A short human description of the filters, e.g. "Future Sundays · November 2026". */
export function describeFilters(filters) {
  const parts = [WHEN_LABELS[filters.when] || "Sundays"];
  if (filters.month) parts.push(monthLabel(filters.month));
  if (filters.search) parts.push(`matching "${filters.search.trim()}"`);
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------
// Showing things on the page
// ---------------------------------------------------------------------------

/** Fills every element like <span data-config="churchName"></span> with that value from config.js. */
export function fillConfigText() {
  document.querySelectorAll("[data-config]").forEach((el) => {
    el.textContent = CONFIG[el.dataset.config] ?? "";
  });
}

/** Makes text safe to put inside HTML (stops names like "<b>" breaking the page). */
export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Bootstrap colours for each status badge (soft background, darker text). */
export function statusClass(status) {
  return {
    Pending: "bg-warning-subtle text-warning-emphasis",
    Confirmed: "bg-primary-subtle text-primary-emphasis",
    Done: "bg-secondary-subtle text-secondary-emphasis",
    Cancelled: "bg-danger-subtle text-danger-emphasis",
  }[status] || "bg-secondary-subtle text-secondary-emphasis";
}

/** A small icon in front of each status (icons from https://icons.getbootstrap.com). */
const STATUS_ICONS = {
  Pending: "bi-hourglass-split",
  Confirmed: "bi-check-circle-fill",
  Done: "bi-check2-all",
  Cancelled: "bi-x-circle-fill",
};

export function statusBadge(status) {
  const icon = STATUS_ICONS[status] || "bi-circle";
  return `<span class="badge rounded-pill tt-badge ${statusClass(status)}">` +
    `<i class="bi ${icon}" aria-hidden="true"></i> ${escapeHtml(status)}</span>`;
}

/**
 * The date as shown in the tables: a little calendar box ("NOV 29") with the
 * weekday and year next to it. The time is only shown when it is not the usual one.
 *   extra: more HTML to show after the weekday (for example a "Next" label)
 *   past:  true for dates before today (the calendar box turns grey)
 */
export function dateBlock(session, { extra = "", past = false } = {}) {
  const d = parseISODate(session.session_date);
  const time = hasDefaultTimes(session) ? "" : formatTimeRange(session.start_time, session.end_time);
  return `
    <div class="tt-day">
      <span class="visually-hidden">${formatDate(session.session_date)}${time ? `, ${time}` : ""}</span>
      <div class="tt-cal ${past ? "is-past" : ""}" aria-hidden="true">
        <span class="tt-cal-month">${MONTH_SHORT[d.getMonth()]}</span>
        <span class="tt-cal-day">${d.getDate()}</span>
      </div>
      <div class="tt-day-text">
        <div class="tt-day-name"><span aria-hidden="true">${DAY_LONG[d.getDay()]}</span>${extra}</div>
        <div class="tt-day-sub" aria-hidden="true">${d.getFullYear()}${time ? ` · ${time}` : ""}</div>
      </div>
    </div>`;
}

/**
 * Shows a coloured message box inside `container`.
 *   type: "success" | "danger" | "warning" | "info"
 *   autoHideMs: remove it after this many milliseconds (0 = keep until closed)
 */
export function showMessage(container, type, text, autoHideMs = type === "success" ? 5000 : 0) {
  if (!container) return;
  const box = document.createElement("div");
  box.className = `alert alert-${type} alert-dismissible fade show`;
  box.setAttribute("role", type === "danger" ? "alert" : "status");
  box.innerHTML = `${escapeHtml(text)}
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>`;
  container.replaceChildren(box);
  if (autoHideMs) setTimeout(() => box.remove(), autoHideMs);
}

export function clearMessage(container) {
  if (container) container.replaceChildren();
}

/** Disables a button and shows "Saving..." (or similar) while something runs. */
export function setBusy(button, busy, busyText = "Please wait…") {
  if (!button) return;
  if (busy) {
    button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>${escapeHtml(busyText)}`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
  }
}

/** Turns a database error into a sentence a normal person can act on. */
export function friendlyError(error) {
  if (!error) return "Something went wrong.";
  const msg = error.message || String(error);
  if (error.code === "23505") return "There is already a session on that date. Each date can only be used once.";
  if (error.code === "42501") return "You do not have permission to do that. Is your email on the editors list?";
  if (error.code === "23514") return "One of the values is not allowed (please check the status and times).";
  if (error.code === "22007" || error.code === "22008") return "Please check the date and times - one of them is not valid.";
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return "Could not reach the server. Please check your internet connection and try again.";
  }
  if (/invalid login credentials/i.test(msg)) return "Wrong email or password.";
  if (/email not confirmed/i.test(msg)) return "This account's email address has not been confirmed yet.";
  if (/rate limit|too many requests/i.test(msg) || error.status === 429) {
    return "Too many attempts in a short time. Please wait a while (up to an hour for emails) and try again.";
  }
  return msg;
}
