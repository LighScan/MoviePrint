function normalizeCssDataUris(source) {
  return String(source).replace(
    /(data:[^)]*?);;base64,/gi,
    '$1;base64,'
  );
}

module.exports = function normalizeCssDataUrisLoader(source) {
  if (typeof this.cacheable === 'function') this.cacheable();
  return normalizeCssDataUris(source);
};

module.exports.normalizeCssDataUris = normalizeCssDataUris;
