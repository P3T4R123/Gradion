import { PropsWithChildren } from "react";

export function FilterBar({
  title = "Filter",
  subtitle,
  children
}: PropsWithChildren<{ title?: string; subtitle?: string }>) {
  return (
    <article className="form-shell">
      <div>
        <h3 className="section-title">{title}</h3>
        {subtitle ? <p className="section-subtitle">{subtitle}</p> : null}
      </div>
      {children}
    </article>
  );
}
