"use client";

import { createContext, useContext, useMemo } from "react";
import { normalizeAmountFormat, type AmountFormat } from "@/lib/utils/money";

type MoneyFormatContextValue = {
  amountFormat: AmountFormat;
  currency: string;
};

const MoneyFormatContext = createContext<MoneyFormatContextValue>({
  amountFormat: "hr",
  currency: "EUR"
});

export function MoneyFormatProvider({
  amountFormat,
  currency,
  children
}: {
  amountFormat: AmountFormat | string;
  currency: string;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({
      amountFormat: normalizeAmountFormat(amountFormat),
      currency: String(currency || "EUR").trim().toUpperCase() || "EUR"
    }),
    [amountFormat, currency]
  );
  return <MoneyFormatContext.Provider value={value}>{children}</MoneyFormatContext.Provider>;
}

export function useMoneyFormat() {
  return useContext(MoneyFormatContext);
}
