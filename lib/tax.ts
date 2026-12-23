export const STANDARD_VAT_RATE = 0.25;

export function projectIdUsesReverseCharge(
  projectId: string | null | undefined,
  settings: { reverse_charge_project_ids?: string[] } | null | undefined
) {
  return Boolean(projectId && settings?.reverse_charge_project_ids?.includes(projectId));
}

export function projectUsesReverseCharge(project: { reverse_charge?: boolean | null } | null | undefined) {
  return Boolean(project?.reverse_charge);
}

export function vatRateForProject(project: { reverse_charge?: boolean | null } | null | undefined) {
  return projectUsesReverseCharge(project) ? 0 : STANDARD_VAT_RATE;
}

export function vatLabelForProject(project: { reverse_charge?: boolean | null } | null | undefined) {
  return projectUsesReverseCharge(project) ? "Prijenos porezne obveze" : "PDV 25%";
}

export function vatRateForProjectId(
  projectId: string | null | undefined,
  settings: { reverse_charge_project_ids?: string[] } | null | undefined
) {
  return projectIdUsesReverseCharge(projectId, settings) ? 0 : STANDARD_VAT_RATE;
}

export function vatLabelForProjectId(
  projectId: string | null | undefined,
  settings: { reverse_charge_project_ids?: string[] } | null | undefined
) {
  return projectIdUsesReverseCharge(projectId, settings) ? "Prijenos porezne obveze" : "PDV 25%";
}
