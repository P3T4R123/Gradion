"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { term } from "@/lib/ui-glossary";
import { formatMoney, type AmountFormat } from "@/lib/utils/money";

type ReceiptItem = {
  id: string;
  date: string;
  amount: number;
  category: string;
  projectName: string;
  imageUrl: string;
};

function isPdf(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return url.toLowerCase().split("?")[0].endsWith(".pdf");
  }
}

export default function ReceiptsList({
  receipts,
  amountFormat,
  currency
}: {
  receipts: ReceiptItem[];
  amountFormat: AmountFormat;
  currency: string;
}) {
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptItem | null>(null);
  const money = (value: number) =>
    formatMoney(value, {
      format: amountFormat,
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const rows = useMemo(() => receipts, [receipts]);

  return (
    <>
      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">{term("receiptPlural")}</h3>
          <p className="section-subtitle">Klik na red za pregled dokumenta.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Projekt</th>
                <th className="text-right">Iznos</th>
                <th>Kategorija</th>
                <th>Pregled</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((receipt) => {
                const pdf = isPdf(receipt.imageUrl);

                return (
                  <tr key={receipt.id}>
                    <td>{receipt.date}</td>
                    <td className="font-medium text-slate-900">{receipt.projectName}</td>
                    <td className="num">{money(Number(receipt.amount))}</td>
                    <td>{receipt.category}</td>
                    <td>
                      {pdf ? (
                        <a href={receipt.imageUrl} target="_blank" rel="noreferrer">
                          Otvori PDF
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="thumbnail-button"
                          onClick={() => setSelectedReceipt(receipt)}
                        >
                          <Image
                            src={receipt.imageUrl}
                            alt="Thumbnail računa"
                            width={52}
                            height={52}
                            className="receipt-thumbnail"
                            unoptimized
                          />
                          <span>Otvori pregled</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <EmptyTableStateRow colSpan={5} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      {selectedReceipt ? (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Pregled računa">
          <button
            type="button"
            className="lightbox-backdrop"
            aria-label="Zatvori pregled"
            onClick={() => setSelectedReceipt(null)}
          />
          <div className="lightbox-content card">
            <div className="row-between">
              <h4 className="section-title">{term("receiptSingular")} • {selectedReceipt.projectName}</h4>
              <button type="button" className="secondary" onClick={() => setSelectedReceipt(null)}>
                Zatvori
              </button>
            </div>
            <Image
              src={selectedReceipt.imageUrl}
              alt="Račun"
              width={1200}
              height={900}
              className="receipt-image"
              unoptimized
            />
            <p className="small">
              Ako slika nije čitljiva,{" "}
              <a href={selectedReceipt.imageUrl} target="_blank" rel="noreferrer">
                otvorite je u novoj kartici
              </a>.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
