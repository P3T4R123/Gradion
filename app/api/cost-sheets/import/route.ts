import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type RawRecord = Record<string, unknown>;

type ParsedImportLine = {
  rowIndex: number;
  lineNo: number;
  itemType: "category" | "section" | "item" | "subitem";
  code: string;
  parentCode: string;
  subLabel: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
};

function normalizeKey(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[_-]/g, "")
    .replace(/[š]/g, "s")
    .replace(/[čć]/g, "c")
    .replace(/[ž]/g, "z")
    .replace(/[đ]/g, "d");
}

function parseLocalizedNumber(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return Number.NaN;

  let normalized = text.replace(/\s/g, "");

  if (normalized.includes(",") && normalized.includes(".")) {
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  normalized = normalized.replace(/[^0-9.-]/g, "");
  if (!normalized || normalized === "-" || normalized === ".") return Number.NaN;

  const num = Number(normalized);
  return Number.isFinite(num) ? num : Number.NaN;
}

function toNumber(value: unknown, fallback = 0) {
  const parsed = parseLocalizedNumber(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getValue(row: RawRecord, aliases: string[]) {
  const map = new Map<string, unknown>();
  for (const [key, value] of Object.entries(row)) {
    map.set(normalizeKey(key), value);
  }
  for (const alias of aliases) {
    const match = map.get(normalizeKey(alias));
    if (match !== undefined) return match;
  }
  return "";
}

function cleanCode(value: unknown) {
  return String(value ?? "").trim().replace(/\s+/g, "");
}

function hasTemplateColumns(rows: RawRecord[]) {
  if (!rows || rows.length === 0) return false;
  const keys = Object.keys(rows[0]).map(normalizeKey);
  const hasType = keys.includes("itemtype") || keys.includes("type") || keys.includes("tip");
  const hasDesc = keys.includes("description") || keys.includes("opis");
  return hasType && hasDesc;
}

function parseRowsTemplate(rows: RawRecord[]) {
  const errors: string[] = [];
  const parsed: ParsedImportLine[] = [];

  rows.forEach((row, idx) => {
    const rowIndex = idx + 2;
    const typeRaw = String(
      getValue(row, ["item_type", "type", "tip", "vrsta", "itemtype"])
    )
      .trim()
      .toLowerCase();
    const itemType =
      typeRaw === "category" || typeRaw === "section" || typeRaw === "subitem"
        ? typeRaw
        : "item";

    const lineNo = Math.max(
      1,
      Math.floor(
        toNumber(getValue(row, ["line_no", "line", "lineno", "rednibroj", "position"]), idx + 1)
      )
    );
    const code = cleanCode(getValue(row, ["code", "sifra"]));
    const parentCode = cleanCode(getValue(row, ["parent_code", "parent", "roditelj"]));
    const subLabel = String(getValue(row, ["sub_label", "sublabel", "oznaka", "podoznaka"]))
      .trim()
      .toLowerCase();
    const description = String(getValue(row, ["description", "opis"])).trim();
    const unit = String(getValue(row, ["unit", "jm", "jedinica"])).trim();
    const quantity = Math.max(0, toNumber(getValue(row, ["quantity", "kolicina"]), 0));
    const unitPrice = Math.max(0, toNumber(getValue(row, ["unit_price", "unitprice", "cijena", "cijenajm"]), 0));

    if (!description) {
      errors.push(`Red ${rowIndex}: description/opis je obavezan.`);
      return;
    }

    if (itemType !== "subitem" && !code) {
      errors.push(`Red ${rowIndex}: code/sifra je obavezna za ${itemType}.`);
      return;
    }

    if (itemType === "subitem" && !parentCode) {
      errors.push(`Red ${rowIndex}: parent_code je obavezan za subitem.`);
      return;
    }

    parsed.push({
      rowIndex,
      lineNo,
      itemType,
      code,
      parentCode,
      subLabel,
      description,
      unit: itemType === "category" || itemType === "section" ? "-" : unit || "kom",
      quantity: itemType === "category" || itemType === "section" ? 0 : quantity,
      unitPrice: itemType === "category" || itemType === "section" ? 0 : unitPrice
    });
  });

  const ordered = parsed
    .map((line, idx) => ({ ...line, _order: idx }))
    .sort((a, b) => (a.lineNo === b.lineNo ? a._order - b._order : a.lineNo - b.lineNo))
    .map(({ _order, ...line }) => line);

  const codeMap = new Map<string, ParsedImportLine>();
  for (const line of ordered) {
    if (line.itemType === "subitem") continue;
    if (codeMap.has(line.code)) {
      errors.push(`Duplikat code vrijednosti: '${line.code}'. Svaki non-subitem code mora biti jedinstven.`);
      continue;
    }
    codeMap.set(line.code, line);
  }

  for (const line of ordered) {
    if (line.itemType !== "subitem") continue;
    const parent = codeMap.get(line.parentCode);
    if (!parent) {
      errors.push(
        `Subitem u redu ${line.rowIndex}: parent_code '${line.parentCode}' ne postoji među non-subitem redovima.`
      );
      continue;
    }
    if (parent.itemType !== "item") {
      errors.push(
        `Subitem u redu ${line.rowIndex}: parent_code '${line.parentCode}' mora ciljati item red (ne category/section).`
      );
    }
  }

  return { lines: ordered, errors };
}

function isLikelyHeaderRow(cells: string[]) {
  const rowNormalized = cells.map(normalizeKey);
  return (
    rowNormalized.includes("code") ||
    rowNormalized.includes("sifra") ||
    rowNormalized.includes("description") ||
    rowNormalized.includes("opis") ||
    rowNormalized.includes("itemtype") ||
    rowNormalized.includes("item_type")
  );
}

function detectUnit(cells: string[]) {
  const unitPattern = /^(kom|m1|m2|m3|m|kg|l|sat|h|dan|set|pausal|paušal|m²|m³)$/i;
  for (let idx = 2; idx < Math.min(cells.length, 7); idx++) {
    const value = String(cells[idx] ?? "").trim();
    if (!value) continue;
    if (Number.isFinite(parseLocalizedNumber(value))) continue;
    if (unitPattern.test(value)) return value;
  }
  return "";
}

function extractQtyPrice(cells: string[]) {
  const numericCandidates: number[] = [];
  for (let idx = 2; idx < cells.length; idx++) {
    const parsed = parseLocalizedNumber(cells[idx]);
    if (Number.isFinite(parsed)) {
      numericCandidates.push(parsed);
    }
  }

  if (numericCandidates.length >= 3) {
    return {
      quantity: Math.max(0, numericCandidates[numericCandidates.length - 3]),
      unitPrice: Math.max(0, numericCandidates[numericCandidates.length - 2])
    };
  }

  if (numericCandidates.length === 2) {
    return {
      quantity: Math.max(0, numericCandidates[0]),
      unitPrice: Math.max(0, numericCandidates[1])
    };
  }

  if (numericCandidates.length === 1) {
    return {
      quantity: Math.max(0, numericCandidates[0]),
      unitPrice: 0
    };
  }

  return { quantity: 0, unitPrice: 0 };
}

function parseLegacyMatrix(matrix: unknown[][]) {
  const errors: string[] = [];
  const parsed: ParsedImportLine[] = [];
  let lastItemCode = "";
  const codeSeenCount = new Map<string, number>();

  for (let idx = 0; idx < matrix.length; idx++) {
    const rowIndex = idx + 1;
    const row = Array.isArray(matrix[idx]) ? matrix[idx] : [];
    const cells = row.map((value) => String(value ?? "").trim());

    if (cells.length === 0 || cells.every((cell) => !cell)) continue;
    if (isLikelyHeaderRow(cells)) continue;

    const first = cells[0] ?? "";
    const second = cells[1] ?? "";
    const third = cells[2] ?? "";
    const unitDetected = detectUnit(cells);
    const { quantity, unitPrice } = extractQtyPrice(cells);
    const hasCostSignal = quantity > 0 || unitPrice > 0 || !!unitDetected;

    const subMatch = /^([a-z])\)\s*(.*)$/i.exec(first);
    const codeMatch = /^(\d+(?:\.\d+)*\.?)(?:\s+|\s*:\s*|\s*-\s*)?(.*)$/i.exec(first);

    if (subMatch) {
      const subLabel = subMatch[1].toLowerCase();
      const description = [subMatch[2], second].filter(Boolean).join(" ").trim();
      if (!lastItemCode) {
        errors.push(`Legacy import red ${rowIndex}: subitem (${subLabel}) nema prethodni item code.`);
        continue;
      }
      if (!description && !hasCostSignal) {
        continue;
      }
      parsed.push({
        rowIndex,
        lineNo: parsed.length + 1,
        itemType: "subitem",
        code: "",
        parentCode: lastItemCode,
        subLabel,
        description: description || "Substavka",
        unit: unitDetected || "kom",
        quantity,
        unitPrice
      });
      continue;
    }

    if (codeMatch) {
      const baseCode = cleanCode(codeMatch[1]);
      let code = baseCode;
      const seen = codeSeenCount.get(baseCode) ?? 0;
      if (seen > 0) {
        code = `${baseCode}#${seen + 1}`;
      }
      codeSeenCount.set(baseCode, seen + 1);

      let description = [codeMatch[2], second].filter(Boolean).join(" ").trim();
      const segments = baseCode.replace(/\.$/, "").split(".").filter(Boolean).length;

      let itemType: ParsedImportLine["itemType"];
      if (segments <= 1) {
        itemType = "category";
      } else if (segments === 2) {
        itemType = hasCostSignal ? "item" : "section";
      } else {
        itemType = "item";
      }

      if (!description) {
        description = itemType === "category" ? `Kategorija ${code}` : `Stavka ${code}`;
      }

      parsed.push({
        rowIndex,
        lineNo: parsed.length + 1,
        itemType,
        code,
        parentCode: "",
        subLabel: "",
        description,
        unit: itemType === "category" || itemType === "section" ? "-" : unitDetected || "kom",
        quantity: itemType === "category" || itemType === "section" ? 0 : quantity,
        unitPrice: itemType === "category" || itemType === "section" ? 0 : unitPrice
      });

      if (itemType === "item") {
        lastItemCode = code;
      } else if (itemType === "category") {
        lastItemCode = "";
      }
      continue;
    }

    const freeTextDescription = [first, second, third]
      .filter((value) => {
        if (!value) return false;
        if (Number.isFinite(parseLocalizedNumber(value))) return false;
        return true;
      })
      .join(" ")
      .trim();

    if (parsed.length > 0) {
      const last = parsed[parsed.length - 1];
      if ((last.itemType === "item" || last.itemType === "subitem") && hasCostSignal) {
        if ((!last.unit || last.unit === "kom") && unitDetected) last.unit = unitDetected;
        if (last.quantity === 0 && quantity > 0) last.quantity = quantity;
        if (last.unitPrice === 0 && unitPrice > 0) last.unitPrice = unitPrice;
        if (freeTextDescription) {
          last.description = `${last.description} ${freeTextDescription}`.trim();
        }
        continue;
      }

      if (freeTextDescription) {
        last.description = `${last.description} ${freeTextDescription}`.trim();
        continue;
      }
    }
  }

  if (parsed.length === 0) {
    errors.push("Legacy parser nije pronašao niti jednu prepoznatljivu stavku.");
  }

  const nonSubCodeMap = new Map<string, ParsedImportLine>();
  for (const line of parsed) {
    if (line.itemType === "subitem") continue;
    if (!line.code) {
      errors.push(`Legacy import red ${line.rowIndex}: non-subitem mora imati code.`);
      continue;
    }
    if (nonSubCodeMap.has(line.code)) {
      errors.push(`Duplikat code vrijednosti u legacy importu: '${line.code}'.`);
      continue;
    }
    nonSubCodeMap.set(line.code, line);
  }

  for (const line of parsed) {
    if (line.itemType !== "subitem") continue;
    const parent = nonSubCodeMap.get(line.parentCode);
    if (!parent) {
      errors.push(`Legacy import red ${line.rowIndex}: parent code '${line.parentCode}' ne postoji.`);
      continue;
    }
    if (parent.itemType !== "item") {
      errors.push(`Legacy import red ${line.rowIndex}: parent '${line.parentCode}' mora biti item.`);
    }
  }

  return {
    lines: parsed,
    errors
  };
}

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin" && profile?.role !== "voditelj") return { ok: false as const };
  return { ok: true as const, userId: user.id };
}

function nextLabel(index: number) {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  return letters[index] ?? "z";
}

function readImportRowsFromWorkbook(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  if (workbook.SheetNames.length === 0) {
    return { rows: [] as RawRecord[], header: {} as RawRecord, matrix: [] as unknown[][] };
  }

  const headerSheetName =
    workbook.SheetNames.find((name) => name.trim().toLowerCase() === "header") ?? "";

  const explicitLines = workbook.SheetNames.find((name) => name.trim().toLowerCase() === "lines");

  const scoreSheet = (sheetName: string) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return { score: -1, matrix: [] as unknown[][] };

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      blankrows: false
    }) as unknown[][];

    let score = matrix.length;
    let codeLike = 0;
    for (const row of matrix.slice(0, 200)) {
      const first = String((Array.isArray(row) ? row[0] : "") ?? "").trim();
      if (/^(\d+(?:\.\d+)*\.?|[a-z]\))$/i.test(first)) codeLike++;
    }
    score += codeLike * 5;
    return { score, matrix };
  };

  const candidateNames = explicitLines ? [explicitLines] : workbook.SheetNames;

  let bestName = candidateNames[0];
  let best = scoreSheet(bestName);
  for (const name of candidateNames.slice(1)) {
    const s = scoreSheet(name);
    if (s.score > best.score) {
      best = s;
      bestName = name;
    }
  }

  if (!explicitLines) {
    // fallback: if best from generic scan is poor, scan all sheets
    for (const name of workbook.SheetNames) {
      const s = scoreSheet(name);
      if (s.score > best.score) {
        best = s;
        bestName = name;
      }
    }
  }

  const linesSheet = workbook.Sheets[bestName];
  const rows = XLSX.utils.sheet_to_json<RawRecord>(linesSheet, { defval: "" });

  const headerRows =
    headerSheetName && workbook.Sheets[headerSheetName]
      ? XLSX.utils.sheet_to_json<RawRecord>(workbook.Sheets[headerSheetName], { defval: "" })
      : [];

  return {
    rows,
    header: headerRows[0] ?? {},
    matrix: best.matrix
  };
}

function readImportRowsFromJson(text: string) {
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) {
    return { rows: parsed as RawRecord[], header: {} as RawRecord };
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const lines =
      (Array.isArray(obj.lines) ? obj.lines : null) ??
      (Array.isArray(obj.LINES) ? obj.LINES : null) ??
      [];
    const header =
      (obj.header && typeof obj.header === "object" ? obj.header : null) ??
      (obj.HEADER && typeof obj.HEADER === "object" ? obj.HEADER : null) ??
      {};

    return {
      rows: (lines as RawRecord[]) ?? [],
      header: (header as RawRecord) ?? {}
    };
  }

  return { rows: [] as RawRecord[], header: {} as RawRecord };
}

export async function POST(request: Request) {
  const auth = await assertAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const formData = (await request.formData()) as unknown as globalThis.FormData;
  const projectId = String(formData.get("project_id") ?? "").trim();
  const explicitName = String(formData.get("name") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const statusRaw = String(formData.get("status") ?? "draft").trim();
  const status = statusRaw === "final" ? "final" : "draft";
  const file = formData.get("file");

  if (!projectId) {
    return NextResponse.json({ error: "project_id je obavezan." }, { status: 400 });
  }

  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "Učitaj datoteku za import." }, { status: 400 });
  }

  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "Datoteka je prevelika (max 10MB)." }, { status: 400 });
  }

  const lowerName = file.name.toLowerCase();
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  let rows: RawRecord[] = [];
  let header: RawRecord = {};
  let matrix: unknown[][] = [];

  try {
    if (lowerName.endsWith(".json")) {
      const parsed = readImportRowsFromJson(Buffer.from(buffer).toString("utf-8"));
      rows = parsed.rows;
      header = parsed.header;
    } else {
      const parsed = readImportRowsFromWorkbook(buffer);
      rows = parsed.rows;
      header = parsed.header;
      matrix = parsed.matrix;
    }
  } catch {
    return NextResponse.json({ error: "Ne mogu pročitati datoteku. Koristi validan JSON/CSV/XLSX format." }, { status: 400 });
  }

  if ((!rows || rows.length === 0) && (!matrix || matrix.length === 0)) {
    return NextResponse.json({ error: "Import datoteka nema redove za obradu." }, { status: 400 });
  }

  const templateLike = hasTemplateColumns(rows);
  let parsed = templateLike ? parseRowsTemplate(rows) : { lines: [] as ParsedImportLine[], errors: [] as string[] };

  if (!templateLike && !lowerName.endsWith(".json")) {
    parsed = parseLegacyMatrix(matrix);
  }

  if (templateLike && parsed.errors.length > 0 && !lowerName.endsWith(".json") && matrix.length > 0) {
    const legacyTry = parseLegacyMatrix(matrix);
    if (legacyTry.lines.length > 0 && legacyTry.errors.length === 0) {
      parsed = legacyTry;
    }
  }

  if (parsed.lines.length === 0 || parsed.errors.length > 0) {
    return NextResponse.json(
      {
        error: "Validacija importa nije prošla.",
        details: parsed.errors.slice(0, 30)
      },
      { status: 400 }
    );
  }

  const headerName = String(
    getValue(header, ["sheet_name", "name", "naziv", "sheetname"])
  ).trim();

  const fallbackName = file.name.replace(/\.[^.]+$/, "").trim() || "Import troškovnik";
  const sheetName = explicitName || headerName || fallbackName;

  const nonSubitems = parsed.lines.filter((line) => line.itemType !== "subitem");
  const codeToId = new Map<string, string>();
  for (const line of nonSubitems) {
    codeToId.set(line.code, crypto.randomUUID());
  }

  const subLabelCounter = new Map<string, number>();
  const normalizedForInsert = parsed.lines.map((line, idx) => {
    if (line.itemType !== "subitem") {
      return {
        id: String(codeToId.get(line.code)),
        position: idx + 1,
        item_type: line.itemType,
        parent_item_id: null as string | null,
        sub_label: null as string | null,
        code: line.code,
        description: line.description,
        unit: line.unit,
        quantity: line.quantity,
        unit_price: line.unitPrice
      };
    }

    const parentId = codeToId.get(line.parentCode) ?? null;
    const counter = subLabelCounter.get(line.parentCode) ?? 0;
    const label = line.subLabel || nextLabel(counter);
    subLabelCounter.set(line.parentCode, counter + 1);

    return {
      id: crypto.randomUUID(),
      position: idx + 1,
      item_type: "subitem" as const,
      parent_item_id: parentId,
      sub_label: label,
      code: "",
      description: line.description,
      unit: line.unit,
      quantity: line.quantity,
      unit_price: line.unitPrice
    };
  });

  if (normalizedForInsert.some((line) => line.item_type === "subitem" && !line.parent_item_id)) {
    return NextResponse.json(
      { error: "Subitem redovi imaju parent_code koji ne postoji među item kodovima." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: createdSheet, error: createSheetError } = await supabase
    .from("cost_sheets")
    .insert({
      project_id: projectId,
      name: sheetName,
      notes: notes || null,
      status,
      created_by: auth.userId
    })
    .select("id")
    .single();

  if (createSheetError || !createdSheet) {
    return NextResponse.json(
      { error: createSheetError?.message ?? "Neuspjelo kreiranje troškovnika." },
      { status: 500 }
    );
  }

  const parentRows = normalizedForInsert
    .filter((line) => line.item_type !== "subitem")
    .map((line) => ({
      ...line,
      cost_sheet_id: createdSheet.id
    }));
  const subRows = normalizedForInsert
    .filter((line) => line.item_type === "subitem")
    .map((line) => ({
      ...line,
      cost_sheet_id: createdSheet.id
    }));

  const { error: parentInsertError } = await supabase
    .from("cost_sheet_items")
    .insert(parentRows);

  if (parentInsertError) {
    await supabase.from("cost_sheets").delete().eq("id", createdSheet.id);
    return NextResponse.json(
      { error: `Neuspješan import (parent redovi): ${parentInsertError.message}` },
      { status: 500 }
    );
  }

  if (subRows.length > 0) {
    const { error: subInsertError } = await supabase
      .from("cost_sheet_items")
      .insert(subRows);
    if (subInsertError) {
      await supabase.from("cost_sheets").delete().eq("id", createdSheet.id);
      return NextResponse.json(
        { error: `Neuspješan import (subitem redovi): ${subInsertError.message}` },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({
    ok: true,
    sheetId: createdSheet.id,
    importedRows: normalizedForInsert.length,
    sheetName
  });
}
