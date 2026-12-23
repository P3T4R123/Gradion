"use client";

import { useEffect } from "react";

const ENHANCED_ATTR = "data-enhanced-tooltip";
let hintCounter = 0;

function positionPopover(popover: HTMLElement) {
  const viewportPadding = 12;
  const maxWidth = Math.min(288, window.innerWidth - viewportPadding * 2);
  popover.style.maxWidth = `${maxWidth}px`;

  const tryAlignment = (align: "start" | "end" | "center") => {
    popover.dataset.align = align;
    return popover.getBoundingClientRect();
  };

  let rect = tryAlignment("start");
  if (rect.right <= window.innerWidth - viewportPadding) {
    return;
  }

  rect = tryAlignment("end");
  if (rect.left >= viewportPadding) {
    return;
  }

  tryAlignment("center");
}

function closeAllHintPopovers(exceptId?: string) {
  if (typeof document === "undefined") return;

  const buttons = document.querySelectorAll<HTMLButtonElement>(
    ".field-hint-trigger[aria-expanded='true']",
  );

  buttons.forEach((button) => {
    const targetId = button.getAttribute("aria-controls");
    if (!targetId || targetId === exceptId) return;
    const popover = document.getElementById(targetId);
    if (!popover) return;
    button.setAttribute("aria-expanded", "false");
    popover.hidden = true;
  });
}

function enhanceField(field: HTMLElement) {
  const label = field.querySelector(":scope > span");
  const hint = field.querySelector(":scope > .field-hint");

  if (!(label instanceof HTMLElement) || !(hint instanceof HTMLElement)) {
    return;
  }

  if (hint.getAttribute(ENHANCED_ATTR) === "true") {
    return;
  }

  const hintText = hint.textContent?.trim();
  if (!hintText) return;

  hint.setAttribute(ENHANCED_ATTR, "true");
  hint.hidden = true;
  label.classList.add("field-label-row");

  const anchor = document.createElement("span");
  anchor.className = "field-hint-anchor";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "field-hint-trigger";
  button.setAttribute(
    "aria-label",
    `Help for ${label.textContent?.trim() ?? "polje"}`,
  );

  const popoverId = `field-hint-popover-${hintCounter++}`;
  button.setAttribute("aria-controls", popoverId);
  button.setAttribute("aria-expanded", "false");
  button.textContent = "?";

  const popover = document.createElement("div");
  popover.id = popoverId;
  popover.className = "field-hint-popover";
  popover.hidden = true;
  popover.textContent = hintText;

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });

  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const isOpen = button.getAttribute("aria-expanded") === "true";
    if (isOpen) {
      button.setAttribute("aria-expanded", "false");
      popover.hidden = true;
      return;
    }

    closeAllHintPopovers(popoverId);
    button.setAttribute("aria-expanded", "true");
    popover.hidden = false;
    positionPopover(popover);
  });

  anchor.append(button, popover);
  label.append(anchor);
}

function scanForFieldHints(root: ParentNode) {
  const fields = root.querySelectorAll?.(".field");
  fields?.forEach((field) => {
    if (field instanceof HTMLElement) {
      enhanceField(field);
    }
  });
}

export function FieldHintEnhancer() {
  useEffect(() => {
    if (typeof document === "undefined") return;

    scanForFieldHints(document);

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          if (node.matches(".field")) {
            enhanceField(node);
            return;
          }
          scanForFieldHints(node);
        });
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    function handleDocumentClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest(".field-hint-anchor")) return;
      closeAllHintPopovers();
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeAllHintPopovers();
      }
    }

    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      observer.disconnect();
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return null;
}
