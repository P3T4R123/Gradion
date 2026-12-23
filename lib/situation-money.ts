type QuantityPriceRow = {
  executed_quantity: number | string | null;
  unit_price: number | string | null;
};

type LineTotalRow = {
  line_total: number | string | null;
};

function toFiniteNumber(value: unknown) {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

/**
 * Situation amounts are rounded per displayed line. All situation totals must
 * then be calculated by summing those integer-cent line amounts.
 */
export function situationAmountToCents(value: unknown) {
  return Math.round((toFiniteNumber(value) + Number.EPSILON) * 100);
}

export function situationLineTotalCents(
  quantity: unknown,
  unitPrice: unknown
) {
  return situationAmountToCents(
    toFiniteNumber(quantity) * toFiniteNumber(unitPrice)
  );
}

export function sumSituationLineTotalsCents(rows: LineTotalRow[]) {
  return rows.reduce(
    (totalCents, row) =>
      totalCents + situationAmountToCents(row.line_total),
    0
  );
}

export function sumSituationQuantityPriceCents(rows: QuantityPriceRow[]) {
  return rows.reduce(
    (totalCents, row) =>
      totalCents +
      situationLineTotalCents(row.executed_quantity, row.unit_price),
    0
  );
}

export function situationDeltaLineCents(
  currentQuantity: unknown,
  previousQuantity: unknown,
  unitPrice: unknown
) {
  return Math.max(
    0,
    situationLineTotalCents(currentQuantity, unitPrice) -
      situationLineTotalCents(previousQuantity, unitPrice)
  );
}
