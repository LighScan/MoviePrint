/**
 * Native macOS renderer build for the Swift/WKWebView host.
 */
import browserRendererConfig from './webpack.config.renderer.prod.babel.js';

const nativeRendererConfig = Object.assign({}, browserRendererConfig, {
  target: 'web',
  entry: {
    renderer: browserRendererConfig.entry.renderer,
  },
  externals: [],
  output: Object.assign({}, browserRendererConfig.output, {
    library: {
      type: 'var',
      name: 'MoviePrintRenderer',
    },
  }),
});

export default nativeRendererConfig;
