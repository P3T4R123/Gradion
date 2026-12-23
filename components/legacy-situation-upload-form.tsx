"use client";

import { FormEvent, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ProjectOption = {
  id: string;
  name: string;
};

type Props = {
  projects: ProjectOption[];
  selectedProjectId?: string;
  embedded?: boolean;
};

function sanitizeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function LegacySituationUploadForm({
  projects,
  selectedProjectId = "",
  embedded = false
}: Props) {
  const [isUploading, setIsUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const hasProjects = useMemo(() => (projects ?? []).length > 0, [projects]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasProjects) return;
    setLocalError(null);
    setIsUploading(true);

    try {
      const form = event.currentTarget;
      const formData = new FormData(form);
      const projectId = String(formData.get("project_id") ?? "").trim();
      const archiveTitle = String(formData.get("archive_title") ?? "").trim();
      const totalNetAmount = String(formData.get("total_net_amount") ?? "").trim();
      const paidToDateNet = String(formData.get("paid_to_date_net") ?? "").trim();
      const file = formData.get("archive_pdf");

      if (!projectId || !archiveTitle) {
        setLocalError("Missing project or old progress certificate name.");
        setIsUploading(false);
        return;
      }
      if (!(file instanceof File) || file.size <= 0) {
        setLocalError("Select a PDF document to upload.");
        setIsUploading(false);
        return;
      }
      const lowerName = file.name.toLowerCase();
      const isPdf = lowerName.endsWith(".pdf") || String(file.type ?? "").toLowerCase().includes("pdf");
      if (!isPdf) {
        setLocalError("Only PDF format is allowed.");
        setIsUploading(false);
        return;
      }
      if (file.size > 100 * 1024 * 1024) {
        setLocalError("The PDF is too large. Maximum 100MB for direct upload.");
        setIsUploading(false);
        return;
      }

      const supabase = createClient();
      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser();
      if (authError || !user) {
        window.location.assign("/login");
        return;
      }

      const safeName = sanitizeFileName(file.name);
      const path = `${user.id}/legacy-situations/${projectId}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("receipts")
        .upload(path, file, { cacheControl: "3600", upsert: false });
      if (uploadError) {
        setLocalError(`Upload failed: ${uploadError.message}`);
        setIsUploading(false);
        return;
      }

      const { data: publicData } = supabase.storage.from("receipts").getPublicUrl(path);
      if (!publicData?.publicUrl) {
        setLocalError("The upload went through, but the public link of the document is not available.");
        setIsUploading(false);
        return;
      }

      const payload = new URLSearchParams({
        project_id: projectId,
        archive_title: archiveTitle,
        total_net_amount: totalNetAmount,
        paid_to_date_net: paidToDateNet,
        pdf_url: publicData.publicUrl,
        pdf_size_bytes: String(file.size)
      });

      const response = await fetch("/api/legacy-situations", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
          "x-requested-with": "fetch"
        },
        body: payload.toString()
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; message?: string; redirect?: string }
        | null;

      if (result?.redirect) {
        window.location.assign(result.redirect);
        return;
      }
      if (!response.ok) {
        setLocalError(result?.message || "Failed to save old progress certificate.");
        setIsUploading(false);
        return;
      }

      window.location.assign("/situations?success=Stara+situacija+je+dodana+u+arhivu.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Failed to save old progress certificate.");
      setIsUploading(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className={`form-shell ${embedded ? "!border-0 !bg-transparent !p-0 !shadow-none" : ""}`}
      encType="multipart/form-data"
    >
      {!embedded ? (
        <div>
          <h3 className="section-title">Add old progress certificate (PDF)</h3>
          <p className="section-subtitle">The old progress certificate is attached to the project. Payout fields are calculated automatically.
          </p>
        </div>
      ) : null}

      {localError ? (
        <article className="rounded-xl border border-red-200 bg-red-50 px-3 py-2">
          <p className="danger">{localError}</p>
        </article>
      ) : null}

      <div className="form-grid">
        <label className="field">
          <span>Project</span>
          <select name="project_id" required defaultValue={selectedProjectId || ""} disabled={!hasProjects || isUploading}>
            <option value="" disabled>Select a project
            </option>
            {(projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>The name of the old progress certificate</span>
          <input name="archive_title" required placeholder="eg 2. PS" disabled={isUploading} />
        </label>

        <label className="field">
          <span>Total net value of services (EUR)</span>
          <input name="total_net_amount" type="number" min="0" step="0.01" required placeholder="0.00" disabled={isUploading} />
        </label>

        <label className="field">
          <span>Net paid so far (EUR)</span>
          <input name="paid_to_date_net" type="number" min="0" step="0.01" defaultValue="0" placeholder="0.00" disabled={isUploading} />
        </label>

        <label className="field md:col-span-2">
          <span>PDF document</span>
          <input name="archive_pdf" type="file" accept="application/pdf,.pdf" required disabled={isUploading} />
        </label>
      </div>

      <div className={embedded ? "quick-add-form-footer" : ""}>
        {embedded ? (
          <p className="quick-add-form-note">The PDF is attached to the project and saved in the archive of old progress certificates, separately from the daily list.
          </p>
        ) : null}
        <button type="submit" disabled={isUploading || !hasProjects}>
          {isUploading ? "Uploading..." : "Add the old progress certificate"}
        </button>
      </div>
    </form>
  );
}
