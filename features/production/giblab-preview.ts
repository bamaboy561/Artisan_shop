import {
  decodeGibLabProject,
  isGibLabProjectXml,
  readGibLabProject,
} from "./giblab-project-read";

export function readWorkshopPreview(bytes: Uint8Array, number: string | null) {
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) return null;
  const xml = decodeGibLabProject(bytes);
  if (!isGibLabProjectXml(xml) || !/<\/project>\s*$/i.test(xml)) return null;
  const summary = readGibLabProject(xml);
  const ids = summary.name?.match(/R-\d+/gi) ?? [];
  if (ids.some((n) => n.toUpperCase() !== number?.toUpperCase())) return null;
  if (!summary.sheets.length || summary.sheets.some((s) => s.sheets <= 0))
    return null;
  return summary;
}

export function canPreviewProject(
  root: string,
  revision: string,
  queuedAt: Date,
  status: string,
) {
  return (
    /^\\\\[^\\]+\\[^\\]+/.test(root) &&
    revision === queuedAt.toISOString() &&
    ["written", "exists"].includes(status)
  );
}
