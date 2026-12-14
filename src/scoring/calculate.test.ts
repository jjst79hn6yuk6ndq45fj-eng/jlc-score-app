import { describe, expect, it } from 'vitest';
import {
  calcCombinedAnglePoint,
  calcCombinedStepPoint,
  calcPrecisionAnglePoint,
  calcPrecisionRemainingPoint,
  calculateChainFittingScore,
  calculateCombinedCutsScore,
  calculateCombinedSummary,
  calculateFellingScore,
  calculateLimbingScore,
  calculatePrecisionBuckingScore,
  createInitialPayload,
  formatMinutesSeconds,
} from './calculate';
import { analyzePlayerTrends } from './analytics';
import {
  JLC_LATEST_LIMBING_PATTERN,
  toggleBranchMarkWithScore,
  updateLimbingPenaltyWithMarks,
} from './limbingPattern';
import {
  ChainFittingInput,
  CombinedCutsInput,
  FellingInput,
  LimbingInput,
  PrecisionBuckingInput,
  ScoreRecord,
} from '../types/jlc';

describe('伐倒競技の採点（2024公式スコアシート・簡易方式・mm入力準拠）', () => {
  it('全項目最適値で満点660点になること', () => {
    const input: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      time1: 180,
      deviationCm: 0,
      sinkDepthMm: 100,
      sinkAngleDeg: 50,
      hingeWidth1Mm: 30,
      hingeWidth2Mm: 30,
      hingeHeight1Mm: 25,
      hingeHeight2Mm: 30,
    };
    const res = calculateFellingScore(input);
    expect(res.earnedPoints).toBe(660);
    expect(res.finalScore).toBe(660);
  });

  it('2024公式Excelのテスト値（69mm, 44.9°, 24.9/35.1mm, 19.9/35.1mm）が厳しい側丸めで一致すること', () => {
    const input: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      time1: 180, // 60点
      deviationCm: 400, // 0点
      sinkDepthMm: 69, // 6.9cm -> floor->6 => 15点
      sinkAngleDeg: 44.9, // floor->44 => 50点
      hingeWidth1Mm: 24.9, // floor->24 => 56点
      hingeWidth2Mm: 35.1, // ceil->36 => 56点
      hingeHeight1Mm: 19.9, // floor->19 => 55点
      hingeHeight2Mm: 35.1, // ceil->36 => 55点
    };
    const res = calculateFellingScore(input);
    // 60 + 0 + 15 + 50 + 56 + 55 = 236点
    expect(res.earnedPoints).toBe(236);
    expect(res.finalScore).toBe(236);
  });

  it('受口・深さ(mm)の境界値（70mm=20点, 120mm=20点, 121mm=15点）と旧cmデータの互換が正しいこと', () => {
    const mkDepth = (sinkDepthMm: number | null, sinkDepthCm?: number | null): FellingInput => ({
      ...(createInitialPayload('felling') as FellingInput),
      sinkDepthMm,
      sinkDepthCm,
    });
    expect(calculateFellingScore(mkDepth(70)).earnedPoints).toBe(20);
    expect(calculateFellingScore(mkDepth(120)).earnedPoints).toBe(20);
    expect(calculateFellingScore(mkDepth(121)).earnedPoints).toBe(15);
    expect(calculateFellingScore(mkDepth(null, 6.9)).earnedPoints).toBe(15);
  });

  it('左右のツル幅・ツル高は、左が悪い場合でも右が悪い場合でも低い方の点数が採用されること', () => {
    const leftWorse: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      hingeWidth1Mm: 20, // 左が40点
      hingeWidth2Mm: 30, // 右が60点
      hingeHeight1Mm: 25, // 左が60点
      hingeHeight2Mm: 40, // 右が35点
    };
    const res = calculateFellingScore(leftWorse);
    expect(res.earnedPoints).toBe(40 + 35);

    const rightWorse: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      hingeWidth1Mm: 30, // 左60点
      hingeWidth2Mm: 40, // 右40点
      hingeHeight1Mm: 18, // 左50点
      hingeHeight2Mm: 25, // 右60点
    };
    expect(calculateFellingScore(rightWorse).earnedPoints).toBe(40 + 50);
  });

  it('秒数の「○分○○秒」整形が正しいこと', () => {
    expect(formatMinutesSeconds(165)).toBe('2分45秒');
    expect(formatMinutesSeconds(180)).toBe('3分00秒');
    expect(formatMinutesSeconds(165.5, 1)).toBe('2分45.5秒');
  });

  it('5分（300秒）以上かかった場合、他が満点でも0点になること', () => {
    const input: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      time1: 300,
      deviationCm: 0,
      sinkDepthMm: 90,
      sinkAngleDeg: 50,
      hingeWidth1Mm: 30,
      hingeHeight1Mm: 25,
    };
    const res = calculateFellingScore(input);
    expect(res.disqualifiedZero).toBe(true);
    expect(res.finalScore).toBe(0);
  });

  it('ペナルティが基礎点を上回ってもマイナスにならず0点止まりになること', () => {
    const input: FellingInput = {
      ...(createInitialPayload('felling') as FellingInput),
      time1: 240, // 0点
      deviationCm: 380, // 20点
      penalties: { fs_14_out_of_range_cut: 1 }, // -100点
    };
    const res = calculateFellingScore(input);
    expect(res.finalScore).toBe(0);
    expect(res.totalPenaltyPoints).toBe(100);
  });
});

describe('ソーチェン着脱競技の採点（表9準拠）', () => {
  it('グループ1の境界値（8.1-8.5=140, 18.1-18.5=100, 18.6-19.0=99, 27.1-27.5=82）が一致すること', () => {
    const mk = (t: number): ChainFittingInput => ({
      ...(createInitialPayload('chainFitting') as ChainFittingInput),
      group: 1,
      time1: t,
    });
    expect(calculateChainFittingScore(mk(8.1)).finalScore).toBe(140);
    expect(calculateChainFittingScore(mk(8.5)).finalScore).toBe(140);
    expect(calculateChainFittingScore(mk(8.6)).finalScore).toBe(138);
    expect(calculateChainFittingScore(mk(18.0)).finalScore).toBe(102);
    expect(calculateChainFittingScore(mk(18.1)).finalScore).toBe(100);
    expect(calculateChainFittingScore(mk(18.5)).finalScore).toBe(100);
    expect(calculateChainFittingScore(mk(18.6)).finalScore).toBe(99);
    expect(calculateChainFittingScore(mk(27.5)).finalScore).toBe(82);
  });

  it('グループ2の境界値（4.6-4.9=140, 12.6-12.9=100, 13.0-13.3=99, 19.8-20.1=82）が一致すること', () => {
    const mk = (t: number): ChainFittingInput => ({
      ...(createInitialPayload('chainFitting') as ChainFittingInput),
      group: 2,
      time1: t,
    });
    expect(calculateChainFittingScore(mk(4.6)).finalScore).toBe(140);
    expect(calculateChainFittingScore(mk(4.9)).finalScore).toBe(140);
    expect(calculateChainFittingScore(mk(5.0)).finalScore).toBe(138);
    expect(calculateChainFittingScore(mk(12.5)).finalScore).toBe(102);
    expect(calculateChainFittingScore(mk(12.6)).finalScore).toBe(100);
    expect(calculateChainFittingScore(mk(12.9)).finalScore).toBe(100);
    expect(calculateChainFittingScore(mk(13.0)).finalScore).toBe(99);
    expect(calculateChainFittingScore(mk(20.1)).finalScore).toBe(82);
  });

  it('後続競技での脱落フラグONで0点になること', () => {
    const input: ChainFittingInput = {
      ...(createInitialPayload('chainFitting') as ChainFittingInput),
      group: 1,
      time1: 10.0,
      chainFellOffInLaterEvents: true,
    };
    const res = calculateChainFittingScore(input);
    expect(res.finalScore).toBe(0);
    expect(res.disqualifiedZero).toBe(true);
  });
});

describe('丸太合わせ輪切り競技の採点（表10・11・12準拠）', () => {
  it('角度と段差の境界値が正確であること', () => {
    expect(calcCombinedAnglePoint(88.75)).toBe(30);
    expect(calcCombinedAnglePoint(91.24)).toBe(30);
    expect(calcCombinedAnglePoint(88.74)).toBe(27);
    expect(calcCombinedAnglePoint(91.25)).toBe(27);
    expect(calcCombinedAnglePoint(84.24)).toBe(0);
    expect(calcCombinedAnglePoint(95.75)).toBe(0);

    expect(calcCombinedStepPoint(0)).toBe(45);
    expect(calcCombinedStepPoint(1)).toBe(45);
    expect(calcCombinedStepPoint(2)).toBe(40);
    expect(calcCombinedStepPoint(3)).toBe(36);
    expect(calcCombinedStepPoint(14)).toBe(3);
    expect(calcCombinedStepPoint(15)).toBe(0);
  });

  it('複数箇所角度のうち最低点が採用され、1本目失敗で1本目のみ0点になること', () => {
    const input: CombinedCutsInput = {
      ...(createInitialPayload('combinedCuts') as CombinedCutsInput),
      group: 1,
      time1: 25, // 55点
      log1: { angles: [90, 88.0, 90, 90], stepMm: 1 }, // 失敗フラグで0点になる予定
      log2: { angles: [90, 88.5, null, null], stepMm: 2 }, // 27 + 40 = 67点
      penalties: { cc_8_log1_fail: 1 },
    };
    const res = calculateCombinedCutsScore(input);
    expect(res.log1Zeroed).toBe(true);
    expect(res.earnedPoints).toBe(55 + 0 + 67);
    expect(res.finalScore).toBe(122);
  });
});

describe('接地丸太輪切り競技の採点（表13・14・15準拠）', () => {
  it('角度と伐り残しの計算が一致し、敷板傷で該当丸太が0点・おがくず除去で全体0点になること', () => {
    expect(calcPrecisionAnglePoint(88.75)).toBe(20);
    expect(calcPrecisionAnglePoint(85.74)).toBe(0);
    expect(calcPrecisionRemainingPoint(0)).toBe(80);
    expect(calcPrecisionRemainingPoint(20)).toBe(40);
    expect(calcPrecisionRemainingPoint(40)).toBe(0);

    const input: PrecisionBuckingInput = {
      ...(createInitialPayload('precisionBucking') as PrecisionBuckingInput),
      group: 2,
      time1: 22, // 55点
      log1: { angles: [90, 90, 90], remainingMm: 0 }, // 敷板傷で0点
      log2: { angles: [90, 88.5, 90], remainingMm: 5 }, // 17 + 70 = 87点
      penalties: { pb_1_log1_board_or_uncut: 1 },
    };
    const res = calculatePrecisionBuckingScore(input);
    expect(res.earnedPoints).toBe(55 + 87);
    expect(res.finalScore).toBe(142);

    const disqualified = calculatePrecisionBuckingScore({
      ...input,
      penalties: { pb_7_moved_sawdust: 1 },
    });
    expect(disqualified.finalScore).toBe(0);
    expect(disqualified.disqualifiedZero).toBe(true);
  });
});

describe('枝払い競技の採点（表16準拠）', () => {
  it('2024公式スコアシートのタイム対応（10.0-10.4=280, 20.0-20.4=240, 30.0-30.4=200）と安全No.7=-50点', () => {
    const mk = (t: number, safetyPenalties: Record<string, number> = {}): LimbingInput => ({
      ...(createInitialPayload('limbing') as LimbingInput),
      time1: t,
      finished: true,
      safetyPenalties,
    });
    // 基礎200 + タイム280 = 480
    expect(calculateLimbingScore(mk(10.0)).finalScore).toBe(480);
    expect(calculateLimbingScore(mk(10.4)).finalScore).toBe(480);
    expect(calculateLimbingScore(mk(10.5)).finalScore).toBe(478);
    expect(calculateLimbingScore(mk(20.0)).finalScore).toBe(440);
    expect(calculateLimbingScore(mk(30.0)).finalScore).toBe(400);
    expect(calculateLimbingScore(mk(30.4)).finalScore).toBe(400);
    expect(calculateLimbingScore(mk(30.5)).finalScore).toBe(398);
    // 枝払いのみ片手離し(-50)
    expect(calculateLimbingScore(mk(30.0, { safety_7_one_hand: 2 })).finalScore).toBe(300);
  });
});

describe('5種目総合集計と着脱連動0点ルール', () => {
  it('合わせ輪切りでチェン不具合があると、同日のソーチェン着脱が総合で連動0点になること', () => {
    const chainPayload = {
      ...(createInitialPayload('chainFitting') as ChainFittingInput),
      group: 1 as const,
      time1: 12.0, // 126点
    };
    const chainRes = calculateChainFittingScore(chainPayload);

    const combinedPayload = {
      ...(createInitialPayload('combinedCuts') as CombinedCutsInput),
      group: 1 as const,
      time1: 30,
      log1: { angles: [90, null, null, null] as [number, null, null, null], stepMm: 1 },
      log2: { angles: [90, null, null, null] as [number, null, null, null], stepMm: 1 },
      penalties: { cc_1_chain_trouble: 1 }, // 時間0点＋着脱0点連動
    };
    const combinedRes = calculateCombinedCutsScore(combinedPayload);

    const mkRec = (discipline: 'chainFitting' | 'combinedCuts', payload: ScoreRecord['payload'], res: ReturnType<typeof calculateChainFittingScore>): ScoreRecord => ({
      id: discipline,
      playerName: '山田太郎',
      date: '2026-12-11',
      eventName: '練習',
      competitionClass: 'プロフェッショナル',
      discipline,
      payload,
      summary: {
        finalScore: res.finalScore,
        earnedPoints: res.earnedPoints,
        totalPenaltyPoints: res.totalPenaltyPoints,
        avgTimeSec: res.tieBreak.avgTimeSec,
        disqualifiedZero: res.disqualifiedZero,
        triggersChainZeroLink: res.triggersChainZeroLink,
        modeLabel: '',
      },
      memo: '',
      createdAt: '2026-12-11T10:00:00Z',
      updatedAt: '2026-12-11T10:00:00Z',
    });

    const summary = calculateCombinedSummary([
      mkRec('chainFitting', chainPayload, chainRes),
      mkRec('combinedCuts', combinedPayload, combinedRes),
    ]);

    expect(summary.chainZeroedByLaterEvent).toBe(true);
    expect(summary.scoresByDiscipline.chainFitting.effectiveScore).toBe(0);
    expect(summary.scoresByDiscipline.combinedCuts.effectiveScore).toBe(150);
    expect(summary.totalScore).toBe(150);
  });
});

describe('方向別ラベルと選手傾向・失敗分析', () => {
  it('合わせ・接地のbreakdownに方向ラベル（上/下/左/右）と最低点マークが含まれること', () => {
    const ccRes = calculateCombinedCutsScore({
      ...(createInitialPayload('combinedCuts') as CombinedCutsInput),
      group: 1,
      time1: 30,
      log1: { angles: [90.0, 90.0, 87.5, 90.0], stepMm: 1 },
      log2: { angles: [90.0, 90.0, 90.0, 90.0], stepMm: 1 },
    });
    const log1Angle = ccRes.breakdown.find((b) => b.label.includes('1本目 角度'));
    expect(log1Angle?.valueLabel).toContain('左87.5°(低)');
    expect(log1Angle?.valueLabel).toContain('上90.0°');

    const pbRes = calculatePrecisionBuckingScore({
      ...(createInitialPayload('precisionBucking') as PrecisionBuckingInput),
      group: 1,
      time1: 30,
      log1: { angles: [90.0, 90.0, 88.0], remainingMm: 0 },
      log2: { angles: [90.0, 90.0, 90.0], remainingMm: 0 },
    });
    const pbAngle = pbRes.breakdown.find((b) => b.label.includes('1本目 角度'));
    expect(pbAngle?.valueLabel).toContain('右88.0°(低)');
  });

  it('analyzePlayerTrendsが合わせ・接地の崩れやすい方向、敷板傷回数、伐倒左右偏り、ペナルティTOP3を返すこと', () => {
    const mkBase = (
      id: string,
      discipline: ScoreRecord['discipline'],
      payload: ScoreRecord['payload']
    ): ScoreRecord => ({
      id,
      playerName: 'テスト選手',
      date: '2026-12-13',
      eventName: '練習',
      competitionClass: 'プロフェッショナル',
      discipline,
      payload,
      summary: {
        finalScore: 100,
        earnedPoints: 120,
        totalPenaltyPoints: 20,
        avgTimeSec: 30,
        disqualifiedZero: false,
        triggersChainZeroLink: false,
        modeLabel: '',
      },
      memo: '',
      createdAt: '2026-12-13T10:00:00Z',
      updatedAt: '2026-12-13T10:00:00Z',
    });

    const records: ScoreRecord[] = [
      mkBase('1', 'combinedCuts', {
        ...(createInitialPayload('combinedCuts') as CombinedCutsInput),
        log1: { angles: [90, 90, 88.0, 90], stepMm: 2 },
        log2: { angles: [90, 90, 88.5, 90], stepMm: 4 },
        penalties: { cc_8_log1_fail: 1, cc_2_flying: 1 },
      }),
      mkBase('2', 'precisionBucking', {
        ...(createInitialPayload('precisionBucking') as PrecisionBuckingInput),
        log1: { angles: [90, 90, 87.0], remainingMm: 2 },
        log2: { angles: [90, 90, 90.0], remainingMm: 4 },
        penalties: { pb_1_log1_board_or_uncut: 1 },
      }),
      mkBase('3', 'felling', {
        ...(createInitialPayload('felling') as FellingInput),
        hingeWidth1Mm: 22, // 左が悪い
        hingeWidth2Mm: 30,
        hingeHeight1Mm: 25,
        hingeHeight2Mm: 40, // 右が悪い
        penalties: { fs_3_flying: 1 },
      }),
    ];

    const trends = analyzePlayerTrends(records);
    expect(trends.combined?.weakestDirection).toBe('左');
    expect(trends.combined?.avgStepMm).toBe(3);
    expect(trends.combined?.failLogCount).toBe(1);

    expect(trends.precision?.weakestDirection).toBe('右');
    expect(trends.precision?.avgRemainingMm).toBe(3);
    expect(trends.precision?.boardDamageLog1Count).toBe(1);
    expect(trends.precision?.boardDamageLog2Count).toBe(0);

    expect(trends.felling?.leftWidthWorseCount).toBe(1);
    expect(trends.felling?.rightHeightWorseCount).toBe(1);
    expect(trends.topPenalties.length).toBeGreaterThan(0);
  });

  it('analyzePlayerTrendsが枝払いの最大失点・タイム換算および列-番（1-3等）を正しく集計すること', () => {
    const mkLimbing = (
      id: string,
      avgTime: number,
      score: number,
      stubs: number,
      deepCuts: number,
      branchMarks: LimbingInput['branchMarks']
    ): ScoreRecord => ({
      id,
      playerName: '枝払い選手',
      date: '2026-12-13',
      eventName: '練習',
      competitionClass: 'プロフェッショナル',
      discipline: 'limbing',
      payload: {
        ...(createInitialPayload('limbing') as LimbingInput),
        time1: avgTime,
        finished: true,
        penalties: {
          lm_2_stub_over_5mm: stubs,
          lm_3_cut_depth_5mm: deepCuts,
        },
        branchMarks,
      },
      summary: {
        finalScore: score,
        earnedPoints: 400,
        totalPenaltyPoints: stubs * 20 + deepCuts * 20,
        avgTimeSec: avgTime,
        disqualifiedZero: false,
        triggersChainZeroLink: false,
        modeLabel: 'クラス分けなし',
      },
      memo: '',
      createdAt: '2026-12-13T10:00:00Z',
      updatedAt: '2026-12-13T10:00:00Z',
    });

    const trends = analyzePlayerTrends([
      mkLimbing('l1', 28.0, 348, 2, 1, [
        { type: 'stub', code: '1-3' },
        { type: 'stub', code: '1-5' },
        { type: 'deepCut', code: '2-3' },
      ]),
      mkLimbing('l2', 26.0, 376, 2, 0, [
        { type: 'deepCut', code: '1-3' },
        { type: 'stub', code: '1-3' },
      ]),
    ]);

    expect(trends.limbing?.recordCount).toBe(2);
    expect(trends.limbing?.avgTimeSec).toBe(27);
    expect(trends.limbing?.bestTimeSec).toBe(26);
    expect(trends.limbing?.avgStubCount).toBe(2);
    // 切り残し平均2個 = -40点 = 10.0秒分
    expect(trends.limbing?.topLossReason?.label).toBe('切り残し5mm超');
    expect(trends.limbing?.topLossReason?.avgLostPoints).toBe(40);
    expect(trends.limbing?.topLossReason?.equivalentSec).toBe(10);
    expect(trends.limbing?.hotRows[0]).toEqual({ row: '1列', count: 4 });
    expect(trends.limbing?.hotAngleZones).toEqual([
      { zone: '右裏(90°〜)', count: 3 },
      { zone: '右上', count: 1 },
    ]);
    expect(trends.limbing?.hotBranches[0]).toEqual({
      code: '1-3',
      count: 3,
      breakdown: '残し2・深傷1',
      angleLabel: '右90°',
    });
  });

  it('WLC2026最新枝払いパターンが9列・合計30本であること', () => {
    expect(JLC_LATEST_LIMBING_PATTERN).toHaveLength(9);
    const totalBranches = JLC_LATEST_LIMBING_PATTERN.reduce(
      (sum, row) => sum + row.branches.length,
      0
    );
    expect(totalBranches).toBe(30);
    expect(JLC_LATEST_LIMBING_PATTERN.map((r) => r.branches.length)).toEqual([
      3, 4, 3, 3, 3, 4, 4, 3, 3,
    ]);
    expect(JLC_LATEST_LIMBING_PATTERN[1].branches[3]).toMatchObject({
      code: '2-4',
      angleDeg: 100,
      angleLabel: '右100°',
    });
    expect(JLC_LATEST_LIMBING_PATTERN[5].branches[3]).toMatchObject({
      code: '6-4',
      angleDeg: 110,
      angleLabel: '右110°',
    });
    expect(JLC_LATEST_LIMBING_PATTERN[7].branches[1]).toMatchObject({
      code: '8-2',
      angleDeg: -10,
      angleLabel: '左10°',
    });
  });

  it('公式パターン図解のタップで得点（ペナルティ回数）が自動連動し、再タップや手動減算でも整合すること', () => {
    let input: LimbingInput = {
      ...(createInitialPayload('limbing') as LimbingInput),
      time1: 30.0, // 基礎200 + タイム200 = 400点
      finished: true,
    };

    // 2-4(切り残し -20) と 4-1(長傷 -40) をタップ → 合計340点
    input = toggleBranchMarkWithScore(input, 'stub', '2-4');
    input = toggleBranchMarkWithScore(input, 'longCut', '4-1');
    expect(input.penalties.lm_2_stub_over_5mm).toBe(1);
    expect(input.penalties.lm_4_cut_len_35cm).toBe(1);
    expect(calculateLimbingScore(input).finalScore).toBe(340);

    // 同じ 2-4 を再タップで解除 → 360点に戻る
    input = toggleBranchMarkWithScore(input, 'stub', '2-4');
    expect(input.penalties.lm_2_stub_over_5mm).toBe(0);
    expect(calculateLimbingScore(input).finalScore).toBe(360);

    // 下のペナルティ欄から手動で0に戻すと図解マークも連動して消える
    input = updateLimbingPenaltyWithMarks(input, 'lm_4_cut_len_35cm', 0);
    expect(input.branchMarks).toEqual([]);
    expect(calculateLimbingScore(input).finalScore).toBe(400);
  });
});
