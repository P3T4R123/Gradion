"use client";

import { useEffect, type RefObject } from "react";

function isEditableElement(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  if (!element) return false;
  if (
    !(element instanceof HTMLInputElement) &&
    !(element instanceof HTMLTextAreaElement) &&
    !(element instanceof HTMLSelectElement)
  ) {
    return false;
  }
  if (element.disabled) return false;
  const input = element as HTMLInputElement;
  if (input.type === "hidden") return false;
  return true;
}

function focusElement(element: Element | null) {
  if (!isEditableElement(element)) return false;
  element.focus();
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const len = element.value.length;
    element.setSelectionRange(len, len);
  }
  return true;
}

function editableFromCell(cell: HTMLTableCellElement | null) {
  if (!cell) return null;
  return cell.querySelector("input, textarea, select");
}

export function useKeyboardGridNavigation(
  tableRef: RefObject<HTMLTableElement | null>,
  enabled = true
) {
  useEffect(() => {
    const table = tableRef.current;
    if (!table || !enabled) return;

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as Element | null;
      if (!isEditableElement(target)) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (target instanceof HTMLTextAreaElement && event.key === "Enter" && !event.shiftKey) {
        // Keep newline behavior in textareas unless user explicitly wants table navigation via Tab/arrows.
        return;
      }

      const cell = target.closest("td") as HTMLTableCellElement | null;
      const row = target.closest("tr") as HTMLTableRowElement | null;
      if (!cell || !row || !row.parentElement) return;
      const rootTable = tableRef.current;
      if (!rootTable) return;

      const rows = Array.from(
        rootTable.querySelectorAll("tbody tr")
      ) as HTMLTableRowElement[];
      const rowIndex = rows.indexOf(row);
      if (rowIndex < 0) return;
      const cellIndex = cell.cellIndex;

      const moveHoriz = (direction: 1 | -1) => {
        const candidates = Array.from(
          row.querySelectorAll("input, textarea, select")
        ).filter((el) => isEditableElement(el));
        const currentIndex = candidates.findIndex((el) => el === target);
        if (currentIndex < 0) return false;
        const next = candidates[currentIndex + direction];
        return focusElement(next ?? null);
      };

      const moveVertical = (direction: 1 | -1) => {
        for (
          let idx = rowIndex + direction;
          idx >= 0 && idx < rows.length;
          idx += direction
        ) {
          const nextRow = rows[idx];
          const nextCell = nextRow.cells.item(cellIndex);
          if (focusElement(editableFromCell(nextCell))) return true;
        }
        return false;
      };

      if (event.key === "Enter") {
        event.preventDefault();
        if (moveHoriz(1)) return;
        for (let idx = rowIndex + 1; idx < rows.length; idx += 1) {
          const next = rows[idx].querySelector("input, textarea, select");
          if (focusElement(next)) return;
        }
        return;
      }

      if (event.key === "ArrowRight") {
        if (moveHoriz(1)) event.preventDefault();
        return;
      }

      if (event.key === "ArrowLeft") {
        if (moveHoriz(-1)) event.preventDefault();
        return;
      }

      if (event.key === "ArrowDown") {
        if (moveVertical(1)) event.preventDefault();
        return;
      }

      if (event.key === "ArrowUp") {
        if (moveVertical(-1)) event.preventDefault();
      }
    }

    table.addEventListener("keydown", onKeyDown);
    return () => {
      table.removeEventListener("keydown", onKeyDown);
    };
  }, [tableRef, enabled]);
}
