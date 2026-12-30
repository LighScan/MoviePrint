function normalizeCssDataUris(source) {
  return String(source).replace(
    /(data:[^)]*?);;base64,/gi,
    '$1;base64,'
  );
}

module.exports = function normalizeCssDataUrisLoader(source) {
  if (typeof this.cacheable === 'function') this.cacheable();
  let css = normalizeCssDataUris(source);
  // Semantic UI imports Lato from Google even when a local fallback is available.
  if (/semantic-ui-css\/semantic(?:\.min)?\.css$/.test(this.resourcePath)) {
    css = css
      .replace(/@import\s+url\(['"]?https:\/\/fonts\.googleapis\.com\/[^)]*\);/gi, '')
      .replace(/font-family:\s*Lato,/gi, 'font-family:system-ui,');
  }
  return css;
};

module.exports.normalizeCssDataUris = normalizeCssDataUris;
