"use client";

import { useEffect, useMemo, useState } from "react";

type ProjectOption = {
  id: string;
  name: string;
};

type CostSheetOption = {
  id: string;
  name: string;
  projectId: string;
  projectName?: string;
};

type ProjectCostSheetSelectorProps = {
  projects: ProjectOption[];
  costSheets: CostSheetOption[];
  projectFieldName: string;
  costSheetFieldName: string;
  defaultProjectId?: string;
  defaultCostSheetId?: string;
  projectLabel?: string;
  costSheetLabel?: string;
  projectHint?: string;
  costSheetHint?: string;
  projectPlaceholder?: string;
  costSheetPlaceholder?: string;
  projectRequired?: boolean;
  costSheetRequired?: boolean;
  includeProjectNameInCostSheetLabel?: boolean;
};

function getVisibleCostSheets(costSheets: CostSheetOption[], projectId: string) {
  if (!projectId) return costSheets;
  return costSheets.filter((sheet) => sheet.projectId === projectId);
}

function normalizeId(value: string | null | undefined) {
  return String(value ?? "").trim();
}

export function ProjectCostSheetSelector({
  projects,
  costSheets,
  projectFieldName,
  costSheetFieldName,
  defaultProjectId = "",
  defaultCostSheetId = "",
  projectLabel = "Projekt",
  costSheetLabel = "Bill of quantities",
  projectHint,
  costSheetHint,
  projectPlaceholder = "Select a project",
  costSheetPlaceholder = "Select the bill of quantities",
  projectRequired = false,
  costSheetRequired = false,
  includeProjectNameInCostSheetLabel = true
}: ProjectCostSheetSelectorProps) {
  const normalizedCostSheets = useMemo(
    () =>
      costSheets.map((sheet) => ({
        ...sheet,
        id: normalizeId(sheet.id),
        projectId: normalizeId(sheet.projectId),
        projectName: sheet.projectName
      })),
    [costSheets]
  );
  const normalizedDefaultProjectId = normalizeId(defaultProjectId);
  const normalizedDefaultCostSheetId = normalizeId(defaultCostSheetId);
  const sheetFromDefault =
    normalizedCostSheets.find((sheet) => sheet.id === normalizedDefaultCostSheetId) ?? null;
  const initialProjectId = normalizedDefaultProjectId || sheetFromDefault?.projectId || "";
  const initialVisibleCostSheets = getVisibleCostSheets(normalizedCostSheets, initialProjectId);
  const initialCostSheetId =
    normalizedDefaultCostSheetId &&
    initialVisibleCostSheets.some((sheet) => sheet.id === normalizedDefaultCostSheetId)
      ? normalizedDefaultCostSheetId
      : initialProjectId
      ? initialVisibleCostSheets[0]?.id ?? ""
      : "";

  const [projectId, setProjectId] = useState(initialProjectId);
  const [costSheetId, setCostSheetId] = useState(initialCostSheetId);

  const visibleCostSheets = useMemo(
    () => getVisibleCostSheets(normalizedCostSheets, projectId),
    [normalizedCostSheets, projectId]
  );

  useEffect(() => {
    if (!projectId) {
      if (costSheetId) {
        setCostSheetId("");
      }
      return;
    }

    if (visibleCostSheets.length === 0) {
      if (costSheetId) {
        setCostSheetId("");
      }
      return;
    }

    const hasSelectedCostSheet = visibleCostSheets.some((sheet) => sheet.id === costSheetId);
    if (!hasSelectedCostSheet) {
      setCostSheetId(visibleCostSheets[0]?.id ?? "");
    }
  }, [projectId, costSheetId, visibleCostSheets]);

  function onProjectChange(nextProjectId: string) {
    const normalizedNextProjectId = normalizeId(nextProjectId);
    const nextVisibleCostSheets = getVisibleCostSheets(normalizedCostSheets, normalizedNextProjectId);
    setProjectId(normalizedNextProjectId);
    setCostSheetId(normalizedNextProjectId ? nextVisibleCostSheets[0]?.id ?? "" : "");
  }

  function onCostSheetChange(nextCostSheetId: string) {
    const normalizedNextCostSheetId = normalizeId(nextCostSheetId);
    const nextSheet =
      normalizedCostSheets.find((sheet) => sheet.id === normalizedNextCostSheetId) ?? null;
    setCostSheetId(normalizedNextCostSheetId);
    if (nextSheet && nextSheet.projectId !== projectId) {
      setProjectId(nextSheet.projectId);
    }
  }

  return (
    <>
      <label className="field">
        <span>{projectLabel}</span>
        <select
          name={projectFieldName}
          required={projectRequired}
          value={projectId}
          onChange={(event) => onProjectChange(event.target.value)}
        >
          <option value="" disabled={projectRequired}>
            {projectPlaceholder}
          </option>
          {projects.map((project) => (
            <option key={project.id} value={normalizeId(project.id)}>
              {project.name}
            </option>
          ))}
        </select>
        {projectHint ? <p className="field-hint">{projectHint}</p> : null}
      </label>

      <label className="field">
        <span>{costSheetLabel}</span>
        <select
          name={costSheetFieldName}
          required={costSheetRequired}
          value={costSheetId}
          onChange={(event) => onCostSheetChange(event.target.value)}
          disabled={visibleCostSheets.length === 0}
        >
          <option value="" disabled={costSheetRequired}>
            {visibleCostSheets.length > 0 ? costSheetPlaceholder : "There is no bill of quantities for the selected project"}
          </option>
          {visibleCostSheets.map((sheet) => (
            <option key={sheet.id} value={sheet.id}>
              {includeProjectNameInCostSheetLabel && sheet.projectName
                ? `${sheet.name} (${sheet.projectName})`
                : sheet.name}
            </option>
          ))}
        </select>
        {costSheetHint ? <p className="field-hint">{costSheetHint}</p> : null}
      </label>
    </>
  );
}
