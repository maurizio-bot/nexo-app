import path from 'path';
import { fileURLToPath } from 'url';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import CopyWebpackPlugin from 'copy-webpack-plugin';
import webpack from 'webpack';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// NEXO_STORE_WEB=1 (paquete de Google Play): la página va SIN el actualizador propio; en su lugar, src/ui/updater_tienda.js (lo mismo, vacío)
const TIENDA = process.env.NEXO_STORE_WEB === '1';

export default {
  mode: 'production',
  entry: './src/entry.js', // 06-12: idioma primero, luego main.js (src/entry.js)
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'js/[name].[contenthash:8].js',
    chunkFilename: 'js/[name].[contenthash:8].chunk.js',
    clean: true,
    publicPath: './'  // Cambiado de '/' a './' para compatibilidad con Capacitor/Android
  },
  module: {
    rules: [
      {
        test: /\.css$/i,
        use: ['style-loader', 'css-loader']
      },
      {
        test: /\.s[ac]ss$/i,  // Nueva regla para SASS/SCSS
        use: ['style-loader', 'css-loader', 'sass-loader']
      },
      {
        test: /\.(png|svg|jpg|jpeg|gif)$/i,
        type: 'asset/resource',
        generator: {
          filename: 'assets/images/[name].[hash:8][ext]'
        }
      },
      {
        test: /\.(woff|woff2|eot|ttf|otf)$/i,
        type: 'asset/resource',
        generator: {
          filename: 'assets/fonts/[name].[hash:8][ext]'
        }
      }
    ]
  },
  plugins: [
    ...(TIENDA ? [new webpack.NormalModuleReplacementPlugin(/[\\/]updater\.js$/, (r) => { r.request = r.request.replace(/updater\.js$/, 'updater_tienda.js'); })] : []),
    new HtmlWebpackPlugin({
      template: './index.html',  // Cambiado: ahora apunta a index.html (minúscula) en raíz
      filename: 'index.html',
      inject: 'body',
      minify: {
        removeComments: true,
        collapseWhitespace: true,
        removeRedundantAttributes: true,
        removeScriptTypeAttributes: true,
        removeStyleLinkTypeAttributes: true,
        useShortDoctype: true
      }
    }),
    new CopyWebpackPlugin({
      patterns: [
        {
          from: 'src/assets',
          to: 'assets',
          noErrorOnMissing: true
        },
        { from: 'web/(privacidad|terminos).html', to: 'legal/[name][ext]' } // src/ui/legal.js: los mismos textos de la página, dentro de la app
      ]
    })
  ],
  resolve: {
    extensions: ['.js', '.json', '.css', '.scss'],  // Agregado .scss
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@core': path.resolve(__dirname, 'src/core'),
      '@vault': path.resolve(__dirname, 'src/vault'),
      '@stream': path.resolve(__dirname, 'src/stream'),
      '@styles': path.resolve(__dirname, 'src/styles')  // Nuevo alias útil
    }
  },
  optimization: {
    splitChunks: {
      chunks: 'all',
      cacheGroups: {
        vendor: {
          test: /[\\/]node_modules[\\/](?!jsqr[\\/])/, // el lector de QR, en su propio trozo: se carga al abrirlo (qr_verify.js)
          name: 'vendors',
          chunks: 'all'
        },
        styles: {  // Nuevo: separa CSS en chunks optimizados
          name: 'styles',
          test: /\.css$/,
          chunks: 'all',
          enforce: true
        }
      }
    }
  },
  performance: {
    hints: false,  // Desactiva warnings de archivos grandes en desarrollo
    maxEntrypointSize: 512000,
    maxAssetSize: 512000
  }
};
// ES Module fix
