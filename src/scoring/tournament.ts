import {
  ALL_DISCIPLINE_IDS,
  COMPETITION_CLASSES,
  CompetitionClass,
  DISCIPLINE_LIST,
  DisciplineId,
  FellingInput,
  PlayerProfile,
  ScoreRecord,
  TournamentEventConfig,
} from '../types/jlc';
import { getEnabledDisciplinesForClass } from '../storage/repository';
import { calculateCombinedSummary, CombinedSummaryResult } from './calculate';

export type TournamentClassFilter = CompetitionClass | 'all';

/** 種目別の部門賞（1位）サマリー */
export interface DisciplineLeaderInfo {
  score: number;
  winners: string[];
  isTied: boolean;
}

/** 大会ライブボード上の選手1名分の集計行 */
export interface TournamentPlayerRow {
  playerName: string;
  competitionClass: CompetitionClass;
  startOrder: number | null;
  chainsawGroup: 1 | 2;
  /** 現在の暫定順位（1種目以上完了で1〜、未出走はnull） */
  rank: number | null;
  /** 同順位フラグ */
  isTied: boolean;
  /** 各種目のクラス内順位（1位=部門賞、未実施や有効得点0はnull） */
  disciplineRanks: Record<DisciplineId, number | null>;
  /** この選手のクラスで実施する競技一覧と予定種目数 */
  enabledDisciplines: DisciplineId[];
  expectedCount: number;
  /** 合算結果（連動0点ルール含む） */
  summary: CombinedSummaryResult;
  /** 最も新しい記録更新日時 */
  latestUpdatedAt: string | null;
}

/** 種目ごとの進行状況と次走者 */
export interface DisciplineProgressStat {
  discipline: DisciplineId;
  name: string;
  shortName: string;
  completedCount: number;
  totalPlayers: number;
  nextPlayer: TournamentPlayerRow | null;
}

/** 大会ライブボード全体の集計結果 */
export interface TournamentBoardData {
  targetDate: string;
  classFilter: TournamentClassFilter;
  totalPlayers: number;
  finishedAllCount: number;
  totalTrialsCompleted: number;
  totalTrialsExpected: number;
  progressPercent: number;
  /** 現在表示対象となっている実施競技一覧 */
  activeDisciplines: DisciplineId[];
  /** 順位順（JLC公式同点規定でソート） */
  rowsByRank: TournamentPlayerRow[];
  /** 出走順（ゼッケン番号昇順→名前順） */
  rowsByOrder: TournamentPlayerRow[];
  /** 種目別の進捗・次走者情報 */
  disciplineStats: DisciplineProgressStat[];
  /** 各種目の部門賞（1位）情報 */
  disciplineLeaders: Record<DisciplineId, DisciplineLeaderInfo | null>;
  /** 最新更新日時 */
  latestUpdatedAt: string | null;
}

function emptyDisciplineRanks(): Record<DisciplineId, number | null> {
  return {
    felling: null,
    chainFitting: null,
    combinedCuts: null,
    precisionBucking: null,
    limbing: null,
  };
}

/**
 * 種目別順位（部門賞）の比較関数（戻り値 < 0 なら a が上位、0 なら完全同率）
 * 1. 有効得点が高い → 2. 種目減点が少ない → 3. (伐倒)ずれcmが小さい → 4. 平均タイムが速い
 */
function compareDisciplineEntries(
  disc: DisciplineId,
  a: TournamentPlayerRow,
  b: TournamentPlayerRow
): number {
  const cellA = a.summary.scoresByDiscipline[disc];
  const cellB = b.summary.scoresByDiscipline[disc];
  if (cellA.effectiveScore !== cellB.effectiveScore) {
    return cellB.effectiveScore - cellA.effectiveScore;
  }
  if (cellA.penalty !== cellB.penalty) {
    return cellA.penalty - cellB.penalty;
  }
  if (disc === 'felling') {
    const devA = (cellA.record?.payload as FellingInput | undefined)?.deviationCm;
    const devB = (cellB.record?.payload as FellingInput | undefined)?.deviationCm;
    const validA = typeof devA === 'number' && Number.isFinite(devA);
    const validB = typeof devB === 'number' && Number.isFinite(devB);
    if (validA && validB && devA !== devB) {
      return devA - devB;
    }
  }
  const timeA = cellA.record?.summary.avgTimeSec;
  const timeB = cellB.record?.summary.avgTimeSec;
  const hasTimeA = typeof timeA === 'number' && Number.isFinite(timeA);
  const hasTimeB = typeof timeB === 'number' && Number.isFinite(timeB);
  if (hasTimeA && hasTimeB && timeA !== timeB) {
    return timeA - timeB;
  }
  return 0;
}

/** JLC同点規定の比較キーのみを比較（0なら完全同点） */
function compareTieBreakMetrics(a: TournamentPlayerRow, b: TournamentPlayerRow): number {
  if (a.summary.totalScore !== b.summary.totalScore) {
    return b.summary.totalScore - a.summary.totalScore;
  }
  if (a.summary.totalPenalty !== b.summary.totalPenalty) {
    return a.summary.totalPenalty - b.summary.totalPenalty;
  }
  const tieOrder: DisciplineId[] = [
    'felling',
    'limbing',
    'precisionBucking',
    'combinedCuts',
    'chainFitting',
  ];
  for (const disc of tieOrder) {
    const aScore = a.summary.scoresByDiscipline[disc].effectiveScore;
    const bScore = b.summary.scoresByDiscipline[disc].effectiveScore;
    if (aScore !== bScore) {
      return bScore - aScore;
    }
  }
  return 0;
}

/** 出走順ソート（ゼッケン番号ありを昇順で先、未設定は名前順） */
function compareByStartOrder(a: TournamentPlayerRow, b: TournamentPlayerRow): number {
  const ao = a.startOrder !== null && a.startOrder > 0 ? a.startOrder : Number.POSITIVE_INFINITY;
  const bo = b.startOrder !== null && b.startOrder > 0 ? b.startOrder : Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao - bo;
  return a.playerName.localeCompare(b.playerName, 'ja');
}

/** 順位ソート（1種目以上完了を上位にし、同点規定→出走順の順で並べる） */
export function compareTournamentRows(a: TournamentPlayerRow, b: TournamentPlayerRow): number {
  const aStarted = a.summary.completedCount > 0 ? 1 : 0;
  const bStarted = b.summary.completedCount > 0 ? 1 : 0;
  if (aStarted !== bStarted) return bStarted - aStarted;

  if (aStarted === 1) {
    const metricCmp = compareTieBreakMetrics(a, b);
    if (metricCmp !== 0) return metricCmp;
  }
  return compareByStartOrder(a, b);
}

/**
 * 指定日・指定クラスの大会ライブボード（全体進捗・出走順・公式順位表）を生成
 */
export function buildTournamentBoard(
  records: ScoreRecord[],
  players: PlayerProfile[],
  targetDate: string,
  classFilter: TournamentClassFilter = 'all',
  todayDate?: string,
  eventConfig?: TournamentEventConfig
): TournamentBoardData {
  const dayRecords = records.filter((r) => !r.deleted && r.date === targetDate);
  const activePlayers = players.filter((p) => !p.deleted);
  const profileByKey = new Map<string, PlayerProfile>();
  for (const p of activePlayers) {
    const k = p.name.trim().toLowerCase();
    if (k) profileByKey.set(k, p);
  }

  // 過去日で記録がある日を見返すときは、現在の出場選択ではなく「その日に記録がある選手」を表示
  const isPastWithRecords = Boolean(
    todayDate && targetDate < todayDate && dayRecords.length > 0
  );

  // 対象選手と当日記録を名前（大文字小文字無視）で統合
  interface PlayerSeed {
    name: string;
    profile?: PlayerProfile;
    records: ScoreRecord[];
  }
  const map = new Map<string, PlayerSeed>();

  if (!isPastWithRecords) {
    for (const p of activePlayers) {
      if (p.participating === false) continue;
      const key = p.name.trim().toLowerCase();
      if (!key) continue;
      map.set(key, { name: p.name.trim(), profile: p, records: [] });
    }
  }

  for (const r of dayRecords) {
    const nm = r.playerName.trim();
    if (!nm) continue;
    const key = nm.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.records.push(r);
    } else {
      map.set(key, {
        name: nm,
        profile: profileByKey.get(key),
        records: [r],
      });
    }
  }

  const rawRows: TournamentPlayerRow[] = [];
  for (const seed of map.values()) {
    const latestRec = [...seed.records].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    )[0];
    const compClass: CompetitionClass =
      latestRec?.competitionClass ??
      seed.profile?.competitionClass ??
      'プロフェッショナル';

    if (classFilter !== 'all' && compClass !== classFilter) {
      continue;
    }

    const enabledDisciplines = getEnabledDisciplinesForClass(eventConfig, compClass);
    const summary = calculateCombinedSummary(seed.records, enabledDisciplines);
    const startOrder =
      typeof seed.profile?.startOrder === 'number' &&
      Number.isFinite(seed.profile.startOrder) &&
      seed.profile.startOrder > 0
        ? seed.profile.startOrder
        : null;

    rawRows.push({
      playerName: seed.name,
      competitionClass: compClass,
      startOrder,
      chainsawGroup: seed.profile?.chainsawGroup ?? 1,
      rank: null,
      isTied: false,
      disciplineRanks: emptyDisciplineRanks(),
      enabledDisciplines,
      expectedCount: enabledDisciplines.length,
      summary,
      latestUpdatedAt: latestRec?.updatedAt ?? null,
    });
  }

  // 表示対象の実施競技一覧を決定
  let activeDisciplines: DisciplineId[];
  if (classFilter !== 'all') {
    activeDisciplines = getEnabledDisciplinesForClass(eventConfig, classFilter);
  } else if (rawRows.length > 0) {
    const unionSet = new Set<DisciplineId>();
    for (const r of rawRows) {
      for (const d of r.enabledDisciplines) unionSet.add(d);
    }
    activeDisciplines = ALL_DISCIPLINE_IDS.filter((d) => unionSet.has(d));
  } else {
    const unionSet = new Set<DisciplineId>();
    for (const cls of COMPETITION_CLASSES) {
      for (const d of getEnabledDisciplinesForClass(eventConfig, cls)) unionSet.add(d);
    }
    activeDisciplines = ALL_DISCIPLINE_IDS.filter((d) => unionSet.has(d));
  }

  // 種目別順位（部門賞）と1位リーダーを算出（実施対象 かつ 有効得点 > 0 の選手のみ対象）
  const disciplineLeaders: Record<DisciplineId, DisciplineLeaderInfo | null> = {
    felling: null,
    chainFitting: null,
    combinedCuts: null,
    precisionBucking: null,
    limbing: null,
  };

  for (const meta of DISCIPLINE_LIST) {
    const disc = meta.id;
    const candidates = rawRows.filter((r) => {
      if (!r.enabledDisciplines.includes(disc)) return false;
      const cell = r.summary.scoresByDiscipline[disc];
      return Boolean(cell.record) && cell.effectiveScore > 0;
    });
    if (candidates.length === 0) continue;

    candidates.sort((a, b) => compareDisciplineEntries(disc, a, b));
    let discRank = 1;
    for (let i = 0; i < candidates.length; i++) {
      if (i > 0 && compareDisciplineEntries(disc, candidates[i - 1], candidates[i]) !== 0) {
        discRank = i + 1;
      }
      candidates[i].disciplineRanks[disc] = discRank;
    }

    const topWinners = candidates
      .filter((r) => r.disciplineRanks[disc] === 1)
      .map((r) => r.playerName);
    disciplineLeaders[disc] = {
      score: candidates[0].summary.scoresByDiscipline[disc].effectiveScore,
      winners: topWinners,
      isTied: topWinners.length > 1,
    };
  }

  // 出走順リスト
  const rowsByOrder = [...rawRows].sort(compareByStartOrder);

  // 順位順リスト＋順位・同順位フラグ付与
  const sortedForRank = [...rawRows].sort(compareTournamentRows);
  const startedRows = sortedForRank.filter((r) => r.summary.completedCount > 0);

  let currentRank = 1;
  for (let i = 0; i < startedRows.length; i++) {
    const row = startedRows[i];
    if (i > 0 && compareTieBreakMetrics(startedRows[i - 1], row) === 0) {
      row.rank = startedRows[i - 1].rank;
      row.isTied = true;
      startedRows[i - 1].isTied = true;
    } else {
      row.rank = currentRank;
    }
    currentRank = i + 2;
  }

  const totalPlayers = rawRows.length;
  const finishedAllCount = rawRows.filter(
    (r) => r.expectedCount > 0 && r.summary.completedCount >= r.expectedCount
  ).length;
  const totalTrialsCompleted = rawRows.reduce((acc, r) => acc + r.summary.completedCount, 0);
  const totalTrialsExpected = rawRows.reduce((acc, r) => acc + r.expectedCount, 0);
  const progressPercent =
    totalTrialsExpected > 0
      ? Math.round((totalTrialsCompleted / totalTrialsExpected) * 100)
      : 0;

  // 種目別進捗＋次走者（実施対象競技のみ。出走順で対象かつ未入力の先頭選手）
  const disciplineStats: DisciplineProgressStat[] = DISCIPLINE_LIST.filter((meta) =>
    activeDisciplines.includes(meta.id)
  ).map((meta) => {
    let completedCount = 0;
    let eligiblePlayers = 0;
    let nextPlayer: TournamentPlayerRow | null = null;
    for (const row of rowsByOrder) {
      if (!row.enabledDisciplines.includes(meta.id)) continue;
      eligiblePlayers++;
      if (row.summary.scoresByDiscipline[meta.id].record) {
        completedCount++;
      } else if (!nextPlayer) {
        nextPlayer = row;
      }
    }
    return {
      discipline: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      completedCount,
      totalPlayers: eligiblePlayers,
      nextPlayer,
    };
  });

  const latestUpdatedAt =
    rawRows
      .map((r) => r.latestUpdatedAt)
      .filter((v): v is string => Boolean(v))
      .sort((a, b) => b.localeCompare(a))[0] ?? null;

  return {
    targetDate,
    classFilter,
    totalPlayers,
    finishedAllCount,
    totalTrialsCompleted,
    totalTrialsExpected,
    progressPercent,
    activeDisciplines,
    rowsByRank: sortedForRank,
    rowsByOrder,
    disciplineStats,
    disciplineLeaders,
    latestUpdatedAt,
  };
}

/** LINE・掲示板共有用の大会速報順位表テキストを生成 */
export function formatTournamentBoardForShare(
  board: TournamentBoardData,
  teamName?: string
): string {
  const title = teamName ? `【${teamName} 大会速報】` : '【JLC大会 速報順位表】';
  const classLabel = board.classFilter === 'all' ? '全クラス' : board.classFilter;
  const activeMetas = DISCIPLINE_LIST.filter((d) => board.activeDisciplines.includes(d.id));
  const lines: string[] = [
    title,
    `日付: ${board.targetDate} / 区分: ${classLabel}`,
    `進捗: ${board.totalTrialsCompleted}/${board.totalTrialsExpected}試技 (${board.progressPercent}%) / 完走 ${board.finishedAllCount}名`,
    '------------------',
  ];

  for (const row of board.rowsByRank) {
    const rankStr = row.rank !== null ? `${row.rank}位${row.isTied ? '(同)' : ''}` : '待機';
    const orderStr = row.startOrder !== null ? `#${row.startOrder} ` : '';
    const penStr = row.summary.totalPenalty > 0 ? ` 減点-${row.summary.totalPenalty}` : '';
    const breakdown = activeMetas
      .map((d) => {
        if (!row.enabledDisciplines.includes(d.id)) return `${d.shortName}:対象外`;
        const item = row.summary.scoresByDiscipline[d.id];
        return `${d.shortName}:${item.record ? item.effectiveScore : '-'}`;
      })
      .join(' ');
    lines.push(
      `${rankStr} ${orderStr}${row.playerName} : ${row.summary.totalScore}点 (${row.summary.completedCount}/${row.expectedCount}種目${penStr})`
    );
    lines.push(`   ${breakdown}`);
  }

  const leaderLines = activeMetas
    .map((d) => {
      const leader = board.disciplineLeaders[d.id];
      if (!leader) return null;
      const names = leader.winners.join('・');
      return `${d.shortName}: ${names} (${leader.score}点${leader.isTied ? ' 同率' : ''})`;
    })
    .filter((v): v is string => Boolean(v));

  if (leaderLines.length > 0) {
    lines.push('------------------');
    lines.push('【種目別トップ（部門賞）】');
    lines.push(...leaderLines);
  }

  return lines.join('\n');
}
