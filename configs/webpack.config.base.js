/**
 * Shared Webpack 5 configuration for the browser renderer.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appManifest = JSON.parse(
  fs.readFileSync(new URL('../app/package.json', import.meta.url), 'utf8')
);

export default {
  externals: Object.keys(appManifest.dependencies || {}),

  module: {
    rules: [
      // Babel Runtime and Semantic UI publish ESM with extensionless relative
      // imports. Match Webpack 4's resolution for dependencies only.
      {
        test: /\.m?js$/,
        include: /node_modules/,
        resolve: {
          fullySpecified: false
        }
      },
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            cacheDirectory: true
          }
        }
      }
    ]
  },

  // face-api.js includes a Node-only adapter as a static dependency. The
  // renderer uses its browser adapter, so do not bundle Node's filesystem.
  resolve: {
    fallback: {
      fs: false,
      path: 'path-browserify'
    },
    // Webpack 4 resolved extensionless ESM imports from dependencies. Keep
    // that behaviour for packages still publishing extensionless subpaths.
    fullySpecified: false,
    extensions: ['.js', '.jsx', '.json'],
    modules: [path.join(__dirname, '..', 'app'), 'node_modules']
  },

  output: {
    path: path.join(__dirname, '..', 'app'),
    library: {
      type: 'commonjs2'
    }
  },

  plugins: [
    new webpack.EnvironmentPlugin({
      NODE_ENV: 'production'
    })
  ]
};
