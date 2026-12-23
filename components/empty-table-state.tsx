import { term } from "@/lib/ui-glossary";

export function EmptyTableStateRow({
  colSpan,
  message,
}: {
  colSpan: number;
  message?: string;
}) {
  return (
    <tr>
      <td colSpan={colSpan}>
        <div className="table-empty-state">
          <span className="table-empty-state-dot" aria-hidden="true" />
          {message ?? term("emptyTable")}
        </div>
      </td>
    </tr>
  );
}
