#!/usr/bin/env node
/**
 * relink-lidl — keep the catalog's links to Lidl flyers working.
 *
 *   node scripts/relink-lidl.mjs      # then: npm run build-catalog
 *
 * Lidl takes flyers offline once their week is over, and sometimes replaces a running flyer with a
 * corrected one under a new identifier ("…-05-12-2026-3bde78" → "…-05-12-2026-103c56"). The old web
 * link then says "Der Flyer, den du gesucht hast, kann nicht gefunden werden."
 *
 * For every file in data/lidl/ this checks that the flyer still exists, and records in `source.web`
 * where build-catalog should link instead:
 *   - flyer still online                  → no `source.web`
 *   - replaced by a flyer of the same week → { flyer: "<new identifier>", pages: { old: new } }
 *     (`pages` lists only pages that moved; the products are looked up in the new flyer's page text)
 *   - gone with no replacement            → { flyer: null }: build-catalog links to the flyer overview
 * Only a 404 counts as gone; any other error leaves the file as it is. No Claude calls. Node 22+.
 */
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fetchFlyer } from "./extract-flyer-lidl.mjs";
import { fetchWithRetry } from "./fetch-with-retry.mjs";
import { FLYERS_PAGE, flyerApiUrl, parseAktionsprospekte } from "./find-lidl-flyer-url.mjs";

const MIN_MATCH = 0.5; // share of products that must be found, or it is not a replacement of this flyer
const FOUND = 0.6; // share of a product's words that must be on a page

const words = (s) => (s ?? "").replace(/­/g, "").toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 4);

/**
 * Where did the products of a flyer file go in `flyer` (leaflet API shape)?
 * → { share: 0–1 of products found, pages: { oldPage: newPage } for pages that moved }
 */
export function matchPages(products, flyer) {
  const texts = flyer.pages.map((p) => ({ page: p.number, text: `${p.altText ?? ""} ${p.keyWords ?? ""}`.replace(/­/g, "").toLowerCase() }));
  const byPage = new Map(); // old page → [Set of new pages that show the product]
  let total = 0;
  for (const product of products) {
    const w = words(`${product.product ?? ""} ${product.brand ?? ""}`);
    if (!w.length) continue;
    total++;
    const hits = new Set(texts.filter((t) => w.filter((x) => t.text.includes(x)).length / w.length >= FOUND).map((t) => t.page));
    if (!byPage.has(product.page)) byPage.set(product.page, []);
    byPage.get(product.page).push(hits);
  }
  const pages = {};
  let found = 0;
  for (const [old, list] of byPage) {
    const votes = new Map();
    for (const hits of list) for (const q of hits) votes.set(q, (votes.get(q) ?? 0) + 1);
    if (!votes.size) continue;
    // most products; on a tie the same page number, else the nearest
    const [best, count] = [...votes].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - old) - Math.abs(b[0] - old))[0];
    found += count;
    if (best !== old) pages[old] = best;
  }
  return { share: total ? found / total : 0, pages };
}

/** The flyer, or null if Lidl no longer has it. Other errors are thrown. */
async function lookUp(identifier, fetchImpl) {
  try {
    return await fetchFlyer(flyerApiUrl(identifier), { fetchImpl });
  } catch (err) {
    if (/HTTP 404 /.test(err.message)) return null;
    throw err;
  }
}

/** The new `source.web` for one flyer file: undefined (original link works), or { flyer, pages? }. */
export async function relink(doc, { listed, fetchImpl = fetch }) {
  const original = URL.parse(doc.source?.flyer_url ?? "")?.searchParams.get("flyer_identifier");
  if (!original) return doc.source?.web;
  if (await lookUp(original, fetchImpl)) return undefined;
  const current = doc.source.web?.flyer;
  if (current && (await lookUp(current, fetchImpl))) return doc.source.web;

  const { offer_start: start, offer_end: end } = doc.source;
  let best = null;
  for (const candidate of listed.filter((f) => f.start === start && f.end === end && f.id !== original)) {
    const flyer = await lookUp(candidate.id, fetchImpl);
    if (!flyer) continue;
    const match = matchPages(doc.products ?? [], flyer);
    if (match.share >= MIN_MATCH && (!best || match.share > best.share)) best = { id: candidate.id, ...match };
  }
  return best ? { flyer: best.id, pages: best.pages } : { flyer: null };
}

export async function relinkLidl({ dir = "data/lidl", fetchImpl = fetch, log = console.error } = {}) {
  const res = await fetchWithRetry(FLYERS_PAGE, { fetchImpl });
  const listed = parseAktionsprospekte(await res.text());
  if (!listed.length) throw new Error(`no Aktionsprospekt link found on ${FLYERS_PAGE} (did the page change?)`);

  const changed = [];
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json")).sort()) {
    const file = path.join(dir, name);
    const doc = JSON.parse(await readFile(file, "utf8"));
    const web = await relink(doc, { listed, fetchImpl });
    if (JSON.stringify(web) === JSON.stringify(doc.source?.web)) continue;
    if (web) doc.source.web = web;
    else delete doc.source.web;
    await writeFile(`${file}.tmp`, JSON.stringify(doc, null, 2) + "\n");
    await rename(`${file}.tmp`, file);
    changed.push(name);
    log(`${name}: ${!web ? "original flyer is back" : web.flyer ? `now links to ${web.flyer}` : "flyer is gone; links to the overview"}`);
  }
  log(changed.length ? `${changed.length} flyer files updated` : "all Lidl links unchanged");
  return changed;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  relinkLidl().catch((err) => {
    console.error(`relink-lidl: ${err.message}`);
    process.exit(1);
  });
}
