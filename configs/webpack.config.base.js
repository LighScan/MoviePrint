/**
 * Shared Webpack 5 configuration for the browser renderer.
 */

import path from 'path';
import webpack from 'webpack';
import { dependencies as externals } from '../app/package.json';

export default {
  externals: Object.keys(externals || {}),

  module: {
    rules: [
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
      fs: false
    },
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
