import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

const context = {};
vm.runInNewContext(await readFile(path.join(import.meta.dirname, "favorites-match.js"), "utf8"), context);
const { freshKinds, matches, favoriteDeals } = context.favoriteMatching;

const p = (name, category, brand = null) => ({ name, category, brand });
const kinds = (name, category) => [...freshKinds({ name, category })].sort();

test("fresh food matches by kind, whatever the brand", () => {
  const saved = p("Chiquita Bananen", "fruits");
  assert.ok(matches(p("Bio-Bananen", "fruits"), saved));
  assert.ok(matches(p("Gut&Günstig Bananen", "fruits"), saved));
  assert.ok(!matches(p("Obstwerk Overnight Oats Kirsch-Banane", "pantry"), saved), "another category");
  assert.ok(!matches(p("Clementinen", "fruits"), saved));
});

test("compound names are read by their end", () => {
  assert.deepEqual(kinds("Dattelcherrytomaten", "vegetables"), ["tomate"]);
  assert.deepEqual(kinds("Granatapfel", "fruits"), ["granatapfel"]);
  assert.deepEqual(kinds("EDEKA Herzstücke Tafeläpfel „Magic Star“", "fruits"), ["apfel"]);
  assert.deepEqual(kinds("Bio-Möhren", "vegetables"), kinds("Karotten", "vegetables"));
  assert.deepEqual(kinds("Lauchzwiebeln", "vegetables"), ["lauchzwiebel"]);
  assert.deepEqual(kinds("Obstwerk Früchte-Mix mit Ananas, roten Trauben", "fruits"), []);
});

test("meat is the cut and the animal; fish is the fish", () => {
  assert.ok(matches(p("Schweine-Filet", "meat"), p("Frisches Schweinefilet", "meat")));
  assert.ok(!matches(p("Nackensteak", "meat"), p("Frisches Schweinefilet", "meat")));
  assert.ok(!matches(p("Kalbsfilet", "meat"), p("Frisches Schweinefilet", "meat")));
  assert.deepEqual(kinds("Schweine-Schnitzel oder -Gulasch", "meat"), ["schwein gulasch", "schwein schnitzel"]);
  assert.deepEqual(kinds("Entenbrust/Schweinefilet", "meat"), ["schwein filet"]);
  assert.deepEqual(kinds("Rügenwalder Mühle Vegane Mühlen Schnitzel", "meat"), []);
  assert.ok(matches(p("Lachsfilet-Portionen", "seafood"), p("Frisches Lachssteak", "seafood")));
  assert.ok(!matches(p("Alaska Seelachsfilets", "seafood"), p("Frisches Lachssteak", "seafood")));
});

test("packaged goods need the same brand and name", () => {
  const saved = p("Schokolade", "sweets_snacks", "Milka");
  assert.ok(matches(p("Milka Schokolade", "sweets_snacks"), saved), "brand inside the name");
  assert.ok(!matches(p("Schokolade", "sweets_snacks", "Lindt"), saved));
  assert.ok(!matches(p("Kekse", "sweets_snacks", "Milka"), saved));
});

test("favoriteDeals: this week only, cheapest first per favourite, no doubles", () => {
  const offer = (id, week, retailer, name, price) => ({ id, week, retailer, price, ...p(name, "fruits") });
  const offers = [
    offer("a", "w2", "lidl", "Bananen", 1.5),
    offer("b", "w2", "aldi", "Bio-Bananen", 1.1),
    offer("c", "w2", "lidl", "Bananen", 1.5), // printed twice
    offer("d", "w1", "edeka", "Bananen", 0.5), // another week
    offer("e", "w2", "edeka", "Kiwi Gold", null),
  ];
  const deals = favoriteDeals(offers, "w2", [p("Chiquita Bananen", "fruits"), p("Kiwi, grün", "fruits")]);
  assert.deepEqual([...deals].map((o) => o.id), ["b", "a", "e"]);
  assert.equal(favoriteDeals(offers, "w2", []).length, 0);
});
