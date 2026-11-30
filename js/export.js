// =============================================================================
//  Export the timetable as PDF, Excel or CSV.
//  The export libraries are downloaded from a CDN only when someone clicks an
//  export button, so the page itself stays fast on phones.
// =============================================================================
import { CONFIG } from "./config.js";
import { formatDate, formatTimeRange, formatDateTime, fileStamp } from "./utils.js";

// Pinned versions, so an update elsewhere can never break our exports.
const LIBRARIES = {
  jspdf: "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js",
  autotable: "https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.min.js",
  xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
};

// The columns in every export: [heading, how to get the value from a session].
function exportColumns(includeNotes) {
  const columns = [
    ["Date", (s) => formatDate(s.session_date)],
    ["Time", (s) => formatTimeRange(s.start_time, s.end_time)],
    ["Speaker", (s) => s.speaker || ""],
    ["Theme", (s) => s.theme || ""],
    ["Scripture", (s) => s.scripture || ""],
    ["Moderator", (s) => s.moderator || ""],
    ["Status", (s) => s.status || ""],
  ];
  if (includeNotes) columns.push(["Notes", (s) => s.notes || ""]);
  return columns;
}

function tableTitle() {
  return `${CONFIG.className} – Timetable`;
}

// ---------------------------------------------------------------------------
// PDF colours. The main colour is read from the website theme (css/theme.scss),
// so changing $primary there also changes the PDF.
// ---------------------------------------------------------------------------
const FALLBACK_COLOUR = "#5cd65c"; // only used if the page's theme can't be read

/** "#5cd65c" -> [92, 214, 92] (returns null if the text isn't a colour code) */
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function themeColour() {
  const fromPage = typeof document !== "undefined"
    ? getComputedStyle(document.documentElement).getPropertyValue("--bs-primary")
    : "";
  return hexToRgb(fromPage) || hexToRgb(FALLBACK_COLOUR);
}

/** Dark text on light colours, white text on dark colours - whichever is easier to read. */
function readableTextOn([r, g, b]) {
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 150 ? [33, 37, 41] : [255, 255, 255];
}

/** A very light tint of a colour (for the striped rows). */
function tint(rgb, amount = 0.88) {
  return rgb.map((c) => Math.round(c + (255 - c) * amount));
}

// ---------------------------------------------------------------------------
// Building each kind of file. (Kept separate from downloading so they can be
// tested on their own.)
// ---------------------------------------------------------------------------

/** Builds the PDF document. Needs window.jspdf and window.autoTable to be loaded. */
export function buildPdf(rows, { subtitle = "", includeNotes = false } = {}, generatedAt = new Date()) {
  const { jsPDF } = window.jspdf;
  const columns = exportColumns(includeNotes);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const colour = themeColour();               // the site's main colour, e.g. #5cd65c
  const borderColour = [110, 110, 110];       // grey lines around every cell

  // Heading at the top of the first page
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(CONFIG.churchName, margin, 44);
  doc.setFontSize(13);
  doc.text(tableTitle(), margin, 64);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text([CONFIG.meetingTime, subtitle].filter(Boolean).join("  ·  "), margin, 80);
  // A line in the main colour under the heading
  doc.setDrawColor(...colour);
  doc.setLineWidth(2);
  doc.line(margin, 88, pageWidth - margin, 88);

  // The table itself, with borders around every cell ("grid").
  // It continues onto more pages automatically, repeating the heading row.
  window.autoTable(doc, {
    startY: 98,
    theme: "grid",
    head: [columns.map(([heading]) => heading)],
    body: rows.map((s) => columns.map(([, value]) => value(s))),
    margin: { left: margin, right: margin, bottom: 44 },
    styles: {
      font: "helvetica", fontSize: 9, cellPadding: 5, valign: "middle", overflow: "linebreak",
      textColor: [33, 37, 41], lineColor: borderColour, lineWidth: 0.5,
    },
    headStyles: {
      fillColor: colour, textColor: readableTextOn(colour), fontStyle: "bold",
      lineColor: borderColour, lineWidth: 0.5,
    },
    bodyStyles: { fillColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: tint(colour) },
    columnStyles: { 0: { cellWidth: 84, fontStyle: "bold" }, 1: { cellWidth: 86 }, 6: { cellWidth: 62 } },
  });

  // Footer on every page: "Generated on ..." and "Page X of Y"
  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Generated on ${formatDateTime(generatedAt)}`, margin, pageHeight - 20);
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - margin, pageHeight - 20, { align: "right" });
  }
  return doc;
}

/** Builds the Excel workbook. Needs window.XLSX (SheetJS) to be loaded. */
export function buildWorkbook(rows, { subtitle = "", includeNotes = false } = {}, generatedAt = new Date()) {
  const XLSX = window.XLSX;
  const columns = exportColumns(includeNotes);
  const headerRow = 5; // 0-based row number of the column headings
  const sheetRows = [
    [CONFIG.churchName],
    [tableTitle()],
    [[CONFIG.meetingTime, subtitle].filter(Boolean).join(" · ")],
    [`Generated on ${formatDateTime(generatedAt)}`],
    [],
    columns.map(([heading]) => heading),
    ...rows.map((s) => columns.map(([, value]) => value(s))),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
  const widths = { Date: 16, Time: 15, Speaker: 22, Theme: 40, Scripture: 20, Moderator: 20, Status: 11, Notes: 40 };
  sheet["!cols"] = columns.map(([heading]) => ({ wch: widths[heading] || 15 }));
  // Filter arrows on the heading row, so people can sort/filter inside Excel.
  sheet["!autofilter"] = {
    ref: XLSX.utils.encode_range({ s: { r: headerRow, c: 0 }, e: { r: headerRow + rows.length, c: columns.length - 1 } }),
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Timetable");
  return workbook;
}

/** Builds the CSV text (plain table: one heading row, then one row per session). */
export function buildCsv(rows, { includeNotes = false } = {}) {
  const columns = exportColumns(includeNotes);
  const cell = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [
    columns.map(([heading]) => heading),
    ...rows.map((s) => columns.map(([, value]) => value(s))),
  ];
  // A special invisible mark (code 0xFEFF) at the start tells Excel the file is UTF-8, so accents display correctly.
  return String.fromCharCode(0xfeff) + lines.map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// Downloading
// ---------------------------------------------------------------------------
const loading = new Map();

/** Adds a <script> tag for a CDN library (once) and waits for it to load. */
function loadScript(src) {
  if (!loading.has(src)) {
    loading.set(src, new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        loading.delete(src);
        reject(new Error("Could not download the export tool. Please check your internet connection."));
      };
      document.head.appendChild(script);
    }));
  }
  return loading.get(src);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Exports `rows` and starts the download.
 *   format:  "pdf" | "xlsx" | "csv"
 *   options: { subtitle, includeNotes, filePrefix }
 * The file name always contains the date and time, e.g. timetable_2026-11-29_0845.pdf,
 * so every export is kept as a separate version.
 */
export async function exportTimetable(format, rows, options = {}) {
  const generatedAt = new Date();
  const filename = `${options.filePrefix || "timetable"}_${fileStamp(generatedAt)}.${format}`;

  if (format === "pdf") {
    if (!window.jspdf) await loadScript(LIBRARIES.jspdf);
    if (!window.autoTable) await loadScript(LIBRARIES.autotable);
    buildPdf(rows, options, generatedAt).save(filename);
  } else if (format === "xlsx") {
    if (!window.XLSX) await loadScript(LIBRARIES.xlsx);
    window.XLSX.writeFile(buildWorkbook(rows, options, generatedAt), filename);
  } else if (format === "csv") {
    downloadBlob(new Blob([buildCsv(rows, options)], { type: "text/csv;charset=utf-8" }), filename);
  } else {
    throw new Error(`Unknown export format: ${format}`);
  }
  return filename;
}
