export type ConstructionBookLine = {
  id: string;
  description: string;
  count: string;
  length: string;
  width: string;
  height: string;
};

export type ConstructionBookEntryPayload = {
  cost_sheet_item_id: string;
  lines: ConstructionBookLine[];
};

const MAX_LINES_PER_ITEM = 80;
const MAX_TEXT_LENGTH = 500;

function cleanText(value: unknown, maxLength = MAX_TEXT_LENGTH) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanNumericText(value: unknown) {
  return String(value ?? "")
    .trim()
    .replace(",", ".")
    .replace(/[^\d.+\-*/() ]/g, "")
    .slice(0, 80);
}

export function normalizeConstructionBookLine(
  value: unknown,
  index: number
): ConstructionBookLine {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const id = cleanText(source.id, 80) || `line-${index + 1}`;
  return {
    id,
    description: cleanText(source.description),
    count: cleanNumericText(source.count),
    length: cleanNumericText(source.length),
    width: cleanNumericText(source.width),
    height: cleanNumericText(source.height)
  };
}

export function normalizeConstructionBookEntries(
  value: unknown
): ConstructionBookEntryPayload[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      const source = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
      const itemId = cleanText(source.cost_sheet_item_id, 80);
      const rawLines = Array.isArray(source.lines) ? source.lines : [];
      return {
        cost_sheet_item_id: itemId,
        lines: rawLines
          .slice(0, MAX_LINES_PER_ITEM)
          .map((line, index) => normalizeConstructionBookLine(line, index))
      };
    })
    .filter((entry) => entry.cost_sheet_item_id.length > 0);
}

export function toSheetName(value: string, fallback: string) {
  const cleaned = String(value || fallback)
    .replace(/[\[\]*?:/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31);
  return cleaned || fallback.slice(0, 31);
}

export function safeArithmeticExpression(value: string) {
  const expression = value.trim().replace(",", ".");
  if (!expression) return "";
  return /^[\d.+\-*/() ]+$/.test(expression) ? expression : "";
}
