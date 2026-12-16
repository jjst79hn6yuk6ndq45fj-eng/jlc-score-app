// JLC（日本伐木チャンピオンシップ）得点計算アプリのデータ型定義

/** 競技クラス（JLC大会規程準拠） */
export type CompetitionClass = 'プロフェッショナル' | 'ジュニア(U24)' | 'レディース';

export const COMPETITION_CLASSES: CompetitionClass[] = [
  'プロフェッショナル',
  'ジュニア(U24)',
  'レディース',
];

/** チェンソーグループ（排気量・構造による区分） */
export type ChainsawGroup = 1 | 2;

/** 5種目の識別子 */
export type DisciplineId =
  | 'felling'
  | 'chainFitting'
  | 'combinedCuts'
  | 'precisionBucking'
  | 'limbing';

export const ALL_DISCIPLINE_IDS: DisciplineId[] = [
  'felling',
  'chainFitting',
  'combinedCuts',
  'precisionBucking',
  'limbing',
];

/** クラスごとの実施競技マップ */
export type ClassDisciplinesMap = Record<CompetitionClass, DisciplineId[]>;

/** 大会ごとの実施競技設定 */
export interface TournamentEventConfig {
  classDisciplines: ClassDisciplinesMap;
  updatedAt: string;
}

/** 1. 伐倒競技の入力データ（簡易方式） */
export interface FellingInput {
  time1: number | null;
  time2: number | null;
  deviationCm: number | null;
  /** 受口・深さ（水平切り）mm 単位 */
  sinkDepthMm?: number | null;
  /** 旧データ後方互換用（cm 単位） */
  sinkDepthCm?: number | null;
  sinkAngleDeg: number | null;
  hingeWidth1Mm: number | null;
  hingeWidth2Mm: number | null;
  hingeHeight1Mm: number | null;
  hingeHeight2Mm: number | null;
  /** 競技固有ペナルティ（キー: ペナルティID, 値: 回数 0以上） */
  penalties: Record<string, number>;
  /** 一般安全ルールペナルティ（キー: ペナルティID, 値: 回数 0以上） */
  safetyPenalties: Record<string, number>;
}

/** 2. ソーチェン着脱競技の入力データ */
export interface ChainFittingInput {
  group: ChainsawGroup;
  time1: number | null;
  time2: number | null;
  /** 3分以上または作業を完了できなかった場合（競技・後続2種目が0点） */
  incompleteOrOver3Min: boolean;
  /** 後続の丸太合わせ・接地丸太でチェン等が脱落した場合（着脱が0点） */
  chainFellOffInLaterEvents: boolean;
  penalties: Record<string, number>;
  safetyPenalties: Record<string, number>;
}

/** 輪切り1本分の角度・計測データ */
export interface CombinedLogInput {
  /** 最大4箇所の角度（度） */
  angles: [number | null, number | null, number | null, number | null];
  /** 合わせ切り部分の段差／ずれ（mm） */
  stepMm: number | null;
}

/** 3. 丸太合わせ輪切り競技の入力データ */
export interface CombinedCutsInput {
  group: ChainsawGroup;
  time1: number | null;
  time2: number | null;
  log1: CombinedLogInput;
  log2: CombinedLogInput;
  penalties: Record<string, number>;
  safetyPenalties: Record<string, number>;
}

/** 接地丸太1本分の計測データ */
export interface PrecisionLogInput {
  /** 最大3箇所の角度（度） */
  angles: [number | null, number | null, number | null];
  /** 伐り残し部分の厚み（mm） */
  remainingMm: number | null;
}

/** 4. 接地丸太輪切り競技の入力データ */
export interface PrecisionBuckingInput {
  group: ChainsawGroup;
  time1: number | null;
  time2: number | null;
  log1: PrecisionLogInput;
  log2: PrecisionLogInput;
  penalties: Record<string, number>;
  safetyPenalties: Record<string, number>;
}

/** 枝払い位置メモのミス種別 */
export type BranchMarkType = 'stub' | 'deepCut' | 'longCut' | 'missed';

/** 枝払い：ミスした枝の位置メモ（任意・分析用、例: "1-3" = 1列3番） */
export interface BranchMark {
  type: BranchMarkType;
  code: string;
}

/** 5. 枝払い競技の入力データ */
export interface LimbingInput {
  time1: number | null;
  time2: number | null;
  /** 棄権せずすべての枝を伐ってゴールしたらtrue（基礎点200点） */
  finished: boolean;
  /** 分析用の枝番号メモ（例: { type: 'stub', code: '1-3' }） */
  branchMarks?: BranchMark[];
  penalties: Record<string, number>;
  safetyPenalties: Record<string, number>;
}

/** ペナルティ項目の定義 */
export interface PenaltyDefinition {
  id: string;
  no: number;
  label: string;
  /** 1回あたりの減点（マイナス値ではなく正の数で保持、例: 20）。特例0点項目は0 */
  points: number;
  /** 回数入力（例: 傷の個数）か、トグルチェック（0 or 1）か */
  inputType: 'toggle' | 'count';
  /** 上限回数（例: 丸太ごと減点なら2）。無制限ならundefined */
  maxCount?: number;
  /** 特例フラグの種類 */
  specialEffect?:
    | 'zeroEvent'
    | 'zeroTimeAndChainLink'
    | 'zeroLog1'
    | 'zeroLog2'
    | 'noStartWarning';
  note?: string;
}

/** 各種目の詳細計算結果 */
export interface ScoreBreakdownItem {
  label: string;
  valueLabel: string;
  points: number;
  maxPoints?: number;
  zeroedByRule?: boolean;
}

export interface DisciplineScoreResult {
  discipline: DisciplineId;
  /** 基礎点＋技術・時間点の合計（ペナルティ差し引き前） */
  earnedPoints: number;
  /** 競技固有ペナルティの合計（正の数） */
  eventPenaltyPoints: number;
  /** 一般安全ルールペナルティの合計（正の数） */
  safetyPenaltyPoints: number;
  /** 総ペナルティ（正の数） */
  totalPenaltyPoints: number;
  /** 最終得点（0以上） */
  finalScore: number;
  /** 特例により種目全体が0点になったか */
  disqualifiedZero: boolean;
  /** 応急セット未携帯などの開始不可警告があるか */
  noStartWarning: boolean;
  /** 後続種目でチェン不具合が起き、ソーチェン着脱を0点にする必要があるか */
  triggersChainZeroLink: boolean;
  /** 1本目/2本目の丸太が0点扱いされたか（輪切り用） */
  log1Zeroed?: boolean;
  log2Zeroed?: boolean;
  /** 各評価項目の内訳 */
  breakdown: ScoreBreakdownItem[];
  /** ルール適用に関する注記・警告メッセージ */
  notices: string[];
  /** 同点判定用タイブレーク情報 */
  tieBreak: {
    avgTimeSec: number | null;
    deviationCm?: number | null;
    remainingScoreSum?: number | null;
  };
}

/** 記録1件（1種目分の保存単位） */
export interface ScoreRecord {
  id: string;
  playerName: string;
  date: string; // YYYY-MM-DD
  eventName: string;
  competitionClass: CompetitionClass;
  discipline: DisciplineId;
  payload:
    | FellingInput
    | ChainFittingInput
    | CombinedCutsInput
    | PrecisionBuckingInput
    | LimbingInput;
  /** 計算済みサマリー（一覧表示・スプレッドシート出力用） */
  summary: {
    finalScore: number;
    earnedPoints: number;
    totalPenaltyPoints: number;
    avgTimeSec: number | null;
    disqualifiedZero: boolean;
    triggersChainZeroLink: boolean;
    modeLabel: string;
  };
  memo: string;
  createdAt: string;
  updatedAt: string;
  /** 削除済み論理フラグ（同期用） */
  deleted?: boolean;
}

/** 同期ステータス */
export type SyncState = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

/** チーム共有のアクセス権限（入力係 / 閲覧専用） */
export type SyncRole = 'editor' | 'viewer';

/** GASチーム共有設定 */
export interface TeamSyncConfig {
  gasUrl: string;
  /** 閲覧用または旧版共通の合言葉 */
  passcode: string;
  /** 入力係（審判・記録係）専用の書き込み用合言葉 */
  editorPasscode?: string;
  /** 現在の権限（editor: 入力・閲覧可 / viewer: 閲覧専用） */
  role: SyncRole;
  teamName: string;
  autoSync: boolean;
  /** 大会ライブ画面の自動更新間隔（秒）。0 で自動更新なし */
  autoRefreshSec?: number;
  lastSyncedAt: string | null;
  /** GAS側で書き込み合言葉（EDITOR_PASSCODE）が設定されているか */
  writeProtected?: boolean;
}

/** 選手マスタ（データベース登録用） */
export interface PlayerProfile {
  id: string;
  name: string;
  competitionClass: CompetitionClass;
  chainsawGroup: ChainsawGroup;
  /** 大会用のゼッケン番号・出走順（任意・昇順ソート用） */
  startOrder?: number | null;
  /** 大会出場エントリーフラグ（未設定は後方互換のため true=出場扱い） */
  participating?: boolean;
  note?: string;
  updatedAt: string;
  deleted?: boolean;
}

/** 種目メタ情報 */
export interface DisciplineMeta {
  id: DisciplineId;
  name: string;
  shortName: string;
  maxHint: string;
}

export const DISCIPLINE_LIST: DisciplineMeta[] = [
  { id: 'felling', name: '伐倒競技', shortName: '伐倒', maxHint: '最高 660点' },
  { id: 'chainFitting', name: 'ソーチェン着脱', shortName: '着脱', maxHint: '標準〜140点+' },
  { id: 'combinedCuts', name: '丸太合わせ輪切り', shortName: '合わせ', maxHint: '約205点+' },
  { id: 'precisionBucking', name: '接地丸太輪切り', shortName: '接地', maxHint: '約265点+' },
  { id: 'limbing', name: '枝払い競技', shortName: '枝払い', maxHint: '標準 400点+' },
];
