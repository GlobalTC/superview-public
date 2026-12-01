/**
 * SuperView OneLiner generator
 */

import { buildOneLinerPhrase } from "./kb/phrases";

export function generateOneLiner(specName: string, specTableUrl: string): string {
  const cleanSpecName = (specName || "").trim();
  const cleanUrl = (specTableUrl || "").trim();
  if (!cleanSpecName) {
    throw new Error("specName is required for OneLiner.");
  }
  if (!cleanUrl) {
    throw new Error("specTableUrl is required for OneLiner.");
  }
  return buildOneLinerPhrase(cleanSpecName, cleanUrl);
}
