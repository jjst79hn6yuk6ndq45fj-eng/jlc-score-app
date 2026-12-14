import {
  BranchMarkType,
  ChainFittingInput,
  CombinedCutsInput,
  DISCIPLINE_LIST,
  DisciplineId,
  FellingInput,
  LimbingInput,
  PenaltyDefinition,
  PrecisionBuckingInput,
  ScoreRecord,
} from '../types/jlc';
import {
  COMBINED_ANGLE_LABELS,
  PRECISION_ANGLE_LABELS,
  calcCombinedAnglePoint,
  calcFellingHingeHeightPoint,
  calcFellingHingeWidthPoint,
  calcPrecisionAnglePoint,
} from './calculate';
import {
  CHAIN_FITTING_PENALTIES,
  COMBINED_CUTS_PENALTIES,
  FELLING_PENALTIES,
  LIMBING_PENALTIES,
  PRECISION_BUCKING_PENALTIES,
  getSafetyPenalties,
} from './penalties';
import { classifyAngleZone, findPatternBranchByCode } from './limbingPattern';

/** 方向別の角度統計 */
export interface DirectionAngleStats {
  direction: string;
  count: number;
  avgAngle: number | null;
  /** 90.0°との平均差（+は90°超、-は90°未満） */
  avgDiff: number | null;
  /** この方向が（単独または同率で）最低点になった回数 */
  worstCount: number;
}

export interface CombinedTrend {
  recordCount: number;
  directions: DirectionAngleStats[];
  weakestDirection: string | null;
  avgStepMm: number | null;
  failLogCount: number;
}

export interface PrecisionTrend {
  recordCount: number;
  directions: DirectionAngleStats[];
  weakestDirection: string | null;
  avgRemainingMm: number | null;
  boardDamageLog1Count: number;
  boardDamageLog2Count: number;
}

export interface FellingTrend {
  recordCount: number;
  avgDeviationCm: number | null;
  avgSinkDepthMm: number | null;
  avgSinkAngleDeg: number | null;
  leftWidthAvgMm: number | null;
  rightWidthAvgMm: number | null;
  leftWidthWorseCount: number;
  rightWidthWorseCount: number;
  leftHeightAvgMm: number | null;
  rightHeightAvgMm: number | null;
  leftHeightWorseCount: number;
  rightHeightWorseCount: number;
}

export interface LimbingTrend {
  recordCount: number;
  finishedCount: number;
  avgTimeSec: number | null;
  bestTimeSec: number | null;
  avgScore: number | null;
  avgStubCount: number;
  avgDeepCutCount: number;
  avgLongCutCount: number;
  avgMissedCount: number;
  avgWalkPenaltyCount: number;
  /** 最も失点が大きいミス項目と1回あたりの平均失点・タイム換算(秒) */
  topLossReason: {
    label: string;
    avgCount: number;
    avgLostPoints: number;
    equivalentSec: number;
  } | null;
  /** 枝位置メモから集計した「ミスが多い列」上位 */
  hotRows: Array<{ row: string; count: number }>;
  /** 枝位置メモから集計した「ミスが多い角度ゾーン（左裏/左上/真上/右上/右裏）」上位 */
  hotAngleZones: Array<{ zone: string; count: number }>;
  /** 枝位置メモから集計した「ミスが多い枝番号(例: 2-4)」上位5件 */
  hotBranches: Array<{ code: string; count: number; breakdown: string; angleLabel?: string }>;
  /** 公式30本図解ヒートマップ用の枝別集計 */
  branchHeatMap: Record<
    string,
    { total: number; stub: number; deepCut: number; longCut: number; missed: number }
  >;
  /** 最もミスが多い枝の回数 */
  maxBranchMissCount: number;
}

export interface PenaltyFrequencyItem {
  label: string;
  count: number;
  totalPoints: number;
}

/** ソーチェン着脱の傾向 */
export interface ChainFittingTrend {
  recordCount: number;
  avgTimeSec: number | null;
  bestTimeSec: number | null;
  avgScore: number | null;
  over3MinCount: number;
  droppedPartCount: number;
  noBarFlipCount: number;
  looseChainCount: number;
}

export interface PlayerTrendSummary {
  combined: CombinedTrend | null;
  precision: PrecisionTrend | null;
  felling: FellingTrend | null;
  chainFitting: ChainFittingTrend | null;
  limbing: LimbingTrend | null;
  topPenalties: PenaltyFrequencyItem[];
}

/** 種目ごとの平均・直近トレンド・自己ベスト統計 */
export interface DisciplineScoreStats {
  discipline: DisciplineId;
  count: number;
  avgScore: number | null;
  recentAvgScore: number | null;
  trendDiff: number | null;
  bestScore: number | null;
  bestDate: string | null;
  minScore: number | null;
  avgPenalty: number | null;
  avgTimeSec: number | null;
  bestTimeSec: number | null;
  zeroCount: number;
}

/** 選手（または絞り込み対象）全体の過去分析レポート */
export interface PlayerAnalyticsReport {
  totalRecords: number;
  practiceDays: number;
  completedDisciplineCount: number;
  estimatedTotalAvg: number;
  estimatedTotalBest: number;
  avgPenaltyPer5: number;
  byDiscipline: Record<DisciplineId, DisciplineScoreStats>;
  trends: PlayerTrendSummary;
  advice: string[];
}

/** 選手別の平均得点比較行 */
export interface PlayerComparisonRow {
  playerName: string;
  recordCount: number;
  practiceDays: number;
  completedDisciplineCount: number;
  estimatedTotalAvg: number;
  estimatedTotalBest: number;
  avgPenaltyPer5: number;
  avgByDiscipline: Record<DisciplineId, number | null>;
}

function avgOrNull(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  return Math.round((sum / nums.length) * 100) / 100;
}

function collectDirectionStats(
  logs: Array<{ angles: (number | null)[] }>,
  labels: readonly string[],
  scoreFn: (a: number) => number
): { directions: DirectionAngleStats[]; weakestDirection: string | null } {
  const buckets: number[][] = labels.map(() => []);
  const worstCounts: number[] = labels.map(() => 0);

  for (const log of logs) {
    const validIndices: number[] = [];
    const pts: number[] = [];
    for (let i = 0; i < labels.length; i++) {
      const a = log.angles[i];
      if (typeof a === 'number' && Number.isFinite(a) && a > 0) {
        buckets[i].push(a);
        validIndices.push(i);
        pts.push(scoreFn(a));
      }
    }
    if (validIndices.length >= 2) {
      const minPt = Math.min(...pts);
      const maxPt = Math.max(...pts);
      // 全方向同点でないときのみ「減点原因となった最悪方向」をカウント
      if (minPt < maxPt) {
        for (let k = 0; k < validIndices.length; k++) {
          if (pts[k] === minPt) {
            worstCounts[validIndices[k]] += 1;
          }
        }
      }
    }
  }

  const directions: DirectionAngleStats[] = labels.map((dir, i) => {
    const arr = buckets[i];
    const avg = avgOrNull(arr);
    return {
      direction: dir,
      count: arr.length,
      avgAngle: avg,
      avgDiff: avg !== null ? Math.round((avg - 90) * 100) / 100 : null,
      worstCount: worstCounts[i],
    };
  });

  const withData = directions.filter((d) => d.count > 0);
  let weakestDirection: string | null = null;
  if (withData.length > 0) {
    const sorted = [...withData].sort((a, b) => {
      if (b.worstCount !== a.worstCount) return b.worstCount - a.worstCount;
      return Math.abs(b.avgDiff ?? 0) - Math.abs(a.avgDiff ?? 0);
    });
    if (sorted[0].worstCount > 0 || Math.abs(sorted[0].avgDiff ?? 0) > 0) {
      weakestDirection = sorted[0].direction;
    }
  }

  return { directions, weakestDirection };
}

function getPenaltyDefsForDiscipline(discipline: DisciplineId): PenaltyDefinition[] {
  switch (discipline) {
    case 'felling':
      return FELLING_PENALTIES;
    case 'chainFitting':
      return CHAIN_FITTING_PENALTIES;
    case 'combinedCuts':
      return COMBINED_CUTS_PENALTIES;
    case 'precisionBucking':
      return PRECISION_BUCKING_PENALTIES;
    case 'limbing':
      return LIMBING_PENALTIES;
  }
}

/** 記録一覧から選手ごとの方向別ズレ傾向・失敗・ペナルティ傾向を分析する */
export function analyzePlayerTrends(records: ScoreRecord[]): PlayerTrendSummary {
  const active = records.filter((r) => !r.deleted);

  // 1. 合わせ輪切り
  const combinedRecs = active.filter((r) => r.discipline === 'combinedCuts');
  let combined: CombinedTrend | null = null;
  if (combinedRecs.length > 0) {
    const logs: Array<{ angles: (number | null)[] }> = [];
    const steps: number[] = [];
    let failLogCount = 0;

    for (const r of combinedRecs) {
      const p = r.payload as CombinedCutsInput;
      logs.push(p.log1, p.log2);
      if (typeof p.log1.stepMm === 'number' && Number.isFinite(p.log1.stepMm)) steps.push(p.log1.stepMm);
      if (typeof p.log2.stepMm === 'number' && Number.isFinite(p.log2.stepMm)) steps.push(p.log2.stepMm);
      if ((p.penalties?.cc_8_log1_fail ?? 0) > 0) failLogCount += 1;
      if ((p.penalties?.cc_9_log2_fail ?? 0) > 0) failLogCount += 1;
    }

    const dirRes = collectDirectionStats(logs, COMBINED_ANGLE_LABELS, calcCombinedAnglePoint);
    combined = {
      recordCount: combinedRecs.length,
      directions: dirRes.directions,
      weakestDirection: dirRes.weakestDirection,
      avgStepMm: avgOrNull(steps),
      failLogCount,
    };
  }

  // 2. 接地丸太輪切り
  const precisionRecs = active.filter((r) => r.discipline === 'precisionBucking');
  let precision: PrecisionTrend | null = null;
  if (precisionRecs.length > 0) {
    const logs: Array<{ angles: (number | null)[] }> = [];
    const rems: number[] = [];
    let boardDamageLog1Count = 0;
    let boardDamageLog2Count = 0;

    for (const r of precisionRecs) {
      const p = r.payload as PrecisionBuckingInput;
      logs.push(p.log1, p.log2);
      if (typeof p.log1.remainingMm === 'number' && Number.isFinite(p.log1.remainingMm)) {
        rems.push(p.log1.remainingMm);
      }
      if (typeof p.log2.remainingMm === 'number' && Number.isFinite(p.log2.remainingMm)) {
        rems.push(p.log2.remainingMm);
      }
      if ((p.penalties?.pb_1_log1_board_or_uncut ?? 0) > 0) boardDamageLog1Count += 1;
      if ((p.penalties?.pb_2_log2_board_or_uncut ?? 0) > 0) boardDamageLog2Count += 1;
    }

    const dirRes = collectDirectionStats(logs, PRECISION_ANGLE_LABELS, calcPrecisionAnglePoint);
    precision = {
      recordCount: precisionRecs.length,
      directions: dirRes.directions,
      weakestDirection: dirRes.weakestDirection,
      avgRemainingMm: avgOrNull(rems),
      boardDamageLog1Count,
      boardDamageLog2Count,
    };
  }

  // 3. 伐倒
  const fellingRecs = active.filter((r) => r.discipline === 'felling');
  let felling: FellingTrend | null = null;
  if (fellingRecs.length > 0) {
    const devs: number[] = [];
    const depths: number[] = [];
    const angles: number[] = [];
    const lw: number[] = [];
    const rw: number[] = [];
    const lh: number[] = [];
    const rh: number[] = [];
    let leftWidthWorseCount = 0;
    let rightWidthWorseCount = 0;
    let leftHeightWorseCount = 0;
    let rightHeightWorseCount = 0;

    for (const r of fellingRecs) {
      const p = r.payload as FellingInput;
      if (typeof p.deviationCm === 'number' && Number.isFinite(p.deviationCm)) devs.push(p.deviationCm);
      const dMm = p.sinkDepthMm ?? (p.sinkDepthCm != null ? p.sinkDepthCm * 10 : null);
      if (typeof dMm === 'number' && Number.isFinite(dMm)) depths.push(dMm);
      if (typeof p.sinkAngleDeg === 'number' && Number.isFinite(p.sinkAngleDeg)) angles.push(p.sinkAngleDeg);

      if (typeof p.hingeWidth1Mm === 'number' && Number.isFinite(p.hingeWidth1Mm)) lw.push(p.hingeWidth1Mm);
      if (typeof p.hingeWidth2Mm === 'number' && Number.isFinite(p.hingeWidth2Mm)) rw.push(p.hingeWidth2Mm);
      if (
        typeof p.hingeWidth1Mm === 'number' &&
        typeof p.hingeWidth2Mm === 'number'
      ) {
        const lPt = calcFellingHingeWidthPoint(p.hingeWidth1Mm);
        const rPt = calcFellingHingeWidthPoint(p.hingeWidth2Mm);
        if (lPt < rPt) leftWidthWorseCount += 1;
        else if (rPt < lPt) rightWidthWorseCount += 1;
      }

      if (typeof p.hingeHeight1Mm === 'number' && Number.isFinite(p.hingeHeight1Mm)) lh.push(p.hingeHeight1Mm);
      if (typeof p.hingeHeight2Mm === 'number' && Number.isFinite(p.hingeHeight2Mm)) rh.push(p.hingeHeight2Mm);
      if (
        typeof p.hingeHeight1Mm === 'number' &&
        typeof p.hingeHeight2Mm === 'number'
      ) {
        const lPt = calcFellingHingeHeightPoint(p.hingeHeight1Mm);
        const rPt = calcFellingHingeHeightPoint(p.hingeHeight2Mm);
        if (lPt < rPt) leftHeightWorseCount += 1;
        else if (rPt < lPt) rightHeightWorseCount += 1;
      }
    }

    felling = {
      recordCount: fellingRecs.length,
      avgDeviationCm: avgOrNull(devs),
      avgSinkDepthMm: avgOrNull(depths),
      avgSinkAngleDeg: avgOrNull(angles),
      leftWidthAvgMm: avgOrNull(lw),
      rightWidthAvgMm: avgOrNull(rw),
      leftWidthWorseCount,
      rightWidthWorseCount,
      leftHeightAvgMm: avgOrNull(lh),
      rightHeightAvgMm: avgOrNull(rh),
      leftHeightWorseCount,
      rightHeightWorseCount,
    };
  }

  // 3.5. ソーチェン着脱の傾向
  const chainRecs = active.filter((r) => r.discipline === 'chainFitting');
  let chainFitting: ChainFittingTrend | null = null;
  if (chainRecs.length > 0) {
    const times: number[] = [];
    const scores: number[] = [];
    let over3MinCount = 0;
    let droppedPartCount = 0;
    let noBarFlipCount = 0;
    let looseChainCount = 0;

    for (const r of chainRecs) {
      const p = r.payload as ChainFittingInput;
      if (typeof r.summary.avgTimeSec === 'number' && Number.isFinite(r.summary.avgTimeSec)) {
        times.push(r.summary.avgTimeSec);
      }
      scores.push(r.summary.finalScore);
      if (p.incompleteOrOver3Min) over3MinCount += 1;
      const pen = p.penalties ?? {};
      droppedPartCount += Math.max(0, pen.cf_1_dropped_part ?? 0);
      if ((pen.cf_3_no_bar_flip ?? 0) > 0) noBarFlipCount += 1;
      if ((pen.cf_4_loose_chain ?? 0) > 0) looseChainCount += 1;
    }

    chainFitting = {
      recordCount: chainRecs.length,
      avgTimeSec: avgOrNull(times),
      bestTimeSec: times.length > 0 ? Math.min(...times) : null,
      avgScore: avgOrNull(scores),
      over3MinCount,
      droppedPartCount,
      noBarFlipCount,
      looseChainCount,
    };
  }

  // 4. 枝払い分析
  const limbingRecs = active.filter((r) => r.discipline === 'limbing');
  let limbing: LimbingTrend | null = null;
  if (limbingRecs.length > 0) {
    const times: number[] = [];
    const scores: number[] = [];
    let finishedCount = 0;
    let stubTotal = 0;
    let deepTotal = 0;
    let longTotal = 0;
    let missedTotal = 0;
    let walkTotal = 0;

    const rowCounts = new Map<string, number>();
    const zoneCounts = new Map<string, number>();
    const branchMap = new Map<string, { count: number; byType: Record<BranchMarkType, number> }>();

    for (const r of limbingRecs) {
      const p = r.payload as LimbingInput;
      if (p.finished) finishedCount += 1;
      if (typeof r.summary.avgTimeSec === 'number' && Number.isFinite(r.summary.avgTimeSec)) {
        times.push(r.summary.avgTimeSec);
      }
      scores.push(r.summary.finalScore);

      const pen = p.penalties ?? {};
      stubTotal += Math.max(0, pen.lm_2_stub_over_5mm ?? 0);
      deepTotal += Math.max(0, pen.lm_3_cut_depth_5mm ?? 0);
      longTotal += Math.max(0, pen.lm_4_cut_len_35cm ?? 0);
      missedTotal += Math.max(0, pen.lm_5_missed_branch ?? 0);
      walkTotal += Math.max(0, pen.lm_7_walked_bar_near ?? 0);

      for (const mk of p.branchMarks ?? []) {
        const code = (mk.code ?? '').trim();
        if (!code) continue;
        // "1-3" のような「列-番」形式なら列別も集計
        const rowMatch = /^(\d+)\s*[-－ー]\s*\d+/.exec(code);
        if (rowMatch) {
          const rowKey = `${rowMatch[1]}列`;
          rowCounts.set(rowKey, (rowCounts.get(rowKey) ?? 0) + 1);
        }
        // 公式パターン(No.1〜9・30本)に一致する場合は角度ゾーンも集計
        const def = findPatternBranchByCode(code);
        if (def) {
          const zone = classifyAngleZone(def.angleDeg);
          zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1);
        }
        const entry = branchMap.get(code) ?? {
          count: 0,
          byType: { stub: 0, deepCut: 0, longCut: 0, missed: 0 },
        };
        entry.count += 1;
        entry.byType[mk.type] = (entry.byType[mk.type] ?? 0) + 1;
        branchMap.set(code, entry);
      }
    }

    const n = limbingRecs.length;
    const round1 = (v: number) => Math.round(v * 10) / 10;
    const avgStubCount = round1(stubTotal / n);
    const avgDeepCutCount = round1(deepTotal / n);
    const avgLongCutCount = round1(longTotal / n);
    const avgMissedCount = round1(missedTotal / n);
    const avgWalkPenaltyCount = round1(walkTotal / n);

    const lossCandidates = [
      { label: '切り残し5mm超', avgCount: avgStubCount, unitPts: 20, rawTotal: stubTotal },
      { label: '幹の深傷5mm超', avgCount: avgDeepCutCount, unitPts: 20, rawTotal: deepTotal },
      { label: '幹の長傷35cm超', avgCount: avgLongCutCount, unitPts: 40, rawTotal: longTotal },
      { label: '未切断の枝', avgCount: avgMissedCount, unitPts: 30, rawTotal: missedTotal },
      { label: 'バー手前で歩行', avgCount: avgWalkPenaltyCount, unitPts: 20, rawTotal: walkTotal },
    ]
      .filter((c) => c.rawTotal > 0)
      .map((c) => {
        const avgLostPoints = Math.round(((c.rawTotal * c.unitPts) / n) * 10) / 10;
        return {
          label: c.label,
          avgCount: c.avgCount,
          avgLostPoints,
          // 枝払いは 0.5秒 = 2点 → 1点 = 0.25秒
          equivalentSec: Math.round(avgLostPoints * 0.25 * 10) / 10,
        };
      })
      .sort((a, b) => b.avgLostPoints - a.avgLostPoints);

    const hotRows = Array.from(rowCounts.entries())
      .map(([row, count]) => ({ row, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const hotAngleZones = Array.from(zoneCounts.entries())
      .map(([zone, count]) => ({ zone, count }))
      .sort((a, b) => b.count - a.count);

    const typeLabelMap: Record<BranchMarkType, string> = {
      stub: '残し',
      deepCut: '深傷',
      longCut: '長傷',
      missed: '未切',
    };

    const hotBranches = Array.from(branchMap.entries())
      .map(([code, info]) => {
        const bd = (Object.keys(info.byType) as BranchMarkType[])
          .filter((t) => info.byType[t] > 0)
          .map((t) => `${typeLabelMap[t]}${info.byType[t]}`)
          .join('・');
        const def = findPatternBranchByCode(code);
        return { code, count: info.count, breakdown: bd, angleLabel: def?.angleLabel };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const branchHeatMap: LimbingTrend['branchHeatMap'] = {};
    let maxBranchMissCount = 0;
    for (const [code, info] of branchMap.entries()) {
      branchHeatMap[code] = {
        total: info.count,
        stub: info.byType.stub ?? 0,
        deepCut: info.byType.deepCut ?? 0,
        longCut: info.byType.longCut ?? 0,
        missed: info.byType.missed ?? 0,
      };
      if (info.count > maxBranchMissCount) {
        maxBranchMissCount = info.count;
      }
    }

    limbing = {
      recordCount: n,
      finishedCount,
      avgTimeSec: avgOrNull(times),
      bestTimeSec: times.length > 0 ? Math.min(...times) : null,
      avgScore: avgOrNull(scores),
      avgStubCount,
      avgDeepCutCount,
      avgLongCutCount,
      avgMissedCount,
      avgWalkPenaltyCount,
      topLossReason: lossCandidates[0] ?? null,
      hotRows,
      hotAngleZones,
      hotBranches,
      branchHeatMap,
      maxBranchMissCount,
    };
  }

  // 5. よくあるペナルティ TOP3
  const penMap = new Map<string, PenaltyFrequencyItem>();
  for (const r of active) {
    const pObj = r.payload as {
      penalties?: Record<string, number>;
      safetyPenalties?: Record<string, number>;
    };
    const eventDefs = getPenaltyDefsForDiscipline(r.discipline);
    const safetyDefs = getSafetyPenalties(r.discipline);
    const pairs: Array<[PenaltyDefinition[], Record<string, number> | undefined]> = [
      [eventDefs, pObj.penalties],
      [safetyDefs, pObj.safetyPenalties],
    ];
    for (const [defs, counts] of pairs) {
      if (!counts) continue;
      for (const def of defs) {
        const raw = counts[def.id] ?? 0;
        const c = def.inputType === 'toggle' ? (raw > 0 ? 1 : 0) : Math.max(0, Math.floor(raw));
        if (c <= 0) continue;
        const prev = penMap.get(def.label) ?? { label: def.label, count: 0, totalPoints: 0 };
        prev.count += c;
        prev.totalPoints += def.points * c;
        penMap.set(def.label, prev);
      }
    }
  }

  const topPenalties = Array.from(penMap.values())
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.totalPoints - a.totalPoints))
    .slice(0, 3);

  return { combined, precision, felling, chainFitting, limbing, topPenalties };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function getDisciplineShortJa(id: DisciplineId): string {
  return DISCIPLINE_LIST.find((d) => d.id === id)?.shortName ?? id;
}

/** 過去記録から5種目の平均得点・直近トレンド・改善アドバイスをまとめたレポートを生成する */
export function buildPlayerAnalyticsReport(records: ScoreRecord[]): PlayerAnalyticsReport {
  const active = records
    .filter((r) => !r.deleted)
    .sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt.localeCompare(a.updatedAt)
    );

  const practiceDays = new Set(active.map((r) => r.date).filter(Boolean)).size;
  const trends = analyzePlayerTrends(active);

  const byDiscipline = {} as Record<DisciplineId, DisciplineScoreStats>;
  let estimatedTotalAvgRaw = 0;
  let estimatedTotalBest = 0;
  let avgPenaltyRaw = 0;
  let completedDisciplineCount = 0;

  for (const meta of DISCIPLINE_LIST) {
    const list = active.filter((r) => r.discipline === meta.id);
    const count = list.length;

    if (count === 0) {
      byDiscipline[meta.id] = {
        discipline: meta.id,
        count: 0,
        avgScore: null,
        recentAvgScore: null,
        trendDiff: null,
        bestScore: null,
        bestDate: null,
        minScore: null,
        avgPenalty: null,
        avgTimeSec: null,
        bestTimeSec: null,
        zeroCount: 0,
      };
      continue;
    }

    completedDisciplineCount += 1;
    const scores = list.map((r) => r.summary.finalScore);
    const avgScore = round1(scores.reduce((a, b) => a + b, 0) / count);
    const recent = scores.slice(0, 3);
    const recentAvgScore = round1(recent.reduce((a, b) => a + b, 0) / recent.length);
    const trendDiff = count >= 2 ? round1(recentAvgScore - avgScore) : null;

    let bestRec = list[0];
    let minScore = list[0].summary.finalScore;
    let zeroCount = 0;
    let penSum = 0;
    const times: number[] = [];

    for (const r of list) {
      if (r.summary.finalScore > bestRec.summary.finalScore) {
        bestRec = r;
      }
      if (r.summary.finalScore < minScore) {
        minScore = r.summary.finalScore;
      }
      if (r.summary.disqualifiedZero) {
        zeroCount += 1;
      }
      penSum += r.summary.totalPenaltyPoints;
      if (typeof r.summary.avgTimeSec === 'number' && Number.isFinite(r.summary.avgTimeSec)) {
        times.push(r.summary.avgTimeSec);
      }
    }

    const avgPenalty = round1(penSum / count);
    const avgTimeSec =
      times.length > 0 ? round1(times.reduce((a, b) => a + b, 0) / times.length) : null;
    const bestTimeSec = times.length > 0 ? round1(Math.min(...times)) : null;

    byDiscipline[meta.id] = {
      discipline: meta.id,
      count,
      avgScore,
      recentAvgScore,
      trendDiff,
      bestScore: bestRec.summary.finalScore,
      bestDate: bestRec.date,
      minScore,
      avgPenalty,
      avgTimeSec,
      bestTimeSec,
      zeroCount,
    };

    estimatedTotalAvgRaw += avgScore;
    estimatedTotalBest += bestRec.summary.finalScore;
    avgPenaltyRaw += avgPenalty;
  }

  // 自動アドバイス生成（最大4件）
  const advice: string[] = [];

  // 1. 直近で大きく伸びている好調種目
  const rising = DISCIPLINE_LIST.map((d) => byDiscipline[d.id])
    .filter((s) => s.count >= 3 && s.trendDiff !== null && s.trendDiff >= 10)
    .sort((a, b) => (b.trendDiff ?? 0) - (a.trendDiff ?? 0))[0];
  if (rising && rising.trendDiff !== null) {
    advice.push(
      `${getDisciplineShortJa(rising.discipline)}が好調です（直近3回平均が全体平均より +${rising.trendDiff}点）`
    );
  }

  // 2. 平均減点が最も大きい種目
  const worstPenaltyDisc = DISCIPLINE_LIST.map((d) => byDiscipline[d.id])
    .filter((s) => s.count > 0 && (s.avgPenalty ?? 0) >= 10)
    .sort((a, b) => (b.avgPenalty ?? 0) - (a.avgPenalty ?? 0))[0];
  if (worstPenaltyDisc && worstPenaltyDisc.avgPenalty !== null) {
    advice.push(
      `平均減点が最も多いのは「${getDisciplineShortJa(worstPenaltyDisc.discipline)}」（平均 -${worstPenaltyDisc.avgPenalty}点／回）です`
    );
  }

  // 3. 輪切り（合わせ／接地）の苦手方向
  if (trends.combined?.weakestDirection) {
    advice.push(
      `合わせ輪切りは「${trends.combined.weakestDirection}方向」の角度で減点されやすい傾向です`
    );
  } else if (trends.precision?.weakestDirection) {
    advice.push(
      `接地丸太は「${trends.precision.weakestDirection}方向」の角度で減点されやすい傾向です`
    );
  }

  // 4. 伐倒の左右ツル偏り
  if (trends.felling) {
    const f = trends.felling;
    if (f.leftWidthWorseCount > f.rightWidthWorseCount && f.leftWidthWorseCount >= 2) {
      advice.push(`伐倒のツル幅は「左側」が狭く/広くなりやすい傾向です（${f.leftWidthWorseCount}回）`);
    } else if (f.rightWidthWorseCount > f.leftWidthWorseCount && f.rightWidthWorseCount >= 2) {
      advice.push(`伐倒のツル幅は「右側」が崩れやすい傾向です（${f.rightWidthWorseCount}回）`);
    } else if (f.leftHeightWorseCount > f.rightHeightWorseCount && f.leftHeightWorseCount >= 2) {
      advice.push(`伐倒のツル高は「左側」が崩れやすい傾向です（${f.leftHeightWorseCount}回）`);
    } else if (f.rightHeightWorseCount > f.leftHeightWorseCount && f.rightHeightWorseCount >= 2) {
      advice.push(`伐倒のツル高は「右側」が崩れやすい傾向です（${f.rightHeightWorseCount}回）`);
    }
  }

  // 5. 枝払いの最大失点要因
  if (trends.limbing?.topLossReason) {
    const lr = trends.limbing.topLossReason;
    const zoneHint =
      trends.limbing.hotAngleZones.length > 0
        ? `（特に ${trends.limbing.hotAngleZones[0].zone}）`
        : '';
    advice.push(
      `枝払いは「${lr.label}」で平均 -${lr.avgLostPoints}点（タイム ${lr.equivalentSec}秒分）を失っています${zoneHint}`
    );
  }

  // 6. ソーチェン着脱の注意点
  if (trends.chainFitting) {
    const cf = trends.chainFitting;
    if (cf.droppedPartCount > 0) {
      advice.push(`ソーチェン着脱で部品落下が計${cf.droppedPartCount}回発生しています（落ち着いて手順確認）`);
    } else if (cf.looseChainCount > 0) {
      advice.push(`ソーチェン着脱でチェンのたるみ減点が${cf.looseChainCount}回あります`);
    }
  }

  return {
    totalRecords: active.length,
    practiceDays,
    completedDisciplineCount,
    estimatedTotalAvg: Math.round(estimatedTotalAvgRaw),
    estimatedTotalBest,
    avgPenaltyPer5: round1(avgPenaltyRaw),
    byDiscipline,
    trends,
    advice: advice.slice(0, 4),
  };
}

/** 選手別の平均得点比較一覧を作成する（実力推定総合点の降順） */
export function buildPlayerComparisonList(records: ScoreRecord[]): PlayerComparisonRow[] {
  const byPlayer = new Map<string, ScoreRecord[]>();
  for (const r of records) {
    if (r.deleted) continue;
    const nm = r.playerName.trim();
    if (!nm) continue;
    const arr = byPlayer.get(nm) ?? [];
    arr.push(r);
    byPlayer.set(nm, arr);
  }

  const rows: PlayerComparisonRow[] = [];
  for (const [playerName, list] of byPlayer.entries()) {
    const rep = buildPlayerAnalyticsReport(list);
    const avgByDiscipline = {} as Record<DisciplineId, number | null>;
    for (const d of DISCIPLINE_LIST) {
      avgByDiscipline[d.id] = rep.byDiscipline[d.id].avgScore;
    }
    rows.push({
      playerName,
      recordCount: rep.totalRecords,
      practiceDays: rep.practiceDays,
      completedDisciplineCount: rep.completedDisciplineCount,
      estimatedTotalAvg: rep.estimatedTotalAvg,
      estimatedTotalBest: rep.estimatedTotalBest,
      avgPenaltyPer5: rep.avgPenaltyPer5,
      avgByDiscipline,
    });
  }

  return rows.sort((a, b) => {
    if (b.estimatedTotalAvg !== a.estimatedTotalAvg) {
      return b.estimatedTotalAvg - a.estimatedTotalAvg;
    }
    if (b.recordCount !== a.recordCount) return b.recordCount - a.recordCount;
    return a.playerName.localeCompare(b.playerName, 'ja');
  });
}

/** 目標点シミュレーターの個別改善提案 */
export interface GoalImprovementItem {
  discipline: DisciplineId;
  title: string;
  detail: string;
  gainPoints: number;
}

/** 目標点シミュレーター結果 */
export interface GoalSimulationResult {
  targetScore: number;
  currentAvgTotal: number;
  gap: number;
  achieved: boolean;
  totalPotentialGain: number;
  projectedTotal: number;
  suggestions: GoalImprovementItem[];
}

/** 過去データから目標点達成に向けた現実的な伸びしろを試算する */
export function buildGoalSimulation(
  report: PlayerAnalyticsReport,
  targetScore = 1200
): GoalSimulationResult {
  const safeTarget = Math.max(0, Math.round(targetScore));
  const currentAvgTotal = report.estimatedTotalAvg;
  const gap = Math.max(0, safeTarget - currentAvgTotal);
  const achieved = currentAvgTotal >= safeTarget && report.totalRecords > 0;

  if (report.totalRecords === 0) {
    return {
      targetScore: safeTarget,
      currentAvgTotal: 0,
      gap: safeTarget,
      achieved: false,
      totalPotentialGain: 0,
      projectedTotal: 0,
      suggestions: [],
    };
  }

  const candidates: GoalImprovementItem[] = [];
  const { byDiscipline, trends } = report;

  // 1. 枝払いの伸びしろ（最大のミス項目削減／タイム2秒短縮）
  const lm = byDiscipline.limbing;
  if (lm.count > 0) {
    if (trends.limbing?.topLossReason && trends.limbing.topLossReason.avgLostPoints >= 10) {
      const gain = Math.min(80, Math.round(trends.limbing.topLossReason.avgLostPoints));
      candidates.push({
        discipline: 'limbing',
        title: `枝払い：${trends.limbing.topLossReason.label}をゼロに`,
        detail: `現在の平均失点分をそのまま上乗せできます`,
        gainPoints: gain,
      });
    } else if ((lm.avgPenalty ?? 0) >= 15) {
      const gain = Math.min(60, Math.round(lm.avgPenalty ?? 0));
      candidates.push({
        discipline: 'limbing',
        title: '枝払いの減点削減',
        detail: `現在の平均減点 -${lm.avgPenalty}点 を減らすだけで大きく伸びます`,
        gainPoints: gain,
      });
    } else if (lm.avgTimeSec !== null && lm.avgTimeSec > 28) {
      candidates.push({
        discipline: 'limbing',
        title: '枝払いタイム 2秒短縮',
        detail: `平均 ${lm.avgTimeSec}秒 → ${(lm.avgTimeSec - 2).toFixed(1)}秒で +8点（0.5秒=2点）`,
        gainPoints: 8,
      });
    }
  } else {
    candidates.push({
      discipline: 'limbing',
      title: '枝払い競技を記録（標準360点）',
      detail: '完走200点＋標準タイムで大幅に加点されます',
      gainPoints: 360,
    });
  }

  // 2. 伐倒の伸びしろ（ずれ短縮／左右ツル修正／減点削減）
  const fl = byDiscipline.felling;
  if (fl.count > 0) {
    if ((fl.avgPenalty ?? 0) >= 15) {
      const gain = Math.min(60, Math.round(fl.avgPenalty ?? 0));
      candidates.push({
        discipline: 'felling',
        title: '伐倒ペナルティ削減',
        detail: `手順確認で平均 -${fl.avgPenalty}点 の失点を解消`,
        gainPoints: gain,
      });
    } else if (trends.felling?.avgDeviationCm !== null && (trends.felling?.avgDeviationCm ?? 0) > 10) {
      const saveCm = Math.min(30, Math.round((trends.felling?.avgDeviationCm ?? 0) * 0.5));
      if (saveCm >= 5) {
        candidates.push({
          discipline: 'felling',
          title: `伐倒ずれを ${saveCm}cm 詰める`,
          detail: `平均ずれ ${trends.felling?.avgDeviationCm}cm を半分近づけるだけで直結加点`,
          gainPoints: saveCm,
        });
      }
    } else if ((fl.avgScore ?? 0) < 620) {
      const gain = Math.min(30, Math.round(620 - (fl.avgScore ?? 0)));
      if (gain >= 5) {
        candidates.push({
          discipline: 'felling',
          title: '伐倒ツル・受口精度の安定化',
          detail: '左右のツル幅・ツル高を最適範囲内に揃える',
          gainPoints: gain,
        });
      }
    }
  } else {
    candidates.push({
      discipline: 'felling',
      title: '伐倒競技を記録（標準550点）',
      detail: '最も配点が高い種目のため、記録すると合計が大きく上がります',
      gainPoints: 550,
    });
  }

  // 3. 接地丸太の伸びしろ
  const pb = byDiscipline.precisionBucking;
  if (pb.count > 0) {
    const boardHits =
      (trends.precision?.boardDamageLog1Count ?? 0) +
      (trends.precision?.boardDamageLog2Count ?? 0);
    if (boardHits > 0) {
      candidates.push({
        discipline: 'precisionBucking',
        title: '接地丸太：敷板傷ゼロの徹底',
        detail: `過去${boardHits}本で0点化が発生。伐り残し2〜3mmでも傷なしなら大幅加点`,
        gainPoints: 70,
      });
    } else if (trends.precision?.avgRemainingMm !== null && (trends.precision?.avgRemainingMm ?? 0) >= 3) {
      const rem = trends.precision!.avgRemainingMm!;
      const gain = Math.min(40, Math.round(rem * 2));
      candidates.push({
        discipline: 'precisionBucking',
        title: '接地丸太：伐り残しを減らす',
        detail: `現在平均 ${rem}mm（1mmあたり4点＝2本分）。残り1mmに近づけると +${gain}点`,
        gainPoints: gain,
      });
    } else if ((pb.avgPenalty ?? 0) >= 15) {
      candidates.push({
        discipline: 'precisionBucking',
        title: '接地丸太の減点削減',
        detail: `平均減点 -${pb.avgPenalty}点 の解消`,
        gainPoints: Math.round(pb.avgPenalty ?? 0),
      });
    }
  } else {
    candidates.push({
      discipline: 'precisionBucking',
      title: '接地丸太を記録（標準210点）',
      detail: '未計測の接地丸太を記録すると推定総合点が更新されます',
      gainPoints: 210,
    });
  }

  // 4. 丸太合わせ輪切りの伸びしろ
  const cc = byDiscipline.combinedCuts;
  if (cc.count > 0) {
    if ((cc.avgPenalty ?? 0) >= 15) {
      candidates.push({
        discipline: 'combinedCuts',
        title: '合わせ輪切りの減点削減',
        detail: `ライン内収め等で平均 -${cc.avgPenalty}点 を削減`,
        gainPoints: Math.min(60, Math.round(cc.avgPenalty ?? 0)),
      });
    } else if (trends.combined?.avgStepMm !== null && (trends.combined?.avgStepMm ?? 0) > 2) {
      const step = trends.combined!.avgStepMm!;
      const gain = Math.min(35, Math.round((step - 1) * 6));
      if (gain >= 6) {
        candidates.push({
          discipline: 'combinedCuts',
          title: '合わせ段差を 1mm以下に',
          detail: `現在平均段差 ${step}mm を改善（2本分で効果大）`,
          gainPoints: gain,
        });
      }
    }
  } else {
    candidates.push({
      discipline: 'combinedCuts',
      title: '合わせ輪切りを記録（標準170点）',
      detail: '未計測の合わせ輪切りを記録すると推定総合点が更新されます',
      gainPoints: 170,
    });
  }

  // 5. ソーチェン着脱の伸びしろ
  const cf = byDiscipline.chainFitting;
  if (cf.count > 0) {
    if ((cf.avgPenalty ?? 0) >= 15) {
      candidates.push({
        discipline: 'chainFitting',
        title: 'ソーチェン着脱の減点・脱落ゼロ',
        detail: `部品落下・たるみを無くし平均 -${cf.avgPenalty}点 を回収`,
        gainPoints: Math.min(50, Math.round(cf.avgPenalty ?? 0)),
      });
    } else if ((cf.avgScore ?? 0) < 100) {
      const gain = Math.min(24, Math.round(100 - (cf.avgScore ?? 0)));
      if (gain >= 6) {
        candidates.push({
          discipline: 'chainFitting',
          title: '着脱タイム短縮で基準100点超え',
          detail: '0.4〜0.5秒短縮ごとに +2点（タイムだけでなく落ち着いて確実な組付けを）',
          gainPoints: gain,
        });
      }
    }
  } else {
    candidates.push({
      discipline: 'chainFitting',
      title: 'ソーチェン着脱を記録（標準95点）',
      detail: '未計測の着脱を記録すると推定総合点が更新されます',
      gainPoints: 95,
    });
  }

  const suggestions = candidates
    .filter((c) => c.gainPoints > 0)
    .sort((a, b) => b.gainPoints - a.gainPoints)
    .slice(0, 4);

  const totalPotentialGain = suggestions.reduce((acc, s) => acc + s.gainPoints, 0);
  const projectedTotal = currentAvgTotal + totalPotentialGain;

  return {
    targetScore: safeTarget,
    currentAvgTotal,
    gap,
    achieved,
    totalPotentialGain,
    projectedTotal,
    suggestions,
  };
}
