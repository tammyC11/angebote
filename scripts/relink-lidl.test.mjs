import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { matchPages, relinkLidl } from "./relink-lidl.mjs";

const OLD = "aktionsprospekt-30-11-2026-05-12-2026-3bde78";
const NEW = "aktionsprospekt-30-11-2026-05-12-2026-103c56";
const OTHER = "aktionsprospekt-30-11-2026-05-12-2026-aaaaaa";
const doc = () => ({
  source: {
    flyer_url: `https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=${OLD}&region_id=0&region_code=0`,
    offer_start: "2026-11-30",
    offer_end: "2026-12-05",
  },
  products: [
    { product: "Schweinefilet", brand: "Metzgerfrisch", page: 2 },
    { product: "Clementinen", brand: null, page: 3 },
  ],
});
const flyer = (...texts) => ({ pages: texts.map((keyWords, i) => ({ number: i + 1, keyWords })) });
const REPLACEMENT = flyer("Titel", "Metzger­frisch Schweinefilet", "Werbung", "Clementinen Spanien");
const listing = (...ids) => ids.map((id) => `<a href="https://www.lidl.de/l/prospekte/${id}/ar/0" data-track-name="Aktionsprospekt">`).join("");

/** Fake lidl.de + leaflet API: `online` maps identifier → flyer (or an HTTP status). */
const fakeFetch = (listed, online) => async (url) => {
  const id = URL.parse(url).searchParams.get("flyer_identifier");
  if (!id) return new Response(listing(...listed));
  const f = online[id] ?? 404;
  return typeof f === "number" ? new Response("no", { status: f }) : Response.json({ flyer: f });
};

async function run(fetchImpl, start = doc()) {
  const dir = await mkdtemp(path.join(tmpdir(), "lidl-"));
  const file = path.join(dir, "a.json");
  await writeFile(file, JSON.stringify(start));
  const changed = await relinkLidl({ dir, fetchImpl, log: () => {} });
  return { changed, source: JSON.parse(await readFile(file, "utf8")).source };
}

test("matchPages: follows products to the page they moved to", () => {
  assert.deepEqual(matchPages(doc().products, REPLACEMENT), { share: 1, pages: { 3: 4 } });
  assert.equal(matchPages(doc().products, flyer("Akkuschrauber")).share, 0);
});

test("relinkLidl: a flyer that is still online is left alone", async () => {
  const { changed, source } = await run(fakeFetch([OLD], { [OLD]: REPLACEMENT }));
  assert.deepEqual(changed, []);
  assert.equal(source.web, undefined);
});

test("relinkLidl: a replaced flyer is linked to the same week's flyer that has its products", async () => {
  const { source } = await run(fakeFetch([OTHER, NEW], { [OTHER]: flyer("Akkuschrauber"), [NEW]: REPLACEMENT }));
  assert.deepEqual(source.web, { flyer: NEW, pages: { 3: 4 } });
  assert.match(source.flyer_url, new RegExp(OLD), "where the data came from is kept");
});

test("relinkLidl: gone without a replacement → overview; flyers of other weeks are not used", async () => {
  const { source } = await run(fakeFetch(["aktionsprospekt-07-12-2026-12-12-2026-4b4314"], {}));
  assert.deepEqual(source.web, { flyer: null });
});

test("relinkLidl: the original coming back removes the override", async () => {
  const start = doc();
  start.source.web = { flyer: null };
  const { source } = await run(fakeFetch([OLD], { [OLD]: REPLACEMENT }), start);
  assert.equal(source.web, undefined);
});

test("relinkLidl: an error other than 404 changes nothing", async () => {
  await assert.rejects(run(fakeFetch([NEW], { [OLD]: 403 })), /HTTP 403/);
});
