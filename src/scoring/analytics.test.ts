import { describe, expect, it } from 'vitest';
import {
  buildGoalSimulation,
  buildPlayerAnalyticsReport,
  buildPlayerComparisonList,
} from './analytics';
import { createInitialPayload } from './calculate';
import {
  ChainFittingInput,
  CombinedCutsInput,
  DisciplineId,
  LimbingInput,
  ScoreRecord,
} from '../types/jlc';

function mkRec(
  playerName: string,
  date: string,
  discipline: DisciplineId,
  finalScore: number,
  totalPenaltyPoints: number,
  avgTimeSec: number | null,
  extra?: Partial<ScoreRecord>
): ScoreRecord {
  return {
    id: `rec_${playerName}_${date}_${discipline}_${Math.random()}`,
    playerName,
    date,
    eventName: '練習',
    competitionClass: 'プロフェッショナル',
    discipline,
    payload: createInitialPayload(discipline),
    summary: {
      finalScore,
      earnedPoints: finalScore + totalPenaltyPoints,
      totalPenaltyPoints,
      avgTimeSec,
      disqualifiedZero: extra?.summary?.disqualifiedZero ?? false,
      triggersChainZeroLink: false,
      modeLabel: '簡易方式',
    },
    memo: '',
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...extra,
  };
}

describe('過去分析・平均得点・選手比較の集計', () => {
  it('5種目の平均得点・直近3回平均・トレンド差・理論ベスト合算を正確に算出すること', () => {
    const records: ScoreRecord[] = [
      // 伐倒 4回（古い順: 500, 520, 560, 600 → 全体平均545.0 / 直近3回平均560.0 / トレンド+15.0）
      mkRec('山田', '2026-12-01', 'felling', 500, 20, 175),
      mkRec('山田', '2026-12-03', 'felling', 520, 20, 170),
      mkRec('山田', '2026-12-06', 'felling', 560, 0, 165),
      mkRec('山田', '2026-12-10', 'felling', 600, 0, 160),
      // 枝払い 2回（340, 380 → 平均360.0）
      mkRec('山田', '2026-12-01', 'limbing', 340, 20, 32),
      mkRec('山田', '2026-12-10', 'limbing', 380, 0, 28),
    ];

    const report = buildPlayerAnalyticsReport(records);
    expect(report.totalRecords).toBe(6);
    expect(report.practiceDays).toBe(4);
    expect(report.completedDisciplineCount).toBe(2);

    const f = report.byDiscipline.felling;
    expect(f.count).toBe(4);
    expect(f.avgScore).toBe(545);
    expect(f.recentAvgScore).toBe(560);
    expect(f.trendDiff).toBe(15);
    expect(f.bestScore).toBe(600);
    expect(f.bestDate).toBe('2026-12-10');
    expect(f.minScore).toBe(500);
    expect(f.avgPenalty).toBe(10);
    expect(f.avgTimeSec).toBe(167.5);
    expect(f.bestTimeSec).toBe(160);

    // 実力推定総合点 = 545 + 360 = 905, 理論ベスト = 600 + 380 = 980
    expect(report.estimatedTotalAvg).toBe(905);
    expect(report.estimatedTotalBest).toBe(980);
    expect(report.avgPenaltyPer5).toBe(20);
    expect(report.advice.some((a) => a.includes('伐倒が好調'))).toBe(true);
  });

  it('ソーチェン着脱の傾向と苦手方向アドバイスが集計されること', () => {
    const chainPayload: ChainFittingInput = {
      ...(createInitialPayload('chainFitting') as ChainFittingInput),
      incompleteOrOver3Min: false,
      penalties: { cf_1_dropped_part: 2, cf_4_loose_chain: 1 },
    };
    const combinedPayload: CombinedCutsInput = {
      ...(createInitialPayload('combinedCuts') as CombinedCutsInput),
      log1: { angles: [90, 90, 82, 90], stepMm: 1 },
      log2: { angles: [90, 90, 84, 90], stepMm: 2 },
    };

    const records: ScoreRecord[] = [
      mkRec('佐藤', '2026-12-05', 'chainFitting', 40, 90, 22.5, { payload: chainPayload }),
      mkRec('佐藤', '2026-12-06', 'combinedCuts', 160, 0, 25.0, { payload: combinedPayload }),
    ];

    const report = buildPlayerAnalyticsReport(records);
    expect(report.trends.chainFitting).not.toBeNull();
    expect(report.trends.chainFitting?.droppedPartCount).toBe(2);
    expect(report.trends.chainFitting?.looseChainCount).toBe(1);
    expect(report.trends.chainFitting?.bestTimeSec).toBe(22.5);
    expect(report.advice.some((a) => a.includes('左方向'))).toBe(true);
    expect(report.advice.some((a) => a.includes('部品落下'))).toBe(true);
  });

  it('複数選手の平均得点比較リストが推定総合点の高い順に並ぶこと', () => {
    const records: ScoreRecord[] = [
      mkRec('A選手', '2026-12-01', 'felling', 500, 0, 170),
      mkRec('B選手', '2026-12-01', 'felling', 600, 0, 160),
      mkRec('B選手', '2026-12-02', 'limbing', 350, 20, 30),
    ];

    const list = buildPlayerComparisonList(records);
    expect(list.map((r) => [r.playerName, r.estimatedTotalAvg])).toEqual([
      ['B選手', 950],
      ['A選手', 500],
    ]);
    expect(list[0].avgByDiscipline.felling).toBe(600);
    expect(list[0].avgByDiscipline.limbing).toBe(350);
  });

  it('記録が0件のときでもエラーにならず安全な初期値を返すこと', () => {
    const report = buildPlayerAnalyticsReport([]);
    expect(report.totalRecords).toBe(0);
    expect(report.estimatedTotalAvg).toBe(0);
    expect(report.advice).toEqual([]);
    expect(buildPlayerComparisonList([])).toEqual([]);
    const emptySim = buildGoalSimulation(report, 1200);
    expect(emptySim.achieved).toBe(false);
    expect(emptySim.suggestions).toEqual([]);
  });

  it('枝払いヒートマップと目標点シミュレーターの伸びしろ試算が正しく動作すること', () => {
    const limbingPayload: LimbingInput = {
      ...(createInitialPayload('limbing') as LimbingInput),
      finished: true,
      branchMarks: [
        { type: 'stub', code: '2-3' },
        { type: 'deepCut', code: '2-3' },
        { type: 'missed', code: '5-1' },
      ],
      penalties: { lm_2_stub_over_5mm: 1, lm_3_cut_depth_5mm: 1, lm_5_missed_branch: 1 },
    };

    const records: ScoreRecord[] = [
      mkRec('高橋', '2026-12-01', 'felling', 580, 0, 160),
      mkRec('高橋', '2026-12-01', 'chainFitting', 95, 0, 19.0),
      mkRec('高橋', '2026-12-01', 'combinedCuts', 180, 0, 26.0),
      mkRec('高橋', '2026-12-01', 'precisionBucking', 200, 0, 26.0),
      mkRec('高橋', '2026-12-01', 'limbing', 310, 70, 32.0, { payload: limbingPayload }),
    ];

    const report = buildPlayerAnalyticsReport(records);
    expect(report.trends.limbing?.maxBranchMissCount).toBe(2);
    expect(report.trends.limbing?.branchHeatMap['2-3']).toEqual({
      total: 2,
      stub: 1,
      deepCut: 1,
      longCut: 0,
      missed: 0,
    });

    // 現在合計 1365点 → 1200目標は達成済み、1450目標は未達成で伸びしろ提示
    const sim1200 = buildGoalSimulation(report, 1200);
    expect(sim1200.achieved).toBe(true);
    expect(sim1200.gap).toBe(0);

    const sim1450 = buildGoalSimulation(report, 1450);
    expect(sim1450.achieved).toBe(false);
    expect(sim1450.gap).toBe(85);
    expect(sim1450.suggestions.length).toBeGreaterThan(0);
    expect(sim1450.projectedTotal).toBeGreaterThan(sim1450.currentAvgTotal);
  });
});
