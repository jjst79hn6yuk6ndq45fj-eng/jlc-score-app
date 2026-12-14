import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** ビルドモード（練習用 / 大会用）に応じて index.html のメタ情報・アイコンを自動切替するプラグイン */
function variantHtmlPlugin(isTournament: boolean): Plugin {
  return {
    name: 'variant-html-plugin',
    transformIndexHtml(html) {
      const title = isTournament
        ? 'NTC大会ライブ | JLC日本伐木選手権リアルタイム速報'
        : 'JLC練習アプリ | 日本伐木選手権スコア計算（非公式）';
      const description = isTournament
        ? '日本伐木チャンピオンシップ（JLC）全5種目の大会運営・リアルタイム進捗＆順位速報アプリ。'
        : '日本伐木チャンピオンシップ（JLC）全5種目の非公式・個人練習用スコア計算アプリ。スマホ端末内のみ保存（外部送信なし）・オフライン動作・弱点分析に対応。';
      const themeColor = isTournament ? '#0f2447' : '#143624';
      const appTitle = isTournament ? 'NTC大会' : 'JLC練習';
      const iconHref = isTournament ? './icon-tournament.svg' : './icon-practice.svg';
      const manifestHref = isTournament
        ? './manifest-tournament.webmanifest'
        : './manifest-practice.webmanifest';

      return html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
        .replace(
          /<meta[^>]*name="description"[^>]*\/>/,
          `<meta name="description" content="${description}" />`
        )
        .replace(
          /<meta[^>]*property="og:title"[^>]*\/>/,
          `<meta property="og:title" content="${title}" />`
        )
        .replace(
          /<meta[^>]*property="og:description"[^>]*\/>/,
          `<meta property="og:description" content="${description}" />`
        )
        .replace(
          /<meta name="theme-color" content="[^"]*"\s*\/>/,
          `<meta name="theme-color" content="${themeColor}" />`
        )
        .replace(
          /<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/>/,
          `<meta name="apple-mobile-web-app-title" content="${appTitle}" />`
        )
        .replace(/href="\.\/icon\.svg"/g, `href="${iconHref}"`)
        .replace(/href="\.\/manifest\.webmanifest"/, `href="${manifestHref}"`);
    },
  };
}

// GitHub Pages やサブディレクトリ公開にも対応できるよう相対パス(./)を指定
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isTournament =
    mode === 'tournament' ||
    env.VITE_APP_VARIANT === 'tournament' ||
    process.env.VITE_APP_VARIANT === 'tournament';
  return {
    plugins: [react(), variantHtmlPlugin(isTournament)],
    base: './',
  };
});
