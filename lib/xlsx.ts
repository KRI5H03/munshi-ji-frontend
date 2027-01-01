// A tiny .xlsx writer, no library. An .xlsx is a zip of a few XML files.
// Text goes in as text (never as a formula), money and dates as real numbers Excel can add and sort.

export type Cell = string | number | { date: string } | { text: string; bold: true } | { paise: number; bold?: true } | null;

const xml = (s: string) =>
  s
    // Characters XML does not allow at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 0 -> A, 26 -> AA */
function column(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : column(Math.floor(i / 26) - 1) + column(i % 26);
}

/** Excel counts days from 30 Dec 1899. */
const serial = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569;

function cellXml(cell: Cell, ref: string): string {
  if (cell === null || cell === "") return "";
  if (typeof cell === "number") return `<c r="${ref}"><v>${cell}</v></c>`;
  if (typeof cell === "object" && "date" in cell) return `<c r="${ref}" s="1"><v>${serial(cell.date)}</v></c>`;
  if (typeof cell === "object" && "paise" in cell) return `<c r="${ref}" s="${cell.bold ? 4 : 2}"><v>${cell.paise / 100}</v></c>`;
  const text = typeof cell === "string" ? cell : cell.text;
  return `<c r="${ref}" t="inlineStr"${typeof cell === "string" ? "" : ' s="3"'}><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
// 1,02,514.18: Excel has no Indian grouping of its own, so the pattern depends on the size.
const MONEY = '[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00';

const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="165" formatCode="${xml(MONEY)}"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`;

let table: Uint32Array | undefined;
function crc32(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A zip with its files stored as they are (no squeezing): simple, and every program opens it. */
function zip(files: [name: string, content: string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const header = (size: number, fill: (v: DataView) => void) => {
    const h = new Uint8Array(size);
    fill(new DataView(h.buffer));
    return h;
  };
  for (const [name, content] of files) {
    const n = enc.encode(name);
    const data = enc.encode(content);
    // Shared by both headers: version, flags, method, time, date (1 Jan 1980), crc, sizes, name length.
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true);
      v.setUint16(at + 8, 0x21, true);
      v.setUint32(at + 10, crc32(data), true);
      v.setUint32(at + 14, data.length, true);
      v.setUint32(at + 18, data.length, true);
      v.setUint16(at + 22, n.length, true);
    };
    parts.push(header(30, (v) => (v.setUint32(0, 0x04034b50, true), common(v, 4))), n, data);
    central.push(
      header(46, (v) => (v.setUint32(0, 0x02014b50, true), v.setUint16(4, 20, true), common(v, 6), v.setUint32(42, offset, true))),
      n,
    );
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((sum, p) => sum + p.length, 0);
  const end = header(22, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, files.length, true);
    v.setUint16(10, files.length, true);
    v.setUint32(12, size, true);
    v.setUint32(16, offset, true);
  });
  const out = new Uint8Array(offset + size + end.length);
  let at = 0;
  for (const p of [...parts, ...central, end]) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** `widths` are column widths in characters. */
export type Sheet = { name: string; rows: Cell[][]; widths: number[] };

export function makeWorkbook(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const n = sheets.map((_, i) => i + 1);
  const sheetXml = ({ rows, widths }: Sheet) => {
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
    const body = rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cellXml(c, `${column(x)}${y + 1}`)).join("")}</row>`).join("");
    return `${HEAD}<worksheet xmlns="${MAIN}"><cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
  };
  // A sheet name may not hold these, nor be longer than 31.
  const nameOf = (s: Sheet) => xml(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  return zip([
    [
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${n.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${nameOf(s)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${n.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
}

/** A workbook of one sheet. */
export const makeXlsx = (name: string, rows: Cell[][], widths: number[]): Uint8Array<ArrayBuffer> => makeWorkbook([{ name, rows, widths }]);

export function downloadXlsx(filename: string, bytes: Uint8Array<ArrayBuffer>) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  link.download = filename;
  link.click();
  // Give the browser time to start the download before the address goes away.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
