import { BranchMark, BranchMarkType, LimbingInput } from '../types/jlc';

/**
 * WLC2026（スロベニア・Šentjernej）公式「Arrangement of the branches WLC 2026」準拠
 * 全9列・計30本の枝配置定義
 * - 丸太真上を 0° とし、向かって左側を負（-）、向かって右側を正（+）の角度で表す
 * - 各列とも左から時計回りに 1, 2, ... 番と番号を振る（例: "2-4" = No.2の4番目 = 右100°）
 */

export const LIMBING_PATTERN_LABEL = 'WLC2026最新版・30本';

export interface LimbingBranchDef {
  /** 表記コード（例: "1-3", "2-4"） */
  code: string;
  /** 列番号（No.1〜No.9） */
  row: number;
  /** 列内の左からの順番（1始まり） */
  indexInRow: number;
  /** 真上を0°、左を負、右を正とした角度 */
  angleDeg: number;
  /** 表示用ラベル（例: "真上0°", "左90°", "右60°"） */
  angleLabel: string;
}

export interface LimbingRowDef {
  row: number;
  branches: LimbingBranchDef[];
}

export type AngleZoneLabel = '左裏(90°〜)' | '左上' | '真上(0°)' | '右上' | '右裏(90°〜)';

export function formatBranchAngleLabel(angleDeg: number): string {
  if (angleDeg === 0) return '真上0°';
  if (angleDeg < 0) return `左${Math.abs(angleDeg)}°`;
  return `右${angleDeg}°`;
}

export function classifyAngleZone(angleDeg: number): AngleZoneLabel {
  if (angleDeg === 0) return '真上(0°)';
  if (angleDeg <= -90) return '左裏(90°〜)';
  if (angleDeg < 0) return '左上';
  if (angleDeg >= 90) return '右裏(90°〜)';
  return '右上';
}

const RAW_PATTERN: Array<{ row: number; angles: number[] }> = [
  { row: 1, angles: [-90, 0, 90] },
  { row: 2, angles: [-90, -40, 20, 100] },
  { row: 3, angles: [-110, -30, 30] },
  { row: 4, angles: [-70, -20, 80] },
  { row: 5, angles: [-50, 0, 50] },
  { row: 6, angles: [-110, -50, 40, 110] },
  { row: 7, angles: [-90, -40, 20, 100] },
  { row: 8, angles: [-100, -10, 60] },
  { row: 9, angles: [-90, 0, 90] },
];

export const JLC_LATEST_LIMBING_PATTERN: LimbingRowDef[] = RAW_PATTERN.map((item) => ({
  row: item.row,
  branches: item.angles.map((angleDeg, idx) => ({
    code: `${item.row}-${idx + 1}`,
    row: item.row,
    indexInRow: idx + 1,
    angleDeg,
    angleLabel: formatBranchAngleLabel(angleDeg),
  })),
}));

/** 既存参照互換エイリアス */
export const JLC_2025_LIMBING_PATTERN = JLC_LATEST_LIMBING_PATTERN;

const BRANCH_LOOKUP = new Map<string, LimbingBranchDef>();
for (const r of JLC_LATEST_LIMBING_PATTERN) {
  for (const b of r.branches) {
    BRANCH_LOOKUP.set(b.code, b);
  }
}

/** "2-4" 等のコードから公式パターン上の枝定義を引く */
export function findPatternBranchByCode(code: string): LimbingBranchDef | null {
  const normalized = code.trim().replace(/[－ー]/g, '-');
  return BRANCH_LOOKUP.get(normalized) ?? null;
}

/** 枝位置マーク種別と公式ペナルティIDの対応表 */
export const BRANCH_MARK_TO_PENALTY_ID: Record<BranchMarkType, string> = {
  stub: 'lm_2_stub_over_5mm',
  deepCut: 'lm_3_cut_depth_5mm',
  longCut: 'lm_4_cut_len_35cm',
  missed: 'lm_5_missed_branch',
};

const PENALTY_ID_TO_MARK_TYPE: Record<string, BranchMarkType> = {
  lm_2_stub_over_5mm: 'stub',
  lm_3_cut_depth_5mm: 'deepCut',
  lm_4_cut_len_35cm: 'longCut',
  lm_5_missed_branch: 'missed',
};

function addMarkWithScore(input: LimbingInput, type: BranchMarkType, code: string): LimbingInput {
  const marks = input.branchMarks ?? [];
  const nextMarks: BranchMark[] = [...marks, { type, code }];
  const pid = BRANCH_MARK_TO_PENALTY_ID[type];
  const currentCount = Math.max(0, input.penalties[pid] ?? 0);
  const newTypeMarkCount = nextMarks.filter((m) => m.type === type).length;
  return {
    ...input,
    branchMarks: nextMarks,
    penalties: {
      ...input.penalties,
      [pid]: Math.max(newTypeMarkCount, currentCount + 1),
    },
  };
}

/** 図解上の枝をタップして ON/OFF し、対応する公式ペナルティ回数も同期更新する */
export function toggleBranchMarkWithScore(
  input: LimbingInput,
  type: BranchMarkType,
  code: string
): LimbingInput {
  const marks = input.branchMarks ?? [];
  const existsSame = marks.some((m) => m.code === code && m.type === type);
  if (existsSame) {
    const nextMarks = marks.filter((m) => !(m.code === code && m.type === type));
    const removedCount = marks.length - nextMarks.length;
    const pid = BRANCH_MARK_TO_PENALTY_ID[type];
    const currentCount = Math.max(0, input.penalties[pid] ?? 0);
    return {
      ...input,
      branchMarks: nextMarks,
      penalties: {
        ...input.penalties,
        [pid]: Math.max(0, currentCount - removedCount),
      },
    };
  }
  return addMarkWithScore(input, type, code);
}

/** 自由入力から枝マークを追加し、対応する公式ペナルティ回数も同期更新する */
export function addBranchMarkWithScore(
  input: LimbingInput,
  type: BranchMarkType,
  code: string
): LimbingInput {
  const clean = code.trim();
  if (!clean) return input;
  return addMarkWithScore(input, type, clean);
}

/** 指定インデックスの枝マークを削除し、対応する公式ペナルティ回数も1減らす */
export function removeBranchMarkAtWithScore(input: LimbingInput, index: number): LimbingInput {
  const marks = input.branchMarks ?? [];
  const target = marks[index];
  if (!target) return input;
  const nextMarks = marks.filter((_, i) => i !== index);
  const pid = BRANCH_MARK_TO_PENALTY_ID[target.type];
  const currentCount = Math.max(0, input.penalties[pid] ?? 0);
  return {
    ...input,
    branchMarks: nextMarks,
    penalties: {
      ...input.penalties,
      [pid]: Math.max(0, currentCount - 1),
    },
  };
}

/** 下のペナルティ欄から回数を手動変更したとき、図解マークとの不整合を防ぐ */
export function updateLimbingPenaltyWithMarks(
  input: LimbingInput,
  penaltyId: string,
  nextCount: number
): LimbingInput {
  const safeCount = Math.max(0, Math.floor(nextCount));
  const nextPenalties = { ...input.penalties, [penaltyId]: safeCount };
  const markType = PENALTY_ID_TO_MARK_TYPE[penaltyId];
  if (!markType) {
    return { ...input, penalties: nextPenalties };
  }

  const marks = input.branchMarks ?? [];
  const typeCount = marks.filter((m) => m.type === markType).length;
  if (safeCount >= typeCount) {
    return { ...input, penalties: nextPenalties };
  }

  // 回数がマーク数より減らされた場合、該当種別の末尾マークを削って整合させる
  let toRemove = typeCount - safeCount;
  const reversed = [...marks].reverse().filter((m) => {
    if (m.type === markType && toRemove > 0) {
      toRemove -= 1;
      return false;
    }
    return true;
  });
  return {
    ...input,
    branchMarks: reversed.reverse(),
    penalties: nextPenalties,
  };
}
