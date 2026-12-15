// Flock & Fund: reading Excel files (.xlsx) for the ChurchTrac imports, in the browser.
//
// ChurchTrac's exports and reports come as CSV or Excel. An Excel file is turned into exactly the rows the CSV
// reader would give for the same data, so everything after this step (column guessing, the gifts and people
// rules, the books server, which takes CSV text) is the same for both:
// - each cell becomes text, trimmed, the way it would read in a CSV saved from Excel;
// - dates Excel stored as dates come out as YYYY-MM-DD, which both readers take whatever order the other
//   dates in the file are in; dates stored as text stay as written;
// - numbers come out plain ("1000", "-84.1"), without the rounding noise floating point adds; amounts stored
//   as text ("$1,000.00", "(20.00)") stay as written, and the readers already know those;
// - rows with nothing in them are dropped, as blank CSV lines are.
//
// The reader is read-excel-file (MIT, https://gitlab.com/catamphetamine/read-excel-file), loaded only when an
// Excel file is chosen so it never adds to the app's first download. Tests: spreadsheet.test.ts.

export type CellValue = string | number | boolean | Date | null | undefined;
export interface Sheet { name: string; rows: string[][] }

export const isExcelName = (name: string) => /\.xlsx$/i.test(name.trim());
export const isOldExcelName = (name: string) => /\.xls$/i.test(name.trim());
export const isCsvName = (name: string) => /\.(csv|txt)$/i.test(name.trim());
/** For <input type="file" accept>. */
export const SPREADSHEET_ACCEPT = ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const pad = (n: number) => String(n).padStart(2, "0");

/** One cell as the text a CSV saved from the same sheet would hold. */
export function cellText(v: CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    // read-excel-file gives a date cell as midnight UTC of that day; the UTC parts are the day Excel shows.
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    if (Number.isInteger(v)) return String(v);
    // 0.1 + 0.2 is stored as 0.30000000000000004; ten places keeps every real cent and drops the noise.
    return String(Number(v.toFixed(10)));
  }
  return String(v).trim();
}

/** A sheet's cells as text rows, with empty rows left out. */
export function sheetRows(data: CellValue[][]): string[][] {
  const rows: string[][] = [];
  for (const r of data || []) {
    const row = (r || []).map(cellText);
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

/** Rows back to CSV text (quoted where needed), for the books server, which reads CSV. */
export function toCsv(rows: string[][]): string {
  const q = (c: string) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, "\"\"")}"` : c);
  return rows.map((r) => r.map(q).join(",")).join("\r\n");
}

/** Every sheet in an .xlsx file, as text rows. Throws a plain-language error when the file can't be read. */
export async function readExcel(file: Blob | ArrayBuffer): Promise<Sheet[]> {
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  let sheets: { sheet: string; data: CellValue[][] }[];
  try {
    sheets = await readXlsxFile(file, { worker: false });
  } catch {
    throw new Error("We couldn't read that Excel file. Open it in Excel and save it again as .xlsx (or as CSV), then choose it here.");
  }
  return sheets.map((s) => ({ name: s.sheet, rows: sheetRows(s.data) }));
}

/**
 * A chosen CSV or Excel file as sheets of text rows (a CSV file is one sheet). `parseCsv` is the import's own
 * CSV reader, so a CSV file comes out exactly as before. Throws a plain-language error for other files.
 */
export async function readSpreadsheet(file: File, parseCsv: (text: string) => string[][]): Promise<Sheet[]> {
  if (isExcelName(file.name)) return readExcel(file);
  if (isOldExcelName(file.name)) throw new Error("That's an older Excel file (.xls). Open it in Excel and save it as .xlsx or as CSV, then choose it here.");
  if (!isCsvName(file.name)) throw new Error("Please choose a CSV or Excel (.xlsx) file.");
  return [{ name: "", rows: parseCsv(await file.text()) }];
}
