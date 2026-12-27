/**
 * Native macOS renderer build.
 *
 * The Electron renderer keeps its Electron target, external modules and worker
 * windows. The Swift/WKWebView app instead needs a browser bundle with all JS
 * dependencies included and only the main React entry point.
 */
import electronRendererConfig from './webpack.config.renderer.prod.babel';

const nativeRendererConfig = Object.assign({}, electronRendererConfig, {
  target: 'web',
  entry: {
    renderer: electronRendererConfig.entry.renderer,
  },
  externals: [],
  output: Object.assign({}, electronRendererConfig.output, {
    libraryTarget: 'var',
    library: 'MoviePrintRenderer',
  }),
});

export default nativeRendererConfig;
