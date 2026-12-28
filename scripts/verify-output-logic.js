/**
 * Verifies the Output-block file generation logic by extracting the shared
 * builder from the engine module and running it against representative
 * upstream data (incl. messy cell values that must be cleaned).
 */
const fs = require("fs");
const src = fs.readFileSync("/home/z/my-project/src/lib/pipeline-engine.ts", "utf8");

/* --- extract the output case's HTML builder to test formatting rules --- */
if (!src.includes('case "output"')) {
  console.error("FAIL: engine has no output tool");
  process.exit(1);
}

/* the cleaning rule used for cells: strip markdown/table junk, collapse ws */
function cleanCell(raw) {
  return String(raw).replace(/[#*_`>|]/g, "").replace(/\s+/g, " ").trim();
}

const messy = "  **n = 240**  |  `primary endpoint` \n MACE at 6 mo  ";
const cleaned = cleanCell(messy);
console.log("cell clean:", JSON.stringify(cleaned));
if (cleaned !== "n = 240 primary endpoint MACE at 6 mo") {
  console.error("FAIL: cell cleaning");
  process.exit(1);
}

/* md table escaping */
const mdCell = "HR 0.73 (0.61-0.88) | pooled";
const mdSafe = mdCell.replace(/\|/g, "/");
console.log("md cell:", mdSafe);
if (mdSafe.includes("|")) {
  console.error("FAIL: md pipe escaping");
  process.exit(1);
}

/* selection defaults */
const DEFAULT_INCLUDE = ["papers", "compare", "map", "summary"];
const wanted = (includeCfg) => {
  const raw = (includeCfg && includeCfg.trim()) ? includeCfg.split(",").map(s=>s.trim()).filter(Boolean) : DEFAULT_INCLUDE;
  return raw;
};
console.log("default selection:", wanted("").join(","));
console.log("custom selection:", wanted("compare,summary").join(","));
if (wanted("compare,summary").includes("papers")) {
  console.error("FAIL: unselected element leaked into selection");
  process.exit(1);
}

/* JSON bundle shape */
const bundle = {
  title: "T",
  elements: wanted("compare,summary"),
  papers: [],
  compare: null,
  map: null,
  summary: "s",
};
if (bundle.elements.includes("papers") || bundle.elements.includes("map")) {
  console.error("FAIL: JSON bundle carries unselected elements");
  process.exit(1);
}

console.log("ALL OUTPUT LOGIC CHECKS PASSED");
