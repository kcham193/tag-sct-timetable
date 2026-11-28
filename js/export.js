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

  // The table itself (continues onto more pages automatically)
  window.autoTable(doc, {
    startY: 92,
    head: [columns.map(([heading]) => heading)],
    body: rows.map((s) => columns.map(([, value]) => value(s))),
    margin: { left: margin, right: margin, bottom: 44 },
    styles: { font: "helvetica", fontSize: 9, cellPadding: 4, valign: "top", overflow: "linebreak" },
    headStyles: { fillColor: [31, 78, 121], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [244, 247, 251] },
    columnStyles: { 0: { cellWidth: 84 }, 1: { cellWidth: 86 }, 6: { cellWidth: 62 } },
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
