/**
 * Browser renderer build shared by the WKWebView macOS host.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';
import { BundleAnalyzerPlugin } from 'webpack-bundle-analyzer';
import { merge } from 'webpack-merge';
import baseConfig from './webpack.config.base.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (process.env.NODE_ENV !== 'production') {
  throw new Error('NODE_ENV must be "production" to build the native renderer.');
}

export default merge(baseConfig, {
  devtool: 'source-map',

  mode: 'production',

  target: 'web',

  experiments: {
    css: true
  },

  entry: {
    renderer: [
      path.join(__dirname, '..', 'app/utils/setPublicPath'),
      path.join(__dirname, '..', 'app/index')
    ]
  },

  output: {
    path: path.join(__dirname, '..', 'app/dist'),
    // CSS files live inside dist/, so their assets must be relative to that
    // folder. The first JS entry resets the runtime public path for JS assets.
    publicPath: './',
    filename: '[name].prod.js',
    cssFilename: '[name].css'
  },

  module: {
    parser: {
      'css/module': {
        namedExports: false
      }
    },

    generator: {
      'css/module': {
        localIdentName: '[name]__[local]__[hash:base64:5]'
      }
    },

    rules: [
      // Stylesheets supplied by dependencies (Semantic UI, Toastify, fonts,
      // and the slider) use global class names and must not be CSS Modules.
      {
        test: /\.css$/i,
        include: /node_modules/,
        type: 'css/auto',
        use: [
          {
            loader: path.resolve(
              __dirname,
              '../scripts/normalize-css-data-uris-loader.cjs'
            )
          }
        ]
      },

      // Preserve MoviePrint's global stylesheet and component CSS Modules.
      {
        test: /\.global\.css$/i,
        type: 'css'
      },
      {
        test: /^((?!\.global).)*\.css$/i,
        exclude: /node_modules/,
        type: 'css/module'
      },

      // Keep Sass support available for future stylesheets, but hand the
      // compiled CSS directly to Webpack's native CSS pipeline.
      {
        test: /\.global\.(scss|sass)$/i,
        type: 'css',
        use: [
          {
            loader: 'sass-loader',
            options: {
              sourceMap: true
            }
          }
        ]
      },
      {
        test: /^((?!\.global).)*\.(scss|sass)$/i,
        type: 'css/module',
        use: [
          {
            loader: 'sass-loader',
            options: {
              sourceMap: true
            }
          }
        ]
      },

      // Fonts and SVGs retain the previous 10 KB inline threshold.
      {
        test: /\.(woff2?|ttf)(\?v=\d+\.\d+\.\d+)?$/i,
        type: 'asset',
        parser: {
          dataUrlCondition: {
            maxSize: 10000
          }
        },
        generator: {
          filename: '[contenthash][ext]'
        }
      },
      {
        test: /\.eot(\?v=\d+\.\d+\.\d+)?$/i,
        type: 'asset/resource',
        generator: {
          filename: '[contenthash][ext]'
        }
      },
      {
        test: /\.svg(\?v=\d+\.\d+\.\d+)?$/i,
        type: 'asset',
        parser: {
          dataUrlCondition: {
            maxSize: 10000
          }
        },
        generator: {
          filename: '[contenthash][ext]'
        }
      },

      // Preserve the previous 8 KB inline threshold for raster images.
      {
        test: /\.(?:ico|gif|png|jpg|jpeg|webp)$/i,
        type: 'asset',
        parser: {
          // A file:// icon taints the WKWebView canvas and blocks image export.
          dataUrlCondition: (source, { filename }) =>
            filename === path.resolve(__dirname, '../resources/icon.png') || source.length <= 8192
        },
        generator: {
          filename: '[contenthash][ext]'
        }
      }
    ]
  },

  // Production Webpack defaults minify JavaScript and native CSS. E2E builds
  // deliberately disable minimization to keep tests and diagnostics readable.
  optimization: {
    // Webpack 5.114 compression miscompiles dnd-kit's manager guard on import.
    // Keep identifier mangling and CSS minification while preserving JS expressions.
    minimize: process.env.E2E_BUILD ? false : { javascript: { compress: false } }
  },

  plugins: [
    new webpack.EnvironmentPlugin({
      NODE_ENV: 'production'
    }),

    new BundleAnalyzerPlugin({
      analyzerMode:
        process.env.OPEN_ANALYZER === 'true' ? 'server' : 'disabled',
      openAnalyzer: process.env.OPEN_ANALYZER === 'true'
    })
  ]
});
