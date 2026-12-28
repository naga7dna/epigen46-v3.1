import fs from "fs";
const xml = fs.readFileSync("/tmp/jats2.xml", "utf8");

function jatsSections(bodyXml) {
  const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const out = [];
  const secOpen = /<sec[^>]*>/g;
  const tokens = [];
  let t;
  while ((t = secOpen.exec(bodyXml))) tokens.push({ type: "open", index: t.index });
  const secClose = /<\/sec>/g;
  while ((t = secClose.exec(bodyXml))) tokens.push({ type: "close", index: t.index + 6 });
  tokens.sort((a, b) => a.index - b.index);
  const spans = [];
  let depth = 0, start = -1;
  for (const tok of tokens) {
    if (tok.type === "open") { if (depth === 0) start = tok.index; depth++; }
    else { depth--; if (depth === 0 && start >= 0) spans.push([start, tok.index]); }
  }
  console.log("top-level spans:", spans.length);
  // count all p in body
  const pAll = bodyXml.match(/<p[ >][\s\S]*?<\/p>/g) ?? [];
  console.log("all p in body:", pAll.length);
  return out;
}
const body = xml.match(/<body>([\s\S]*)<\/body>/)?.[1] ?? "";
jatsSections(body);
// ALSO: check the fig regex — my figRe requires id="..." — check
const figRe = /<fig[^>]*id="([^"]*)"[^>]*>([\s\S]*?)<\/fig>/g;
let m, count = 0;
while ((m = figRe.exec(xml))) count++;
console.log("figs with id attr:", count);
const figAny = xml.match(/<fig[ >]/g)?.length ?? 0;
console.log("figs total:", figAny);
