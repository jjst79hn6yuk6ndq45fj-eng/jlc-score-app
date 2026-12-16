import { describe, expect, it } from 'vitest';
import {
  buildTournamentBoard,
  formatTournamentBoardForShare,
} from './tournament';
import {
  ChainFittingInput,
  CombinedCutsInput,
  DisciplineId,
  FellingInput,
  LimbingInput,
  PlayerProfile,
  PrecisionBuckingInput,
  ScoreRecord,
  TournamentEventConfig,
} from '../types/jlc';
import { calculateCombinedSummary, createInitialPayload } from './calculate';

function mkPlayer(
  name: string,
  startOrder: number | null,
  competitionClass: PlayerProfile['competitionClass'] = 'プロフェッショナル'
): PlayerProfile {
  return {
    id: `pl_${name}`,
    name,
    competitionClass,
    chainsawGroup: 1,
    startOrder,
    updatedAt: '2026-12-13T09:00:00.000Z',
  };
}

function mkRecord(
  playerName: string,
  discipline: DisciplineId,
  finalScore: number,
  totalPenaltyPoints = 0,
  opts?: {
    date?: string;
    competitionClass?: ScoreRecord['competitionClass'];
    triggersChainZeroLink?: boolean;
    incompleteChain?: boolean;
    avgTimeSec?: number | null;
    deviationCm?: number | null;
  }
): ScoreRecord {
  let payload = createInitialPayload(discipline);
  if (discipline === 'chainFitting' && opts?.incompleteChain) {
    payload = { ...(payload as ChainFittingInput), incompleteOrOver3Min: true };
  }
  if (discipline === 'combinedCuts' && opts?.triggersChainZeroLink) {
    payload = {
      ...(payload as CombinedCutsInput),
      penalties: { cc_6: 1 },
    };
  }
  if (discipline === 'felling') {
    payload = {
      ...(payload as FellingInput),
      deviationCm: opts?.deviationCm ?? null,
    };
  }
  if (discipline === 'precisionBucking') {
    payload = payload as PrecisionBuckingInput;
  }
  if (discipline === 'limbing') {
    payload = payload as LimbingInput;
  }

  return {
    id: `rec_${playerName}_${discipline}_${opts?.date ?? '2026-12-13'}`,
    playerName,
    date: opts?.date ?? '2026-12-13',
    eventName: 'NTC大会',
    competitionClass: opts?.competitionClass ?? 'プロフェッショナル',
    discipline,
    payload,
    summary: {
      finalScore,
      earnedPoints: finalScore + totalPenaltyPoints,
      totalPenaltyPoints,
      avgTimeSec: opts?.avgTimeSec !== undefined ? opts.avgTimeSec : 30,
      disqualifiedZero: opts?.incompleteChain ?? false,
      triggersChainZeroLink: opts?.triggersChainZeroLink ?? false,
      modeLabel: '簡易方式',
    },
    memo: '',
    createdAt: '2026-12-13T10:00:00.000Z',
    updatedAt: '2026-12-13T10:00:00.000Z',
  };
}

describe('大会ライブボード集計・公式同点規定', () => {
  it('総合得点順および同点時のペナルティ少・伐倒高・完全同点（1位,1位,3位）を正しく判定すること', () => {
    const players = [
      mkPlayer('選手A', 1),
      mkPlayer('選手B', 2),
      mkPlayer('選手C', 3),
      mkPlayer('選手D', 4),
    ];
    const records: ScoreRecord[] = [
      // 選手Aと選手Bはともに合計600点・減点0・伐倒500・枝払い100で完全同点 → 1位(同)
      mkRecord('選手A', 'felling', 500, 0),
      mkRecord('選手A', 'limbing', 100, 0),
      mkRecord('選手B', 'felling', 500, 0),
      mkRecord('選手B', 'limbing', 100, 0),
      // 選手Cは合計600点だが減点20あり → 3位
      mkRecord('選手C', 'felling', 500, 20),
      mkRecord('選手C', 'limbing', 100, 0),
      // 選手Dは合計500点 → 4位
      mkRecord('選手D', 'felling', 400, 0),
      mkRecord('選手D', 'limbing', 100, 0),
    ];

    const board = buildTournamentBoard(records, players, '2026-12-13');
    expect(board.rowsByRank.map((r) => [r.playerName, r.rank, r.isTied])).toEqual([
      ['選手A', 1, true],
      ['選手B', 1, true],
      ['選手C', 3, false],
      ['選手D', 4, false],
    ]);
  });

  it('ソーチェン着脱の連動0点ルールが大会順位表の実効得点・順位に反映されること', () => {
    const players = [mkPlayer('太郎', 1), mkPlayer('次郎', 2)];
    const records: ScoreRecord[] = [
      // 太郎: 着脱120点だが、丸太合わせでチェン脱落 → 着脱が連動0点になり合計200点
      mkRecord('太郎', 'chainFitting', 120, 0),
      mkRecord('太郎', 'combinedCuts', 200, 0, { triggersChainZeroLink: true }),
      // 次郎: 着脱100点＋丸太合わせ180点 = 合計280点
      mkRecord('次郎', 'chainFitting', 100, 0),
      mkRecord('次郎', 'combinedCuts', 180, 0),
    ];

    const board = buildTournamentBoard(records, players, '2026-12-13');
    expect(board.rowsByRank[0].playerName).toBe('次郎');
    expect(board.rowsByRank[0].summary.totalScore).toBe(280);
    expect(board.rowsByRank[1].playerName).toBe('太郎');
    expect(board.rowsByRank[1].summary.totalScore).toBe(200);
    expect(board.rowsByRank[1].summary.chainZeroedByLaterEvent).toBe(true);
  });

  it('出走順ソートと種目別の次走者（NEXT）を自動検出すること', () => {
    const players = [
      mkPlayer('3番選手', 3),
      mkPlayer('1番選手', 1),
      mkPlayer('未採番選手', null),
      mkPlayer('2番選手', 2),
    ];
    const records: ScoreRecord[] = [
      mkRecord('1番選手', 'felling', 580, 0),
      mkRecord('3番選手', 'felling', 550, 0),
    ];

    const board = buildTournamentBoard(records, players, '2026-12-13');
    expect(board.rowsByOrder.map((r) => r.playerName)).toEqual([
      '1番選手',
      '2番選手',
      '3番選手',
      '未採番選手',
    ]);

    const fellingStat = board.disciplineStats.find((d) => d.discipline === 'felling')!;
    expect(fellingStat.completedCount).toBe(2);
    expect(fellingStat.totalPlayers).toBe(4);
    expect(fellingStat.nextPlayer?.playerName).toBe('2番選手');

    const chainStat = board.disciplineStats.find((d) => d.discipline === 'chainFitting')!;
    expect(chainStat.nextPlayer?.playerName).toBe('1番選手');
  });

  it('クラス絞り込みと未出走選手の順位null・全体進捗計算が正しいこと', () => {
    const players = [
      mkPlayer('プロ1', 1, 'プロフェッショナル'),
      mkPlayer('プロ2', 2, 'プロフェッショナル'),
      mkPlayer('ジュニア1', 3, 'ジュニア(U24)'),
    ];
    const records: ScoreRecord[] = [
      mkRecord('プロ1', 'felling', 600, 0),
      mkRecord('プロ1', 'chainFitting', 120, 0),
      mkRecord('プロ1', 'combinedCuts', 180, 0),
      mkRecord('プロ1', 'precisionBucking', 220, 0),
      mkRecord('プロ1', 'limbing', 350, 0),
      mkRecord('ジュニア1', 'felling', 500, 0, { competitionClass: 'ジュニア(U24)' }),
    ];

    const proBoard = buildTournamentBoard(records, players, '2026-12-13', 'プロフェッショナル');
    expect(proBoard.totalPlayers).toBe(2);
    expect(proBoard.finishedAllCount).toBe(1);
    expect(proBoard.totalTrialsCompleted).toBe(5);
    expect(proBoard.totalTrialsExpected).toBe(10);
    expect(proBoard.progressPercent).toBe(50);
    expect(proBoard.rowsByRank[0].rank).toBe(1);
    expect(proBoard.rowsByRank[1].playerName).toBe('プロ2');
    expect(proBoard.rowsByRank[1].rank).toBeNull();
  });

  it('LINE共有用の速報順位表テキストが正しく生成されること', () => {
    const players = [mkPlayer('山田', 1)];
    const records: ScoreRecord[] = [mkRecord('山田', 'felling', 610, 20)];
    const board = buildTournamentBoard(records, players, '2026-12-13');
    const text = formatTournamentBoardForShare(board, 'NTC');

    expect(text).toContain('【NTC 大会速報】');
    expect(text).toContain('1位 #1 山田 : 610点 (1/5種目 減点-20)');
    expect(text).toContain('伐倒:610 着脱:-');
  });

  it('出場選択されたメンバーのみが当日・未来日のボードに集計され分母にも反映されること', () => {
    const players: PlayerProfile[] = [
      { ...mkPlayer('出場A', 1), participating: true },
      { ...mkPlayer('待機B', 2), participating: false },
      { ...mkPlayer('出場C', 3), participating: true },
      { ...mkPlayer('待機D', 4), participating: false },
    ];
    const records: ScoreRecord[] = [
      mkRecord('出場A', 'felling', 600, 0, { date: '2026-12-20' }),
    ];

    const futureBoard = buildTournamentBoard(records, players, '2026-12-20', 'all', '2026-12-13');
    expect(futureBoard.totalPlayers).toBe(2);
    expect(futureBoard.totalTrialsExpected).toBe(10);
    expect(futureBoard.totalTrialsCompleted).toBe(1);
    expect(futureBoard.rowsByOrder.map((r) => r.playerName)).toEqual(['出場A', '出場C']);
  });

  it('全員が不参加（待機）かつ記録0件のときはtotalPlayersが0になること', () => {
    const players: PlayerProfile[] = [
      { ...mkPlayer('待機1', 1), participating: false },
      { ...mkPlayer('待機2', 2), participating: false },
    ];
    const board = buildTournamentBoard([], players, '2026-12-13', 'all', '2026-12-13');
    expect(board.totalPlayers).toBe(0);
    expect(board.totalTrialsExpected).toBe(0);
    expect(board.rowsByRank).toEqual([]);
  });

  it('過去日を見返すときは現在の出場チェックではなくその日に記録がある選手のみ表示されること', () => {
    const players: PlayerProfile[] = [
      { ...mkPlayer('今回出場のみ', 1), participating: true },
      { ...mkPlayer('前回出場・今回待機', 2), participating: false },
    ];
    const records: ScoreRecord[] = [
      mkRecord('前回出場・今回待機', 'felling', 590, 0, { date: '2026-12-01' }),
    ];

    const pastBoard = buildTournamentBoard(records, players, '2026-12-01', 'all', '2026-12-13');
    expect(pastBoard.totalPlayers).toBe(1);
    expect(pastBoard.rowsByRank[0].playerName).toBe('前回出場・今回待機');
    expect(pastBoard.rowsByRank[0].startOrder).toBe(2);
  });

  it('種目別部門賞（1位）と0点除外・同点判定・クラス絞込・LINE共有出力が正しく動作すること', () => {
    const players: PlayerProfile[] = [
      mkPlayer('選手A', 1, 'プロフェッショナル'),
      mkPlayer('選手B', 2, 'プロフェッショナル'),
      mkPlayer('選手C', 3, 'プロフェッショナル'),
      mkPlayer('ジュニアD', 4, 'ジュニア(U24)'),
    ];
    const records: ScoreRecord[] = [
      // 伐倒：A=620(0罰・ずれ10cm) vs B=620(0罰・ずれ5cm) → Bが単独1位
      mkRecord('選手A', 'felling', 620, 0, { deviationCm: 10, avgTimeSec: 150 }),
      mkRecord('選手B', 'felling', 620, 0, { deviationCm: 5, avgTimeSec: 155 }),
      // 着脱：A=120(0罰・20秒) vs C=120(0罰・20秒) → 完全同率1位
      mkRecord('選手A', 'chainFitting', 120, 0, { avgTimeSec: 20 }),
      mkRecord('選手C', 'chainFitting', 120, 0, { avgTimeSec: 20 }),
      // 合わせ：Bが部品脱落でCもAも0点ではなく、Bのみ0点テスト用
      mkRecord('選手B', 'combinedCuts', 0, 0),
      // 枝払い：C=380(減点0) vs A=380(減点20) → 減点少のCが単独1位
      mkRecord('選手C', 'limbing', 380, 0, { avgTimeSec: 32 }),
      mkRecord('選手A', 'limbing', 380, 20, { avgTimeSec: 30 }),
      // ジュニアDは枝払い390点（全クラスでは1位だが、プロ絞り込みでは除外される）
      mkRecord('ジュニアD', 'limbing', 390, 0, {
        competitionClass: 'ジュニア(U24)',
        avgTimeSec: 29,
      }),
    ];

    // プロのみ絞り込み
    const proBoard = buildTournamentBoard(records, players, '2026-12-13', 'プロフェッショナル');
    expect(proBoard.disciplineLeaders.felling).toEqual({
      score: 620,
      winners: ['選手B'],
      isTied: false,
    });
    expect(proBoard.disciplineLeaders.chainFitting).toEqual({
      score: 120,
      winners: ['選手A', '選手C'],
      isTied: true,
    });
    // 有効得点0点のみの種目・未実施種目は null
    expect(proBoard.disciplineLeaders.combinedCuts).toBeNull();
    expect(proBoard.disciplineLeaders.precisionBucking).toBeNull();
    expect(proBoard.disciplineLeaders.limbing).toEqual({
      score: 380,
      winners: ['選手C'],
      isTied: false,
    });

    const rowA = proBoard.rowsByOrder.find((r) => r.playerName === '選手A')!;
    const rowB = proBoard.rowsByOrder.find((r) => r.playerName === '選手B')!;
    const rowC = proBoard.rowsByOrder.find((r) => r.playerName === '選手C')!;
    expect(rowB.disciplineRanks.felling).toBe(1);
    expect(rowA.disciplineRanks.felling).toBe(2);
    expect(rowA.disciplineRanks.chainFitting).toBe(1);
    expect(rowC.disciplineRanks.chainFitting).toBe(1);
    expect(rowB.disciplineRanks.combinedCuts).toBeNull();
    expect(rowC.disciplineRanks.limbing).toBe(1);
    expect(rowA.disciplineRanks.limbing).toBe(2);

    // 全クラス時はジュニアDが枝払い1位になる
    const allBoard = buildTournamentBoard(records, players, '2026-12-13', 'all');
    expect(allBoard.disciplineLeaders.limbing?.winners).toEqual(['ジュニアD']);

    // LINE共有テキストに部門賞セクションが含まれる
    const shareText = formatTournamentBoardForShare(proBoard, 'NTC');
    expect(shareText).toContain('【種目別トップ（部門賞）】');
    expect(shareText).toContain('伐倒: 選手B (620点)');
    expect(shareText).toContain('着脱: 選手A・選手C (120点 同率)');
  });

  it('クラス別の実施競技設定（3競技・2競技等）で集計・進捗・連動0点・部門賞が正しく動作すること', () => {
    const eventConfig: TournamentEventConfig = {
      classDisciplines: {
        'プロフェッショナル': ['chainFitting', 'combinedCuts', 'precisionBucking'],
        'ジュニア(U24)': ['chainFitting', 'limbing'],
        'レディース': ['chainFitting', 'combinedCuts', 'precisionBucking'],
      },
      updatedAt: '2026-12-16T08:00:00.000Z',
    };

    const players: PlayerProfile[] = [
      mkPlayer('プロA', 1, 'プロフェッショナル'),
      mkPlayer('ジュニアB', 2, 'ジュニア(U24)'),
    ];

    const records: ScoreRecord[] = [
      // プロA: 輪切り系3種目 + 対象外の伐倒(650点)が混入していても合算されないこと
      mkRecord('プロA', 'felling', 650, 0),
      mkRecord('プロA', 'chainFitting', 120, 0),
      mkRecord('プロA', 'combinedCuts', 180, 0),
      mkRecord('プロA', 'precisionBucking', 240, 0),
      // ジュニアB: 着脱が未完(0点) + 枝払い(380点)。輪切り2種目不実施のため連動フラグは立っても合算に影響なし
      mkRecord('ジュニアB', 'chainFitting', 0, 0, {
        competitionClass: 'ジュニア(U24)',
        incompleteChain: true,
      }),
      mkRecord('ジュニアB', 'limbing', 380, 0, {
        competitionClass: 'ジュニア(U24)',
      }),
    ];

    // プロ絞込：3種目のみ対象・3/3完走・伐倒650点は除外
    const proBoard = buildTournamentBoard(
      records,
      players,
      '2026-12-13',
      'プロフェッショナル',
      undefined,
      eventConfig
    );
    expect(proBoard.activeDisciplines).toEqual([
      'chainFitting',
      'combinedCuts',
      'precisionBucking',
    ]);
    expect(proBoard.totalPlayers).toBe(1);
    expect(proBoard.finishedAllCount).toBe(1);
    expect(proBoard.totalTrialsExpected).toBe(3);
    expect(proBoard.totalTrialsCompleted).toBe(3);
    expect(proBoard.progressPercent).toBe(100);
    expect(proBoard.disciplineStats.map((s) => s.discipline)).toEqual([
      'chainFitting',
      'combinedCuts',
      'precisionBucking',
    ]);
    expect(proBoard.rowsByRank[0].summary.totalScore).toBe(540);
    expect(proBoard.rowsByRank[0].summary.completedCount).toBe(3);
    expect(proBoard.disciplineLeaders.felling).toBeNull();
    expect(formatTournamentBoardForShare(proBoard, 'NTC')).toContain('(3/3種目');

    // 全クラス表示：実施競技は和集合（4種目）、総試技分母はプロ3 + ジュニア2 = 5
    const allBoard = buildTournamentBoard(
      records,
      players,
      '2026-12-13',
      'all',
      undefined,
      eventConfig
    );
    expect(allBoard.activeDisciplines).toEqual([
      'chainFitting',
      'combinedCuts',
      'precisionBucking',
      'limbing',
    ]);
    expect(allBoard.totalTrialsExpected).toBe(5);
    expect(allBoard.totalTrialsCompleted).toBe(5);
    expect(allBoard.finishedAllCount).toBe(2);

    // 5種目未満では1,200点超えでも wlcTargetReached は false、対象外種目の連動0点は発生しない
    const over1200ThreeDisc = calculateCombinedSummary(
      [
        mkRecord('テスト', 'felling', 650, 0),
        mkRecord('テスト', 'combinedCuts', 250, 0, { triggersChainZeroLink: true }),
        mkRecord('テスト', 'limbing', 400, 0),
      ],
      ['felling', 'combinedCuts', 'limbing']
    );
    expect(over1200ThreeDisc.totalScore).toBe(1300);
    expect(over1200ThreeDisc.wlcTargetReached).toBe(false);
    expect(over1200ThreeDisc.chainZeroedByLaterEvent).toBe(false);
  });
});
