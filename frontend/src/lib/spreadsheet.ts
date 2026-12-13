// Lecture d'un fichier Excel (.xlsx) ou CSV dans le navigateur, sans bibliothèque externe :
// un .xlsx est une archive ZIP de fichiers XML, décompressée avec DecompressionStream.
// Renvoie la première feuille sous forme de tableau de lignes (texte de chaque cellule).

const MAX_BYTES = 10 * 1024 * 1024;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Fichiers de l'archive ZIP (lus via le répertoire central, à la fin du fichier).
async function unzip(buffer: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("Ce fichier n'est pas un fichier Excel (.xlsx) valide.");
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const files = new Map<string, () => Promise<string>>();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("Fichier Excel endommagé.");
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    files.set(name, async () => {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = bytes.subarray(start, start + size);
      if (method === 0) return decoder.decode(raw);
      if (method === 8) return decoder.decode(await inflateRaw(raw));
      throw new Error("Format de compression Excel non pris en charge.");
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const xml = (source: string) => new DOMParser().parseFromString(source, "application/xml");
const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS("*", tag));
const textOf = (node: Element) => all(node, "t").map((t) => t.textContent || "").join("");

// « AB12 » → 27 (index de colonne, à partir de 0).
function columnIndex(ref: string) {
  const letters = (ref.match(/^[A-Z]+/i)?.[0] || "A").toUpperCase();
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

async function readXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buffer);
  const read = async (path: string) => (files.has(path) ? files.get(path)!() : null);

  // Première feuille du classeur (dans l'ordre des onglets).
  let sheetPath = "xl/worksheets/sheet1.xml";
  const workbook = await read("xl/workbook.xml");
  const rels = await read("xl/_rels/workbook.xml.rels");
  if (workbook && rels) {
    const firstSheet = all(xml(workbook), "sheet")[0];
    const relId = firstSheet?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || firstSheet?.getAttribute("r:id");
    const target = all(xml(rels), "Relationship").find((r) => r.getAttribute("Id") === relId)?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = await read(sheetPath);
  if (!sheet) throw new Error("Aucune feuille trouvée dans ce fichier Excel.");

  const sharedSource = await read("xl/sharedStrings.xml");
  const shared = sharedSource ? all(xml(sharedSource), "si").map(textOf) : [];

  const rows: string[][] = [];
  for (const row of all(xml(sheet), "row")) {
    const cells: string[] = [];
    all(row, "c").forEach((cell, position) => {
      const ref = cell.getAttribute("r");
      const index = ref ? columnIndex(ref) : position;
      const type = cell.getAttribute("t");
      const value = all(cell, "v")[0]?.textContent ?? "";
      let content = value;
      if (type === "s") content = shared[Number(value)] ?? "";
      else if (type === "inlineStr") content = textOf(cell);
      else if (type === "b") content = value === "1" ? "Oui" : "Non";
      cells[index] = content.trim();
    });
    rows.push(Array.from(cells, (value) => value ?? ""));
  }
  return rows;
}

function readCsv(content: string): string[][] {
  const textContent = content.replace(/^﻿/, "");
  const firstLine = textContent.split(/\r?\n/)[0] || "";
  const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < textContent.length; i += 1) {
    const char = textContent[i];
    if (quoted) {
      if (char === '"' && textContent[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell.trim()); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && textContent[i + 1] === "\n") i += 1;
      row.push(cell.trim()); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

export async function readSpreadsheet(file: File): Promise<string[][]> {
  if (file.size > MAX_BYTES) throw new Error("Fichier trop lourd (10 Mo maximum).");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return readCsv(await file.text());
  if (name.endsWith(".xlsx")) return readXlsx(await file.arrayBuffer());
  if (name.endsWith(".xls")) throw new Error("Ancien format Excel (.xls) : dans Excel, faites « Enregistrer sous » → « Classeur Excel (.xlsx) ».");
  throw new Error("Choisissez un fichier Excel (.xlsx) ou CSV.");
}

// Télécharge un fichier CSV (séparateur « ; », BOM UTF-8 : s'ouvre directement dans Excel avec les accents).
export function downloadCsv(fileName: string, rows: string[][]) {
  const cell = (value: string) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
