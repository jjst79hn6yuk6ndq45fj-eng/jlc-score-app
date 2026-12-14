// アプリの動作モード（練習用 / 大会用）とテーマ設定

/** アプリ種別 */
export type AppVariant = 'practice' | 'tournament';

/** アプリバージョン・基準ルール */
export const APP_VERSION = '1.0';
export const RULE_EDITION = '2024公式ルール基準';

/** 現在のビルドバリアント（未指定時は練習用） */
export const APP_VARIANT: AppVariant =
  import.meta.env.VITE_APP_VARIANT === 'tournament' ? 'tournament' : 'practice';

export const IS_TOURNAMENT = APP_VARIANT === 'tournament';
export const IS_PRACTICE = APP_VARIANT === 'practice';

/** ローカル保存キーの接頭辞（練習用は既存データ保護のため空文字、大会用は分離） */
export const STORAGE_PREFIX = IS_TOURNAMENT ? 'ntc_tournament_' : '';

/** 画面タイトルやバッジなどのメタ情報 */
export interface VariantMeta {
  appTitle: string;
  headerIcon: string;
  badgeLabel: string;
  subLabel: string;
  themeColor: string;
}

export const VARIANT_META: VariantMeta = IS_TOURNAMENT
  ? {
      appTitle: 'NTC大会ライブ',
      headerIcon: '🏆',
      badgeLabel: '大会共有',
      subLabel: 'リアルタイム進捗・順位ボード',
      themeColor: '#0f2447',
    }
  : {
      appTitle: 'JLC練習アプリ',
      headerIcon: '🌲',
      badgeLabel: '練習用',
      subLabel: '非公式・個人練習ツール（端末内保存専用）',
      themeColor: '#143624',
    };
