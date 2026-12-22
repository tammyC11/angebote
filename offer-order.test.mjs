import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

const context = {};
vm.runInNewContext(await readFile(path.join(import.meta.dirname, "offer-order.js"), "utf8"), context);
const { isBio, salePercent, defaultOrder } = context.offerOrder;

test("isBio reads name, brand and badges", () => {
  assert.ok(isBio({ name: "Bio-Bananen" }));
  assert.ok(isBio({ name: "Zitronen", brand: "GutBio" }));
  assert.ok(isBio({ name: "Milch", badges: ["BIO"] }));
  assert.ok(!isBio({ name: "Bananen", brand: null }));
  assert.ok(!isBio({ name: "Probiotischer Drink" }));
});

test("salePercent: the two prices first, else the printed percentage", () => {
  assert.equal(salePercent({ price: 1.5, originalPrice: 2 }), 25);
  assert.equal(salePercent({ price: 2.49, originalPrice: 2.59, discount: "-50% mit Lidl Plus" }), 4);
  assert.equal(salePercent({ price: 1, originalPrice: null, discount: "-30%" }), 30);
  assert.equal(salePercent({ price: 1, discount: "Aktion" }), 0);
  assert.equal(salePercent({ price: null, originalPrice: 2 }), 0);
});

test("favourites first, then bio, then the biggest sale", () => {
  const offers = [
    { id: "plain", name: "Gurke" },
    { id: "sale", name: "Butter", discount: "-40%" },
    { id: "bio", name: "Bio-Gurke" },
    { id: "bioSale", name: "Bio-Milch", discount: "-10%" },
    { id: "fav", name: "Mango" },
    { id: "favBio", name: "Bio-Mango" },
    { id: "plain2", name: "Salz" },
  ];
  const sorted = defaultOrder(offers, (o) => o.id.startsWith("fav"));
  assert.deepEqual([...sorted].map((o) => o.id), ["favBio", "fav", "bioSale", "bio", "sale", "plain", "plain2"]);
  assert.equal(offers[0].id, "plain", "the input is left alone");
});
