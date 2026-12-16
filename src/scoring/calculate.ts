import {
  ALL_DISCIPLINE_IDS,
  ChainFittingInput,
  CombinedCutsInput,
  DisciplineId,
  DisciplineScoreResult,
  FellingInput,
  LimbingInput,
  PenaltyDefinition,
  PrecisionBuckingInput,
  ScoreBreakdownItem,
  ScoreRecord,
} from '../types/jlc';
import {
  CHAIN_FITTING_PENALTIES,
  COMBINED_CUTS_PENALTIES,
  FELLING_PENALTIES,
  LIMBING_PENALTIES,
  PRECISION_BUCKING_PENALTIES,
  getSafetyPenalties,
} from './penalties';

/** タイム1・タイム2から有効値（両入力なら平均、片方ならその値）を返す */
export function resolveAverageTime(t1: number | null, t2: number | null): number | null {
  const v1 = typeof t1 === 'number' && Number.isFinite(t1) && t1 >= 0 ? t1 : null;
  const v2 = typeof t2 === 'number' && Number.isFinite(t2) && t2 >= 0 ? t2 : null;
  if (v1 !== null && v2 !== null) return (v1 + v2) / 2;
  if (v1 !== null) return v1;
  if (v2 !== null) return v2;
  return null;
}

/**
 * 範囲外の小数値を「厳しい側」へ整数丸めする（2024公式スコアシートR13-R18準拠）
 * - 下限未満（例: 深さ6.9cm < 7cm）→ 6cm（切り捨て）
 * - 上限超過（例: ツル幅35.1mm > 35mm）→ 36mm（切り上げ）
 */
export function roundStrictOutsideRange(value: number, minOptimal: number, maxOptimal: number): number {
  if (value < minOptimal) return Math.floor(value);
  if (value > maxOptimal) return Math.ceil(value);
  return Math.round(value);
}

/** ペナルティ集計ヘルパー */
function sumPenalties(
  defs: PenaltyDefinition[],
  counts: Record<string, number>
): { total: number; effects: Set<string> } {
  let total = 0;
  const effects = new Set<string>();
  for (const def of defs) {
    const raw = counts[def.id] ?? 0;
    const count = def.inputType === 'toggle' ? (raw > 0 ? 1 : 0) : Math.max(0, Math.floor(raw));
    const capped = def.maxCount !== undefined ? Math.min(count, def.maxCount) : count;
    if (capped > 0) {
      total += def.points * capped;
      if (def.specialEffect) effects.add(def.specialEffect);
    }
  }
  return { total, effects };
}

/** 秒数を「○分○○秒」形式に整形する */
export function formatMinutesSeconds(totalSec: number, decimals = 0): string {
  const safe = Math.max(0, totalSec);
  const factor = 10 ** decimals;
  const rounded = Math.round(safe * factor) / factor;
  const mins = Math.floor(rounded / 60);
  const secs = rounded - mins * 60;
  const secStr =
    decimals > 0
      ? secs.toFixed(decimals).padStart(3 + decimals, '0')
      : String(Math.round(secs)).padStart(2, '0');
  return `${mins}分${secStr}秒`;
}

/** 伐倒・ツル幅単一点数計算（最適25〜35mm=60点、1mm毎に-4点） */
export function calcFellingHingeWidthPoint(mm: number): number {
  const iv = roundStrictOutsideRange(mm, 25, 35);
  if (iv >= 25 && iv <= 35) return 60;
  if (iv <= 10 || iv >= 50) return 0;
  const diff = iv < 25 ? 25 - iv : iv - 35;
  return Math.max(0, 60 - diff * 4);
}

/** 伐倒・ツル高単一点数計算（最適20〜35mm=60点、1mm毎に-5点） */
export function calcFellingHingeHeightPoint(mm: number): number {
  const iv = roundStrictOutsideRange(mm, 20, 35);
  if (iv >= 20 && iv <= 35) return 60;
  if (iv <= 8 || iv >= 47) return 0;
  const diff = iv < 20 ? 20 - iv : iv - 35;
  return Math.max(0, 60 - diff * 5);
}

/** 伐倒・受口深さ（mm）単一点数計算（最適70〜120mm=20点） */
export function calcFellingSinkDepthPoint(mm: number): number {
  const depthCm = mm / 10;
  const iv = roundStrictOutsideRange(depthCm, 7, 12);
  if (iv >= 7 && iv <= 12) return 20;
  if (iv === 6 || iv === 13) return 15;
  if (iv === 5 || iv === 14) return 10;
  if (iv === 4 || iv === 15) return 5;
  return 0;
}

/** 伐倒・受口切り込み角度（°）単一点数計算（最適45〜55°=60点） */
export function calcFellingSinkAnglePoint(deg: number): number {
  const iv = roundStrictOutsideRange(deg, 45, 55);
  if (iv >= 45 && iv <= 55) return 60;
  if (iv <= 39 || iv >= 61) return 0;
  const diff = iv < 45 ? 45 - iv : iv - 55;
  return Math.max(0, 60 - diff * 10);
}

/** 1. 伐倒競技（簡易方式）の採点 */
export function calculateFellingScore(input: FellingInput): DisciplineScoreResult {
  const eventDefs = FELLING_PENALTIES;
  const safetyDefs = getSafetyPenalties('felling');
  const eventSum = sumPenalties(eventDefs, input.penalties);
  const safetySum = sumPenalties(safetyDefs, input.safetyPenalties);

  const avgTime = resolveAverageTime(input.time1, input.time2);
  const roundedSec = avgTime !== null ? Math.round(avgTime) : null;
  const over5Min =
    eventSum.effects.has('zeroEvent') || (roundedSec !== null && roundedSec >= 300);

  // 時間ポイント（最高60点）
  let timePoints = 0;
  if (roundedSec !== null && !over5Min) {
    if (roundedSec <= 180) timePoints = 60;
    else timePoints = Math.max(0, 60 - (roundedSec - 180));
  }

  // ずれポイント（最高400点）
  let deviationPoints = 0;
  if (input.deviationCm !== null && Number.isFinite(input.deviationCm) && input.deviationCm >= 0) {
    deviationPoints = Math.max(0, 400 - Math.round(input.deviationCm));
  }

  // 受口・深さ（最高20点、最適70〜120mm＝7〜12cm。旧cmデータにも互換対応）
  const depthMm =
    input.sinkDepthMm !== undefined && input.sinkDepthMm !== null
      ? input.sinkDepthMm
      : input.sinkDepthCm !== undefined && input.sinkDepthCm !== null
        ? input.sinkDepthCm * 10
        : null;
  let depthPoints = 0;
  if (depthMm !== null && Number.isFinite(depthMm) && depthMm >= 0) {
    depthPoints = calcFellingSinkDepthPoint(depthMm);
  }

  // 受口・切り込み角度（最高60点、最適45〜55°）
  let anglePoints = 0;
  if (input.sinkAngleDeg !== null && Number.isFinite(input.sinkAngleDeg) && input.sinkAngleDeg >= 0) {
    anglePoints = calcFellingSinkAnglePoint(input.sinkAngleDeg);
  }

  // ツル幅（左右の低い方、最高60点、最適25〜35mm）
  const calcHingeWidthPt = (w: number | null): number | null => {
    if (w === null || !Number.isFinite(w) || w < 0) return null;
    return calcFellingHingeWidthPoint(w);
  };
  const hw1 = calcHingeWidthPt(input.hingeWidth1Mm);
  const hw2 = calcHingeWidthPt(input.hingeWidth2Mm);
  const hingeWidthPoints =
    hw1 !== null && hw2 !== null ? Math.min(hw1, hw2) : hw1 ?? hw2 ?? 0;

  // ツル高（左右の低い方、最高60点、最適20〜35mm）
  const calcHingeHeightPt = (h: number | null): number | null => {
    if (h === null || !Number.isFinite(h) || h < 0) return null;
    return calcFellingHingeHeightPoint(h);
  };
  const hh1 = calcHingeHeightPt(input.hingeHeight1Mm);
  const hh2 = calcHingeHeightPt(input.hingeHeight2Mm);
  const hingeHeightPoints =
    hh1 !== null && hh2 !== null ? Math.min(hh1, hh2) : hh1 ?? hh2 ?? 0;

  const earnedPoints = over5Min
    ? 0
    : timePoints +
      deviationPoints +
      depthPoints +
      anglePoints +
      hingeWidthPoints +
      hingeHeightPoints;

  const totalPenaltyPoints = eventSum.total + safetySum.total;
  const finalScore = over5Min ? 0 : Math.max(0, earnedPoints - totalPenaltyPoints);

  const notices: string[] = [];
  if (over5Min) notices.push('競技時間5分以上（300秒以上）または未終了のため、伐倒競技の得点は0点です。');
  if (safetySum.effects.has('noStartWarning')) notices.push('応急セット未携帯：公式競技では開始が許可されません。');

  const breakdown: ScoreBreakdownItem[] = [
    {
      label: 'タイム',
      valueLabel:
        roundedSec !== null ? `${formatMinutesSeconds(roundedSec)} (${roundedSec}秒)` : '未入力',
      points: over5Min ? 0 : timePoints,
      maxPoints: 60,
      zeroedByRule: over5Min,
    },
    {
      label: 'ずれ（方向）',
      valueLabel: input.deviationCm !== null ? `${input.deviationCm} cm` : '未入力',
      points: over5Min ? 0 : deviationPoints,
      maxPoints: 400,
      zeroedByRule: over5Min,
    },
    {
      label: '受口・深さ（水平切り）',
      valueLabel: depthMm !== null ? `${depthMm} mm` : '未入力',
      points: over5Min ? 0 : depthPoints,
      maxPoints: 20,
      zeroedByRule: over5Min,
    },
    {
      label: '受口・角度',
      valueLabel: input.sinkAngleDeg !== null ? `${input.sinkAngleDeg} °` : '未入力',
      points: over5Min ? 0 : anglePoints,
      maxPoints: 60,
      zeroedByRule: over5Min,
    },
    {
      label: 'ツル幅（左・右の悪い方）',
      valueLabel:
        input.hingeWidth1Mm !== null || input.hingeWidth2Mm !== null
          ? `左 ${input.hingeWidth1Mm ?? '-'} / 右 ${input.hingeWidth2Mm ?? '-'} mm`
          : '未入力',
      points: over5Min ? 0 : hingeWidthPoints,
      maxPoints: 60,
      zeroedByRule: over5Min,
    },
    {
      label: 'ツル高（左・右の悪い方）',
      valueLabel:
        input.hingeHeight1Mm !== null || input.hingeHeight2Mm !== null
          ? `左 ${input.hingeHeight1Mm ?? '-'} / 右 ${input.hingeHeight2Mm ?? '-'} mm`
          : '未入力',
      points: over5Min ? 0 : hingeHeightPoints,
      maxPoints: 60,
      zeroedByRule: over5Min,
    },
  ];

  return {
    discipline: 'felling',
    earnedPoints,
    eventPenaltyPoints: eventSum.total,
    safetyPenaltyPoints: safetySum.total,
    totalPenaltyPoints,
    finalScore,
    disqualifiedZero: over5Min,
    noStartWarning: safetySum.effects.has('noStartWarning'),
    triggersChainZeroLink: false,
    breakdown,
    notices,
    tieBreak: {
      avgTimeSec: avgTime,
      deviationCm: input.deviationCm,
    },
  };
}

/** 2. ソーチェン着脱競技の採点（表9準拠） */
export function calculateChainFittingScore(input: ChainFittingInput): DisciplineScoreResult {
  const eventSum = sumPenalties(CHAIN_FITTING_PENALTIES, input.penalties);
  const safetySum = sumPenalties(getSafetyPenalties('chainFitting'), input.safetyPenalties);

  const avgTime = resolveAverageTime(input.time1, input.time2);
  // 0.1秒単位（小数点第2位四捨五入）を整数化(×10)
  const t10 = avgTime !== null ? Math.round(avgTime * 10) : null;
  const over3Min = t10 !== null && t10 >= 1800;
  const zeroByRule =
    input.incompleteOrOver3Min || input.chainFellOffInLaterEvents || over3Min;

  let timePoints = 0;
  if (t10 !== null && !zeroByRule) {
    if (input.group === 1) {
      // グループ1: 18.1〜18.5秒=100点、0.5秒早くなる毎に+2点、遅くなる毎に-1点
      if (t10 <= 180) {
        timePoints = 100 + Math.ceil((181 - t10) / 5) * 2;
      } else if (t10 <= 185) {
        timePoints = 100;
      } else {
        timePoints = Math.max(0, 100 - Math.ceil((t10 - 185) / 5));
      }
    } else {
      // グループ2: 12.6〜12.9秒=100点、0.4秒早くなる毎に+2点、遅くなる毎に-1点
      if (t10 <= 125) {
        timePoints = 100 + Math.ceil((126 - t10) / 4) * 2;
      } else if (t10 <= 129) {
        timePoints = 100;
      } else {
        timePoints = Math.max(0, 100 - Math.ceil((t10 - 129) / 4));
      }
    }
  }

  const earnedPoints = zeroByRule ? 0 : timePoints;
  const totalPenaltyPoints = eventSum.total + safetySum.total;
  const finalScore = zeroByRule ? 0 : Math.max(0, earnedPoints - totalPenaltyPoints);

  const notices: string[] = [];
  if (input.incompleteOrOver3Min || over3Min) {
    notices.push('3分以上または作業未完了のため、着脱・丸太合わせ・接地丸太の3種目が0点扱いになります（ルール4.5.2）。');
  }
  if (input.chainFellOffInLaterEvents) {
    notices.push('後続の輪切り競技でチェン・カバー・ナット等が脱落したため、ソーチェン着脱の得点は0点です（ルール4.5.3）。');
  }
  if (safetySum.effects.has('noStartWarning')) notices.push('応急セット未携帯：公式競技では開始が許可されません。');

  return {
    discipline: 'chainFitting',
    earnedPoints,
    eventPenaltyPoints: eventSum.total,
    safetyPenaltyPoints: safetySum.total,
    totalPenaltyPoints,
    finalScore,
    disqualifiedZero: zeroByRule,
    noStartWarning: safetySum.effects.has('noStartWarning'),
    triggersChainZeroLink: false,
    breakdown: [
      {
        label: `タイム（グループ${input.group}）`,
        valueLabel: t10 !== null ? `${(t10 / 10).toFixed(1)} 秒` : '未入力',
        points: earnedPoints,
        zeroedByRule: zeroByRule,
      },
    ],
    notices,
    tieBreak: {
      avgTimeSec: t10 !== null ? t10 / 10 : null,
    },
  };
}

/** 合わせ輪切り・接地丸太共通のタイム得点（表10・表13） */
function calcBuckingTimePoints(group: 1 | 2, avgTime: number | null): { sec: number | null; points: number } {
  if (avgTime === null) return { sec: null, points: 0 };
  const sec = Math.round(avgTime);
  const base = group === 1 ? 80 : 77;
  return { sec, points: Math.max(0, base - sec) };
}

/** 3. 丸太合わせ輪切り競技：角度ポイント（表11・最高30点） */
export function calcCombinedAnglePoint(angleDeg: number): number {
  const a100 = Math.round(angleDeg * 100);
  const dev = Math.abs(a100 - 9000);
  // 88.75〜91.24 は 90.00から -125〜+124 だが、対称として±125未満(dev<=124, 88.75はdev=125)をケア
  if (a100 >= 8875 && a100 <= 9124) return 30;
  if ((a100 >= 8825 && a100 <= 8874) || (a100 >= 9125 && a100 <= 9174)) return 27;
  if ((a100 >= 8775 && a100 <= 8824) || (a100 >= 9175 && a100 <= 9224)) return 24;
  if ((a100 >= 8725 && a100 <= 8774) || (a100 >= 9225 && a100 <= 9274)) return 21;
  if ((a100 >= 8675 && a100 <= 8724) || (a100 >= 9275 && a100 <= 9324)) return 18;
  if ((a100 >= 8625 && a100 <= 8674) || (a100 >= 9325 && a100 <= 9374)) return 15;
  if ((a100 >= 8575 && a100 <= 8624) || (a100 >= 9375 && a100 <= 9424)) return 12;
  if ((a100 >= 8525 && a100 <= 8574) || (a100 >= 9425 && a100 <= 9474)) return 9;
  if ((a100 >= 8475 && a100 <= 8524) || (a100 >= 9475 && a100 <= 9524)) return 6;
  if ((a100 >= 8425 && a100 <= 8474) || (a100 >= 9525 && a100 <= 9574)) return 3;
  void dev;
  return 0;
}

/** 3. 丸太合わせ輪切り競技：段差ポイント（表12・最高45点） */
export function calcCombinedStepPoint(stepMm: number): number {
  const mm = Math.round(stepMm);
  if (mm <= 1) return 45;
  if (mm === 2) return 40;
  if (mm === 3) return 36;
  if (mm === 4) return 33;
  if (mm === 5) return 30;
  if (mm === 6) return 27;
  if (mm === 7) return 24;
  if (mm === 8) return 21;
  if (mm === 9) return 18;
  if (mm === 10) return 15;
  if (mm === 11) return 12;
  if (mm === 12) return 9;
  if (mm === 13) return 6;
  if (mm === 14) return 3;
  return 0;
}

export const COMBINED_ANGLE_LABELS = ['上', '下', '左', '右'] as const;
export const PRECISION_ANGLE_LABELS = ['上', '左', '右'] as const;

function minValidAnglePoint(angles: (number | null)[], fn: (a: number) => number): { hasInput: boolean; minPoint: number } {
  const valid = angles.filter((a): a is number => typeof a === 'number' && Number.isFinite(a) && a > 0);
  if (valid.length === 0) return { hasInput: false, minPoint: 0 };
  return { hasInput: true, minPoint: Math.min(...valid.map(fn)) };
}

/** 角度配列を「上90.0° / 下89.5° / 左88.2°(低) / 右90.1°」のように方向付きで整形 */
export function formatAnglesBreakdown(
  angles: (number | null)[],
  labels: readonly string[],
  fn: (a: number) => number
): string {
  const pts = angles.map((a) =>
    typeof a === 'number' && Number.isFinite(a) && a > 0 ? fn(a) : null
  );
  const validPts = pts.filter((p): p is number => p !== null);
  if (validPts.length === 0) return '未入力';
  const minPt = Math.min(...validPts);
  const parts: string[] = [];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const p = pts[i];
    if (typeof a === 'number' && Number.isFinite(a) && a > 0 && p !== null) {
      const label = labels[i] ?? `${i + 1}`;
      const lowMark = validPts.length > 1 && p === minPt && p < Math.max(...validPts) ? '(低)' : '';
      parts.push(`${label}${a.toFixed(1)}°${lowMark}`);
    }
  }
  return parts.join(' / ');
}

/** 3. 丸太合わせ輪切り競技の採点 */
export function calculateCombinedCutsScore(input: CombinedCutsInput): DisciplineScoreResult {
  const eventSum = sumPenalties(COMBINED_CUTS_PENALTIES, input.penalties);
  const safetySum = sumPenalties(getSafetyPenalties('combinedCuts'), input.safetyPenalties);

  const avgTime = resolveAverageTime(input.time1, input.time2);
  const chainTrouble = eventSum.effects.has('zeroTimeAndChainLink');
  const timeRes = calcBuckingTimePoints(input.group, avgTime);
  const timePoints = chainTrouble ? 0 : timeRes.points;

  const log1Zeroed = eventSum.effects.has('zeroLog1');
  const log2Zeroed = eventSum.effects.has('zeroLog2');

  const a1 = minValidAnglePoint(input.log1.angles, calcCombinedAnglePoint);
  const s1 = input.log1.stepMm !== null && Number.isFinite(input.log1.stepMm) && input.log1.stepMm >= 0
    ? calcCombinedStepPoint(input.log1.stepMm)
    : 0;
  const log1AnglePt = log1Zeroed ? 0 : a1.minPoint;
  const log1StepPt = log1Zeroed ? 0 : s1;

  const a2 = minValidAnglePoint(input.log2.angles, calcCombinedAnglePoint);
  const s2 = input.log2.stepMm !== null && Number.isFinite(input.log2.stepMm) && input.log2.stepMm >= 0
    ? calcCombinedStepPoint(input.log2.stepMm)
    : 0;
  const log2AnglePt = log2Zeroed ? 0 : a2.minPoint;
  const log2StepPt = log2Zeroed ? 0 : s2;

  const earnedPoints = timePoints + log1AnglePt + log1StepPt + log2AnglePt + log2StepPt;
  const totalPenaltyPoints = eventSum.total + safetySum.total;
  const finalScore = Math.max(0, earnedPoints - totalPenaltyPoints);

  const notices: string[] = [];
  if (chainTrouble) {
    notices.push('チェンソー不具合のため、本競技の時間ポイントは0点、さらに「ソーチェン着脱」競技が0点になります。');
  }
  if (log1Zeroed) notices.push('1本目：合わせ切り不可／円板未落下のため、1本目の得点は0点です。');
  if (log2Zeroed) notices.push('2本目：合わせ切り不可／円板未落下のため、2本目の得点は0点です。');
  if (safetySum.effects.has('noStartWarning')) notices.push('応急セット未携帯：公式競技では開始が許可されません。');

  return {
    discipline: 'combinedCuts',
    earnedPoints,
    eventPenaltyPoints: eventSum.total,
    safetyPenaltyPoints: safetySum.total,
    totalPenaltyPoints,
    finalScore,
    disqualifiedZero: false,
    noStartWarning: safetySum.effects.has('noStartWarning'),
    triggersChainZeroLink: chainTrouble,
    log1Zeroed,
    log2Zeroed,
    breakdown: [
      {
        label: `タイム（グループ${input.group}）`,
        valueLabel: timeRes.sec !== null ? `${timeRes.sec} 秒` : '未入力',
        points: timePoints,
        zeroedByRule: chainTrouble,
      },
      {
        label: '1本目 角度（最低点採用）',
        valueLabel: formatAnglesBreakdown(input.log1.angles, COMBINED_ANGLE_LABELS, calcCombinedAnglePoint),
        points: log1AnglePt,
        maxPoints: 30,
        zeroedByRule: log1Zeroed,
      },
      {
        label: '1本目 段差（ずれ）',
        valueLabel: input.log1.stepMm !== null ? `${input.log1.stepMm} mm` : '未入力',
        points: log1StepPt,
        maxPoints: 45,
        zeroedByRule: log1Zeroed,
      },
      {
        label: '2本目 角度（最低点採用）',
        valueLabel: formatAnglesBreakdown(input.log2.angles, COMBINED_ANGLE_LABELS, calcCombinedAnglePoint),
        points: log2AnglePt,
        maxPoints: 30,
        zeroedByRule: log2Zeroed,
      },
      {
        label: '2本目 段差（ずれ）',
        valueLabel: input.log2.stepMm !== null ? `${input.log2.stepMm} mm` : '未入力',
        points: log2StepPt,
        maxPoints: 45,
        zeroedByRule: log2Zeroed,
      },
    ],
    notices,
    tieBreak: {
      avgTimeSec: timeRes.sec,
    },
  };
}

/** 4. 接地丸太輪切り競技：角度ポイント（表14・最高20点） */
export function calcPrecisionAnglePoint(angleDeg: number): number {
  const a100 = Math.round(angleDeg * 100);
  if (a100 >= 8875 && a100 <= 9124) return 20;
  if ((a100 >= 8825 && a100 <= 8874) || (a100 >= 9125 && a100 <= 9174)) return 17;
  if ((a100 >= 8775 && a100 <= 8824) || (a100 >= 9175 && a100 <= 9224)) return 14;
  if ((a100 >= 8725 && a100 <= 8774) || (a100 >= 9225 && a100 <= 9274)) return 11;
  if ((a100 >= 8675 && a100 <= 8724) || (a100 >= 9275 && a100 <= 9324)) return 8;
  if ((a100 >= 8625 && a100 <= 8674) || (a100 >= 9325 && a100 <= 9374)) return 5;
  if ((a100 >= 8575 && a100 <= 8624) || (a100 >= 9375 && a100 <= 9424)) return 2;
  return 0;
}

/** 4. 接地丸太輪切り競技：伐り残し厚みポイント（表15・最高80点） */
export function calcPrecisionRemainingPoint(remainingMm: number): number {
  const mm = Math.round(remainingMm);
  return Math.max(0, 80 - 2 * mm);
}

/** 4. 接地丸太輪切り競技の採点 */
export function calculatePrecisionBuckingScore(input: PrecisionBuckingInput): DisciplineScoreResult {
  const eventSum = sumPenalties(PRECISION_BUCKING_PENALTIES, input.penalties);
  const safetySum = sumPenalties(getSafetyPenalties('precisionBucking'), input.safetyPenalties);

  const avgTime = resolveAverageTime(input.time1, input.time2);
  const fullZero = eventSum.effects.has('zeroEvent');
  const chainTrouble = eventSum.effects.has('zeroTimeAndChainLink');
  const timeRes = calcBuckingTimePoints(input.group, avgTime);
  const timePoints = fullZero || chainTrouble ? 0 : timeRes.points;

  const log1Zeroed = fullZero || eventSum.effects.has('zeroLog1');
  const log2Zeroed = fullZero || eventSum.effects.has('zeroLog2');

  const a1 = minValidAnglePoint(input.log1.angles, calcPrecisionAnglePoint);
  const r1 =
    input.log1.remainingMm !== null &&
    Number.isFinite(input.log1.remainingMm) &&
    input.log1.remainingMm >= 0
      ? calcPrecisionRemainingPoint(input.log1.remainingMm)
      : 0;
  const log1AnglePt = log1Zeroed ? 0 : a1.minPoint;
  const log1RemPt = log1Zeroed ? 0 : r1;

  const a2 = minValidAnglePoint(input.log2.angles, calcPrecisionAnglePoint);
  const r2 =
    input.log2.remainingMm !== null &&
    Number.isFinite(input.log2.remainingMm) &&
    input.log2.remainingMm >= 0
      ? calcPrecisionRemainingPoint(input.log2.remainingMm)
      : 0;
  const log2AnglePt = log2Zeroed ? 0 : a2.minPoint;
  const log2RemPt = log2Zeroed ? 0 : r2;

  const earnedPoints = fullZero
    ? 0
    : timePoints + log1AnglePt + log1RemPt + log2AnglePt + log2RemPt;
  const totalPenaltyPoints = eventSum.total + safetySum.total;
  const finalScore = fullZero ? 0 : Math.max(0, earnedPoints - totalPenaltyPoints);

  const notices: string[] = [];
  if (fullZero) {
    notices.push('おがくずの意図的除去・機材移動により、接地丸太輪切り競技全体の得点が0点となります（ルール6.4.2）。');
  } else {
    if (chainTrouble) {
      notices.push('チェンソー不具合のため、本競技の時間ポイントは0点、さらに「ソーチェン着脱」競技が0点になります。');
    }
    if (log1Zeroed) notices.push('1本目：敷板傷／伐り離せないため、1本目の角度・伐り残し得点は0点です。');
    if (log2Zeroed) notices.push('2本目：敷板傷／伐り離せないため、2本目の角度・伐り残し得点は0点です。');
  }
  if (safetySum.effects.has('noStartWarning')) notices.push('応急セット未携帯：公式競技では開始が許可されません。');

  return {
    discipline: 'precisionBucking',
    earnedPoints,
    eventPenaltyPoints: eventSum.total,
    safetyPenaltyPoints: safetySum.total,
    totalPenaltyPoints,
    finalScore,
    disqualifiedZero: fullZero,
    noStartWarning: safetySum.effects.has('noStartWarning'),
    triggersChainZeroLink: chainTrouble,
    log1Zeroed,
    log2Zeroed,
    breakdown: [
      {
        label: `タイム（グループ${input.group}）`,
        valueLabel: timeRes.sec !== null ? `${timeRes.sec} 秒` : '未入力',
        points: timePoints,
        zeroedByRule: fullZero || chainTrouble,
      },
      {
        label: '1本目 角度（最低点採用）',
        valueLabel: formatAnglesBreakdown(input.log1.angles, PRECISION_ANGLE_LABELS, calcPrecisionAnglePoint),
        points: log1AnglePt,
        maxPoints: 20,
        zeroedByRule: log1Zeroed,
      },
      {
        label: '1本目 伐り残し',
        valueLabel: input.log1.remainingMm !== null ? `${input.log1.remainingMm} mm` : '未入力',
        points: log1RemPt,
        maxPoints: 80,
        zeroedByRule: log1Zeroed,
      },
      {
        label: '2本目 角度（最低点採用）',
        valueLabel: formatAnglesBreakdown(input.log2.angles, PRECISION_ANGLE_LABELS, calcPrecisionAnglePoint),
        points: log2AnglePt,
        maxPoints: 20,
        zeroedByRule: log2Zeroed,
      },
      {
        label: '2本目 伐り残し',
        valueLabel: input.log2.remainingMm !== null ? `${input.log2.remainingMm} mm` : '未入力',
        points: log2RemPt,
        maxPoints: 80,
        zeroedByRule: log2Zeroed,
      },
    ],
    notices,
    tieBreak: {
      avgTimeSec: timeRes.sec,
      remainingScoreSum: log1RemPt + log2RemPt,
    },
  };
}

/** 5. 枝払い競技の採点（2024公式スコアシート・表16完全準拠） */
export function calculateLimbingScore(input: LimbingInput): DisciplineScoreResult {
  const eventSum = sumPenalties(LIMBING_PENALTIES, input.penalties);
  const safetySum = sumPenalties(getSafetyPenalties('limbing'), input.safetyPenalties);

  const avgTime = resolveAverageTime(input.time1, input.time2);
  const t10 = avgTime !== null ? Math.round(avgTime * 10) : null;

  // 基礎ポイント（完走で200点、棄権時は全体0点）
  const basePoints = input.finished ? 200 : 0;

  // 時間ポイント: 30.0〜30.4秒で200点（合計400点）、0.5秒ごとに±2点
  let timePoints = 0;
  if (input.finished && t10 !== null) {
    timePoints = Math.max(0, 200 + (60 - Math.floor(t10 / 5)) * 2);
  }

  const earnedPoints = input.finished ? basePoints + timePoints : 0;
  const totalPenaltyPoints = eventSum.total + safetySum.total;
  const finalScore = input.finished ? Math.max(0, earnedPoints - totalPenaltyPoints) : 0;

  const notices: string[] = [];
  if (!input.finished) notices.push('途中棄権（未完走）のため、枝払い競技の得点は0点です。');
  if (safetySum.effects.has('noStartWarning')) notices.push('応急セット未携帯：公式競技では開始が許可されません。');

  return {
    discipline: 'limbing',
    earnedPoints,
    eventPenaltyPoints: eventSum.total,
    safetyPenaltyPoints: safetySum.total,
    totalPenaltyPoints,
    finalScore,
    disqualifiedZero: !input.finished,
    noStartWarning: safetySum.effects.has('noStartWarning'),
    triggersChainZeroLink: false,
    breakdown: [
      {
        label: '完走基礎ポイント',
        valueLabel: input.finished ? '完走（フィニッシュ）' : '棄権',
        points: basePoints,
        maxPoints: 200,
        zeroedByRule: !input.finished,
      },
      {
        label: 'タイムポイント',
        valueLabel: t10 !== null ? `${(t10 / 10).toFixed(1)} 秒` : '未入力',
        points: timePoints,
        zeroedByRule: !input.finished,
      },
    ],
    notices,
    tieBreak: {
      avgTimeSec: t10 !== null ? t10 / 10 : null,
    },
  };
}

/** 汎用ディスパッチャ */
export function calculateDisciplineScore(
  discipline: DisciplineId,
  payload: ScoreRecord['payload']
): DisciplineScoreResult {
  switch (discipline) {
    case 'felling':
      return calculateFellingScore(payload as FellingInput);
    case 'chainFitting':
      return calculateChainFittingScore(payload as ChainFittingInput);
    case 'combinedCuts':
      return calculateCombinedCutsScore(payload as CombinedCutsInput);
    case 'precisionBucking':
      return calculatePrecisionBuckingScore(payload as PrecisionBuckingInput);
    case 'limbing':
      return calculateLimbingScore(payload as LimbingInput);
  }
}

/** 総合スコアシートの集計（対象競技のみ合算・連動0点ルールを反映） */
export interface CombinedSummaryResult {
  totalScore: number;
  totalPenalty: number;
  completedCount: number;
  chainZeroedByLaterEvent: boolean;
  laterEventsZeroedByChain: boolean;
  /** WLC日本代表選考の目安基準（5種目実施時の1,200点）達成状況 */
  wlcTargetReached: boolean;
  scoresByDiscipline: Record<DisciplineId, { record: ScoreRecord | null; effectiveScore: number; penalty: number; linkedZeroNote?: string }>;
}

export function calculateCombinedSummary(
  recordsForSession: ScoreRecord[],
  enabledDisciplines?: DisciplineId[]
): CombinedSummaryResult {
  const activeIds =
    enabledDisciplines && enabledDisciplines.length > 0
      ? enabledDisciplines
      : ALL_DISCIPLINE_IDS;
  const enabledSet = new Set<DisciplineId>(activeIds);

  // 同じ種目が複数ある場合は最新updatedAtを採用
  const latestMap: Partial<Record<DisciplineId, ScoreRecord>> = {};
  for (const rec of recordsForSession) {
    if (rec.deleted) continue;
    const prev = latestMap[rec.discipline];
    if (!prev || rec.updatedAt > prev.updatedAt) {
      latestMap[rec.discipline] = rec;
    }
  }

  const combinedRec = enabledSet.has('combinedCuts') ? latestMap.combinedCuts ?? null : null;
  const precisionRec = enabledSet.has('precisionBucking') ? latestMap.precisionBucking ?? null : null;
  const chainRec = enabledSet.has('chainFitting') ? latestMap.chainFitting ?? null : null;

  // 合わせ輪切り・接地丸太でチェン不具合があれば着脱を0点連動（両方とも実施対象時のみ）
  const chainZeroedByLaterEvent = Boolean(
    enabledSet.has('chainFitting') &&
      (combinedRec?.summary.triggersChainZeroLink || precisionRec?.summary.triggersChainZeroLink)
  );

  // 着脱が3分以上/未完了なら輪切り2種目も0点（ルール4.5.2・該当競技実施時のみ）
  const chainPayload = chainRec?.payload as ChainFittingInput | undefined;
  const chainAvg = chainRec?.summary.avgTimeSec ?? null;
  const hasLaterWheelEvents =
    enabledSet.has('combinedCuts') || enabledSet.has('precisionBucking');
  const laterEventsZeroedByChain = Boolean(
    enabledSet.has('chainFitting') &&
      hasLaterWheelEvents &&
      chainPayload &&
      (chainPayload.incompleteOrOver3Min || (chainAvg !== null && chainAvg >= 180))
  );

  const scoresByDiscipline = {} as CombinedSummaryResult['scoresByDiscipline'];
  let totalScore = 0;
  let totalPenalty = 0;
  let completedCount = 0;

  for (const id of ALL_DISCIPLINE_IDS) {
    if (!enabledSet.has(id)) {
      scoresByDiscipline[id] = { record: null, effectiveScore: 0, penalty: 0 };
      continue;
    }
    const rec = latestMap[id] ?? null;
    if (!rec) {
      scoresByDiscipline[id] = { record: null, effectiveScore: 0, penalty: 0 };
      continue;
    }
    completedCount += 1;
    let eff = rec.summary.finalScore;
    let note: string | undefined;

    if (id === 'chainFitting' && chainZeroedByLaterEvent && eff > 0) {
      eff = 0;
      note = '輪切り競技でチェン不具合発生のため連動0点';
    }
    if ((id === 'combinedCuts' || id === 'precisionBucking') && laterEventsZeroedByChain && eff > 0) {
      eff = 0;
      note = 'ソーチェン着脱未完了（3分超過）のため連動0点';
    }

    totalScore += eff;
    totalPenalty += rec.summary.totalPenaltyPoints;
    scoresByDiscipline[id] = {
      record: rec,
      effectiveScore: eff,
      penalty: rec.summary.totalPenaltyPoints,
      linkedZeroNote: note,
    };
  }

  return {
    totalScore,
    totalPenalty,
    completedCount,
    chainZeroedByLaterEvent,
    laterEventsZeroedByChain,
    wlcTargetReached: enabledSet.size === 5 && totalScore >= 1200,
    scoresByDiscipline,
  };
}

/** 初期入力値ファクトリ */
export function createInitialPayload(discipline: DisciplineId): ScoreRecord['payload'] {
  switch (discipline) {
    case 'felling':
      return {
        time1: null,
        time2: null,
        deviationCm: null,
        sinkDepthMm: null,
        sinkAngleDeg: null,
        hingeWidth1Mm: null,
        hingeWidth2Mm: null,
        hingeHeight1Mm: null,
        hingeHeight2Mm: null,
        penalties: {},
        safetyPenalties: {},
      };
    case 'chainFitting':
      return {
        group: 1,
        time1: null,
        time2: null,
        incompleteOrOver3Min: false,
        chainFellOffInLaterEvents: false,
        penalties: {},
        safetyPenalties: {},
      };
    case 'combinedCuts':
      return {
        group: 1,
        time1: null,
        time2: null,
        log1: { angles: [null, null, null, null], stepMm: null },
        log2: { angles: [null, null, null, null], stepMm: null },
        penalties: {},
        safetyPenalties: {},
      };
    case 'precisionBucking':
      return {
        group: 1,
        time1: null,
        time2: null,
        log1: { angles: [null, null, null], remainingMm: null },
        log2: { angles: [null, null, null], remainingMm: null },
        penalties: {},
        safetyPenalties: {},
      };
    case 'limbing':
      return {
        time1: null,
        time2: null,
        finished: true,
        penalties: {},
        safetyPenalties: {},
      };
  }
}
