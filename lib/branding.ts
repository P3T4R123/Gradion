import { getDefaultAppSettings, getPublicAppSettings } from "@/lib/app-settings";

export function getAppName() {
  return getDefaultAppSettings().app_name;
}

export async function getAppNameLive() {
  const settings = await getPublicAppSettings();
  return settings.app_name;
}
