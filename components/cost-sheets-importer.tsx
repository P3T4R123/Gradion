"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Download links request files from route handlers. */

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";

type ProjectOption = {
  id: string;
  name: string;
};

export function CostSheetsImporter({
  projects,
  defaultProjectId
}: {
  projects: ProjectOption[];
  defaultProjectId?: string;
}) {
  const [projectId, setProjectId] = useState(defaultProjectId || projects[0]?.id || "");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"draft" | "final">("draft");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTemplateGuide, setShowTemplateGuide] = useState(false);
  const [success, setSuccess] = useState<{
    sheetId: string;
    importedRows: number;
    sheetName: string;
  } | null>(null);

  const canSubmit = useMemo(
    () => !!projectId && !!file && !isUploading,
    [projectId, file, isUploading]
  );

  async function onImport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit || !file) return;

    setError(null);
    setSuccess(null);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.set("project_id", projectId);
      formData.set("name", name.trim());
      formData.set("status", status);
      formData.set("notes", notes.trim());
      formData.set("file", file);

      const response = await fetch("/api/cost-sheets/import", {
        method: "POST",
        body: formData
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        const details = Array.isArray(payload?.details) ? ` ${payload.details.join(" | ")}` : "";
        throw new Error(String(payload?.error ?? "Import failed.") + details);
      }

      setSuccess({
        sheetId: String(payload.sheetId),
        importedRows: Number(payload.importedRows ?? 0),
        sheetName: String(payload.sheetName ?? "")
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import error.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <article className="card space-y-4">
      <div className="row-between">
        <div>
          <h3 className="section-title">Import of invoices</h3>
          <p className="section-subtitle">Supported formats: XLSX, CSV, JSON. For the best result, use a template.
          </p>
        </div>
        <div className="row">
          <button type="button" className="secondary" onClick={() => setShowTemplateGuide(true)}>
            View template
          </button>
          <a href="/api/cost-sheets/template?format=xlsx" className="button secondary">
            Template XLSX
          </a>
          <a href="/api/cost-sheets/template?format=csv" className="button secondary">
            Template CSV
          </a>
          <a href="/api/cost-sheets/template?format=json" className="button secondary">
            Template JSON
          </a>
        </div>
      </div>

      <form onSubmit={onImport} className="space-y-3">
        <div className="form-grid">
          <label className="field">
            <span>Project</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
              <option value="" disabled>Select a project
              </option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Name of the bill of costs (optional)</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="If it is empty, it is taken from the template header or file name"
            />
          </label>

          <label className="field">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value === "final" ? "final" : "draft")}>
              <option value="draft">Draft</option>
              <option value="final">Final</option>
            </select>
          </label>
        </div>

        <label className="field">
          <span>Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <label className="field">
          <span>File</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.json"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            required
          />
        </label>

        <div className="row-between">
          <p className="small">Mandatory fields in order: <code>item_type</code>, <code>description</code>, and for non-subitem <code>code</code>.
          </p>
          <button type="submit" disabled={!canSubmit}>
            {isUploading ? "Importing..." : "Import of invoices"}
          </button>
        </div>

        {error ? <p className="danger">{error}</p> : null}
        {success ? (
          <p className="small text-emerald-600">
            Import complete {success.importedRows}lines in the bill of quantities &quot;{success.sheetName}&quot;.
            {" "}
            <Link href={`/cost-sheets/${success.sheetId}`} className="font-semibold">Open it
            </Link>
          </p>
        ) : null}
      </form>

      {showTemplateGuide ? (
        <div className="app-modal" role="dialog" aria-modal="true" aria-label="How the bill of quantities import must look like">
          <button
            type="button"
            className="app-modal-backdrop"
            aria-label="Close the template guide"
            onClick={() => setShowTemplateGuide(false)}
          />
          <div className="app-modal-dialog app-modal-dialog-wide">
            <div className="app-modal-header row-between">
              <div>
                <h4 className="section-title">How the bill of quantities import must look like</h4>
                <p className="section-subtitle">The most accurate format is the `HEADER + LINES&apos; template (XLSX/CSV/JSON).
                </p>
              </div>
              <button type="button" className="secondary" onClick={() => setShowTemplateGuide(false)}>Close
              </button>
            </div>

            <div className="app-modal-body">
              <div className="grid gap-4 md:grid-cols-2">
                <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-sm font-semibold text-slate-900">Mandatory fields (LINES)</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                    <li><code>line_no</code></li>
                    <li><code>item_type</code>: <code>category</code> | <code>section</code> | <code>item</code> | <code>subitem</code></li>
                    <li><code>description</code></li>
                    <li><code>code</code>for a non-subitem</li>
                    <li><code>parent_code</code>for subitem (must target item)</li>
                    <li><code>unit</code>, <code>quantity</code>, <code>unit_price</code></li>
                  </ul>
                </article>

                <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-sm font-semibold text-slate-900">Legacy Excel auto-parser (old style)</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                    <li>Code in the first column: <code>1.</code>, <code>1.1</code>, <code>1.1.1</code>, <code>3.2</code></li>
                    <li>Subitems as <code>a)</code>, <code>b)</code>, <code>c)</code></li>
                    <li>The quantity and price are read from the last numerical columns of the row</li>
                    <li>If the description is broken into multiple lines, the parser tries to merge it</li>
                    <li>It is the most stable without merging cells</li>
                  </ul>
                </article>
              </div>

              <article className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold text-slate-900">Example rows</p>
                <pre className="mt-2 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
{"line_no,item_type,code,parent_code,sub_label,description,unit,quantity,unit_price\n1,category,1.,,,PREPARATION WORKS,-,0,0\n2,section,1.1,1.,,PREPARATION WORKS,-,0,0\n3,item,1.1.1,1.1,,Construction site organization,pc,1,1250\n4,subitem,,1.1.1,a,Fencing and signaling,pc,1,450\n5,subitem,,1.1.1,b,Container and chemical toilet,pc,1,800"}
                </pre>
              </article>

              <div className="mt-4 row">
                <a href="/api/cost-sheets/template?format=xlsx" className="button secondary">Download the XLSX template
                </a>
                <a href="/api/cost-sheets/template?format=csv" className="button secondary">Download the CSV template
                </a>
                <a href="/api/cost-sheets/template?format=json" className="button secondary">Download the JSON template
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
