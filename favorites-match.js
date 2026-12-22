// favorites-match.js — which offers of a week are "the same thing" as a saved favourite.
//
// Fresh food (fruit, vegetables, meat, fish, eggs) matches by kind, whatever the brand: a saved
// "Chiquita Bananen" also finds Lidl's "Bananen". The kind is read from the German name, within the
// same category, so "Overnight Oats Kirsch-Banane" (pantry) is not a banana. Meat means the cut and
// the animal: Schweinefilet is not Nackensteak.
// Everything else needs the same brand and name (EDEKA writes the brand inside the name, so the
// words of name + brand are compared together).
// Word matching is not perfect: a fresh food missing from the lists below only matches by name.

(() => {
  // lower case, no umlaut dots ("Äpfel" → "apfel"), ß → ss
  const plain = text => String(text ?? '').toLocaleLowerCase('de-DE').replaceAll('ß', 'ss')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[\u00ad®™*]/g, '');
  const wordsOf = text => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // [kind, stems]. A stem matches the end of a word ("Cherrystrauchtomaten" is a tomato,
  // "Dattelcherrytomaten" is not a date). Longer names come first, so a Granatapfel is no Apfel.
  const PRODUCE = {
    fruits: [['granatapfel'], ['passionsfrucht'], ['apfel'], ['banane'], ['zitrone'], ['orange'], ['mandarine'],
      ['clementine'], ['kiwi'], ['mango'], ['ananas'], ['avocado'], ['traube'], ['himbeere'], ['heidelbeere'],
      ['brombeere'], ['erdbeere'], ['pflaume'], ['dattel', ['datteln']], ['melone'], ['pomelo'], ['litschi'],
      ['nektarine'], ['kaki'], ['birne']],
    vegetables: [['susskartoffel'], ['kartoffel', ['kartoffel', 'kartoffeln', 'drillinge']], ['lauchzwiebel'],
      ['zwiebel'], ['tomate'], ['gurke'], ['paprika'], ['karotte', ['karotte', 'mohre']], ['champignon'],
      ['brokkoli'], ['blumenkohl'], ['rotkohl'], ['spitzkohl'], ['rosenkohl'], ['zucchini'], ['aubergine'],
      ['spinat'], ['feldsalat'], ['eisbergsalat'], ['romana', ['romana', 'romanasalat']], ['basilikum'],
      ['petersilie'], ['spargel'], ['bohne'], ['kurbis'], ['sellerie']],
    eggs: [['ei', ['eier']]],
  };

  // fish: looked for anywhere in a word ("Lachsfilets"), the longer names first
  const FISH = ['lachsforelle', 'raucherlachs', 'seelachs', 'lachs', 'forelle', 'garnele', 'zander', 'kabeljau',
    'dorade', 'wolfsbarsch', 'rotbarsch', 'hering', 'thunfisch', 'makrele', 'heilbutt', 'hummer', 'pangasius'];

  const ANIMALS = [['wildschwein', /wildschwein/], ['schwein', /schwein/], ['rind', /rind|jungbullen|angus/],
    ['hahnchen', /hahnchen|chicken/], ['pute', /pute/], ['ente', /\benten?|entenb|entenk|entens/], ['gans', /gans/],
    ['lamm', /lamm/], ['kalb', /kalb/], ['hirsch', /hirsch/], ['reh', /\breh/]];
  // sausages and cold cuts are one kind whatever the animal
  const SAUSAGES = [['leberkase', /leberkas/], ['leberwurst', /leberwurst/], ['bratwurst', /bratwurst/],
    ['wiener', /wiener(?! art)/], ['salami', /salami|salame/], ['kochschinken', /kochschinken/],
    ['serrano', /serrano/], ['parmaschinken', /parma ?schinken|prosciutto di parma/], ['bacon', /bacon/]];
  const CUTS = [['hackfleisch', /hackfleisch/], ['geschnetzeltes', /geschnetzelt/], ['schnitzel', /schnitzel/],
    ['gulasch', /gulasch/], ['gyros', /gyros/], ['innenfilet', /innenfilet/], ['brustfilet', /brust[ -]?filet/],
    ['filet', /(?<!innen)(?<!brust)(?<!brust )filet/], ['nackensteak', /nackensteak|steaknacken/],
    ['kotelett', /kotelett/], ['minutensteak', /minutensteak/], ['steak', /(?<!nacken)(?<!minuten)steak/],
    ['braten', /braten/], ['keule', /keule|schenkel/], ['flugel', /flugel|wings/]];

  function produceKinds(name, category) {
    // "Früchte-Mix mit Ananas …" or "… mit Blatt": what follows "mit" is not the product
    const found = new Set();
    for (let word of wordsOf(plain(name).split(' mit ')[0])) {
      for (const [kind, stems = [kind]] of PRODUCE[category]) {
        const stem = stems.find(s => [s, s + 'n', s + 'en', s + 's'].some(form => word.endsWith(form)));
        if (stem) {
          found.add(kind);
          word = ''; // one kind per word
        }
      }
    }
    return found;
  }

  function fishKinds(name) {
    const found = new Set();
    for (let word of wordsOf(name)) {
      for (const fish of FISH) {
        if (word.includes(fish)) {
          found.add(fish);
          word = word.replaceAll(fish, ' ');
        }
      }
    }
    return found;
  }

  function meatKinds(name) {
    const found = new Set();
    if (/vegan|vegetar|tofu|tempeh|like meat/.test(plain(name))) return found;
    let animal = '';
    // "Entenbrust/Schweinefilet" are two things; "Schweine-Schnitzel oder -Gulasch" share the animal
    for (const part of plain(name).split(/\/|,| oder /)) {
      const text = part.replace(/(\p{L})-(?=\p{L})/gu, '$1');
      animal = ANIMALS.find(([, re]) => re.test(text))?.[0] ?? animal;
      const sausage = SAUSAGES.find(([, re]) => re.test(text));
      if (sausage) {
        found.add(sausage[0]);
        continue;
      }
      for (const [cut, re] of CUTS) if (re.test(text)) found.add(animal ? animal + ' ' + cut : cut);
    }
    return found;
  }

  /** The kinds of a fresh product, e.g. {"banane"}; empty for packaged goods and unknown foods. */
  function freshKinds({ name, category }) {
    if (PRODUCE[category]) return produceKinds(name, category);
    if (category === 'seafood') return fishKinds(name);
    if (category === 'meat') return meatKinds(name);
    return new Set();
  }

  const sameWords = ({ name, brand }) => [...new Set(wordsOf(name + ' ' + (brand ?? '')))].sort().join(' ');

  function matches(offer, favorite) {
    if (sameWords(offer) === sameWords(favorite)) return true;
    if (offer.category !== favorite.category) return false;
    const kinds = freshKinds(favorite);
    return [...freshKinds(offer)].some(kind => kinds.has(kind));
  }

  const price = offer => offer.price ?? Infinity;

  /**
   * The offers of `week` that match a favourite product ({ name, brand, category }): in the order
   * the favourites were saved, cheapest first for each, every offer once.
   */
  function favoriteDeals(offers, week, favorites) {
    const inWeek = offers.filter(offer => offer.week === week);
    const seen = new Set();
    const deals = [];
    for (const favorite of favorites) {
      for (const offer of inWeek.filter(o => matches(o, favorite)).sort((a, b) => price(a) - price(b) || 0)) {
        // a flyer can print one offer twice (cover and inside page)
        const key = [offer.retailer, sameWords(offer), offer.price].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        deals.push(offer);
      }
    }
    return deals;
  }

  globalThis.favoriteMatching = { freshKinds, matches, favoriteDeals };
})();
