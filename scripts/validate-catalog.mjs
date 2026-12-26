import { validateCatalog } from "../js/logic.js";
import { catalog } from "../js/tracks.js";

const report = validateCatalog(catalog);

console.log(JSON.stringify({
  totalTracks: catalog.tracks.length,
  stats: catalog.stats,
  cleanupReport: catalog.cleanupReport,
  errors: report.errors,
  warnings: report.warnings
}, null, 2));

if (report.errors.length > 0) {
  console.error(`\nCatalog validation failed with ${report.errors.length} error(s).`);
  process.exit(1);
}

if (report.warnings.length > 0) {
  console.warn(`\nCatalog has ${report.warnings.length} warning(s) (non-fatal).`);
}
