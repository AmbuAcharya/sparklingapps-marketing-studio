import path from "node:path";

/**
 * Returns the writable data root:
 * - In local dev/start: `process.cwd()`
 * - In packaged Electron (.exe / .dmg): `process.env.SPARKLING_USER_DATA` (app.getPath("userData"))
 */
export function getRuntimeRoot(): string {
  return process.env.SPARKLING_USER_DATA?.trim() || process.cwd();
}
