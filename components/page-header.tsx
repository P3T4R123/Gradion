import { type ReactNode } from "react";
import { SectionTabs } from "@/components/section-tabs";

type PageTab = {
  href: string;
  label: string;
};

export function PageHeader({
  eyebrow,
  title,
  description,
  focusTitle = "Napomena",
  focusText,
  meta = [],
  tabs = [],
  actions
}: {
  eyebrow?: string;
  title: string;
  description: string;
  focusTitle?: string;
  focusText?: string;
  meta?: string[];
  tabs?: PageTab[];
  actions?: ReactNode;
}) {
  return (
    <header className="page-header-shell">
      <div className="page-header-main">
        <div className="min-w-0 space-y-2">
          <div>
            <h1 className="page-header-title">{title}</h1>
          </div>
        </div>
        {actions ? <div className="page-header-actions">{actions}</div> : null}
      </div>

      <SectionTabs items={tabs} />
    </header>
  );
}
