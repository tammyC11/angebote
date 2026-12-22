// offer-order.js — the order the list shows offers in: 1. matches a favourite, 2. organic
// ("Bio"), 3. biggest sale first. Offers that tie keep the catalog's order.

(() => {
  // "Bio-Bananen", "BIO", "Bioland", "GutBio", "Naturland"
  const BIO = /\bbio|gutbio|\bdemeter\b|\bnaturland\b|alnatura/iu;

  const isBio = offer => BIO.test([offer.name, offer.brand, ...(offer.badges ?? [])].join(' '));

  /**
   * How much cheaper in %, 0 if unknown. From the two prices the card shows; without an old price,
   * from a printed "-30%".
   */
  function salePercent({ price, originalPrice, discount }) {
    if (price != null && originalPrice > price) return Math.round((1 - price / originalPrice) * 100);
    const printed = /-\s*(\d+)\s*%/.exec(discount ?? '');
    return printed ? Number(printed[1]) : 0;
  }

  /** A sorted copy of `offers`; `isFavorite(offer)` says whether its heart is filled. */
  function defaultOrder(offers, isFavorite) {
    return offers
      .map(offer => ({ offer, favorite: Number(isFavorite(offer)), bio: Number(isBio(offer)), sale: salePercent(offer) }))
      .sort((a, b) => b.favorite - a.favorite || b.bio - a.bio || b.sale - a.sale)
      .map(entry => entry.offer);
  }

  globalThis.offerOrder = { isBio, salePercent, defaultOrder };
})();
