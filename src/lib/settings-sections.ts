/**
 * Settings section table — single source of truth.
 *
 * Lives outside the component file so both the Settings nav and the
 * `nox://settings?section=…` deep-link validation read the same ids
 * (exporting a non-component from a component file also breaks fast refresh).
 */

export type SettingsSection =
  | "general"
  | "models"
  | "providers"
  | "logs"
  | "interface"
  | "about";

export interface SettingsSectionDef {
  id: SettingsSection;
  label: string;
  group: string;
}

export const SETTINGS_SECTIONS: SettingsSectionDef[] = [
  { id: "general", label: "General", group: "Desktop" },
  { id: "interface", label: "Interface", group: "Desktop" },
  { id: "logs", label: "Logs", group: "Desktop" },
  { id: "models", label: "Models", group: "Server" },
  { id: "providers", label: "Providers", group: "Server" },
  { id: "about", label: "About", group: "Server" },
];

export const SETTINGS_SECTION_IDS: SettingsSection[] = SETTINGS_SECTIONS.map((s) => s.id);
