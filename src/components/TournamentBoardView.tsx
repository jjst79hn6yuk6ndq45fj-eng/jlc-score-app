import React, { useMemo, useState } from 'react';
import {
  COMPETITION_CLASSES,
  DISCIPLINE_LIST,
  DisciplineId,
  PlayerProfile,
  ScoreRecord,
  SyncState,
  TeamSyncConfig,
  TournamentEventConfig,
} from '../types/jlc';
import {
  buildTournamentBoard,
  formatTournamentBoardForShare,
  TournamentClassFilter,
} from '../scoring/tournament';
import { getEnabledDisciplinesForClass } from '../storage/repository';

type BoardSubMode = 'ranking' | 'progress' | 'matrix';

interface TournamentBoardViewProps {
  records: ScoreRecord[];
  players: PlayerProfile[];
  eventConfig: TournamentEventConfig;
  defaultDate: string;
  todayDate: string;
  totalRegisteredPlayers: number;
  syncConfig: TeamSyncConfig;
  syncState: SyncState;
  isViewerOnly: boolean;
  onManualSync: () => void;
  onToggleAutoRefresh: (sec: number) => void;
  onJumpToDiscipline: (
    discipline: DisciplineId,
    playerName: string,
    date: string,
    existing?: ScoreRecord
  ) => void;
  onInspectRecord: (record: ScoreRecord, startOrder?: number | null) => void;
  onOpenSettings: () => void;
  onOpenEntrySelect: () => void;
  onOpenDisciplinesConfig: () => void;
}

const CLASS_FILTERS: { value: TournamentClassFilter; label: string }[] = [
  { value: 'all', label: '全クラス' },
  { value: 'プロフェッショナル', label: 'プロ' },
  { value: 'ジュニア(U24)', label: 'ジュニア' },
  { value: 'レディース', label: 'レディース' },
];

/**
 * 大会リアルタイムボード（全体進捗・出走順・公式順位表・一覧マトリクス）
 */
export const TournamentBoardView: React.FC<TournamentBoardViewProps> = ({
  records,
  players,
  eventConfig,
  defaultDate,
  todayDate,
  totalRegisteredPlayers,
  syncConfig,
  syncState,
  isViewerOnly,
  onManualSync,
  onToggleAutoRefresh,
  onJumpToDiscipline,
  onInspectRecord,
  onOpenSettings,
  onOpenEntrySelect,
  onOpenDisciplinesConfig,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate);
  const [classFilter, setClassFilter] = useState<TournamentClassFilter>('all');
  const [subMode, setSubMode] = useState<BoardSubMode>('ranking');
  const [selectedDiscipline, setSelectedDiscipline] = useState<DisciplineId>('felling');
  const [matrixSortBy, setMatrixSortBy] = useState<'rank' | 'order'>('rank');
  const [copiedMsg, setCopiedMsg] = useState<string>('');

  // 記録がある日付リスト（今日以外も含め降順・最大5件のクイック切替用）
  const recordedDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (!r.deleted && r.date) set.add(r.date);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const targetDate = selectedDate || defaultDate;

  const board = useMemo(
    () => buildTournamentBoard(records, players, targetDate, classFilter, todayDate, eventConfig),
    [records, players, targetDate, classFilter, todayDate, eventConfig]
  );

  const activeDisciplineMetas = useMemo(
    () => DISCIPLINE_LIST.filter((d) => board.activeDisciplines.includes(d.id)),
    [board.activeDisciplines]
  );

  const hasCustomDisciplines = useMemo(
    () =>
      COMPETITION_CLASSES.some(
        (cls) => getEnabledDisciplinesForClass(eventConfig, cls).length < 5
      ),
    [eventConfig]
  );

  const uniformDiscCount = useMemo(() => {
    if (classFilter !== 'all') return board.activeDisciplines.length;
    if (
      board.rowsByRank.length > 0 &&
      board.rowsByRank.every((r) => r.expectedCount === board.rowsByRank[0].expectedCount)
    ) {
      return board.rowsByRank[0].expectedCount;
    }
    return null;
  }, [classFilter, board.activeDisciplines.length, board.rowsByRank]);

  const participatingCount = useMemo(
    () => players.filter((p) => !p.deleted && p.participating !== false).length,
    [players]
  );

  const activeDiscStat = useMemo(
    () =>
      board.disciplineStats.find((s) => s.discipline === selectedDiscipline) ??
      board.disciplineStats[0],
    [board.disciplineStats, selectedDiscipline]
  );

  const autoRefreshSec =
    typeof syncConfig.autoRefreshSec === 'number' ? syncConfig.autoRefreshSec : 30;

  const lastSyncStr = syncConfig.lastSyncedAt
    ? new Date(syncConfig.lastSyncedAt).toLocaleTimeString('ja-JP', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '未取得';

  const handleCellAction = (
    disc: DisciplineId,
    pName: string,
    startOrder: number | null,
    existing: ScoreRecord | null
  ) => {
    if (isViewerOnly) {
      if (existing) {
        onInspectRecord(existing, startOrder);
      }
      return;
    }
    onJumpToDiscipline(disc, pName, targetDate, existing ?? undefined);
  };

  const handleCopyRanking = async () => {
    const text = formatTournamentBoardForShare(board, syncConfig.teamName);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('速報順位表をコピーしました（LINE等にそのまま貼れます）');
      setTimeout(() => setCopiedMsg(''), 3200);
    } catch {
      setCopiedMsg('コピーに失敗しました（ブラウザ権限をご確認ください）');
    }
  };

  const matrixRows = matrixSortBy === 'rank' ? board.rowsByRank : board.rowsByOrder;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* リアルタイム同期ステータスバー */}
      <div className="live-status-bar no-print">
        <div className="live-status-left">
          <span className={`role-chip ${isViewerOnly ? 'viewer' : 'editor'}`}>
            {isViewerOnly ? '👁 閲覧専用' : '✏️ 記録係'}
          </span>
          <span className="live-sync-time">
            {syncConfig.gasUrl ? `最終更新 ${lastSyncStr}` : '端末内データ表示中'}
          </span>
        </div>

          <div className="live-status-actions">
          {!isViewerOnly && (
            <>
              <button
                type="button"
                className="btn btn-forest btn-sm"
                style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={onOpenEntrySelect}
                title="名簿から出場メンバーを選択・順番変更"
              >
                👥 出場({participatingCount}/{totalRegisteredPlayers})
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ minHeight: 32, padding: '4px 9px', fontSize: '0.76rem' }}
                onClick={onOpenDisciplinesConfig}
                title="クラスごとの実施競技（3競技など）を設定"
              >
                ⚙ 競技設定
              </button>
            </>
          )}
          {syncConfig.gasUrl ? (
            <>
              <button
                type="button"
                className={`auto-refresh-pill ${autoRefreshSec > 0 ? 'on' : ''}`}
                onClick={() => onToggleAutoRefresh(autoRefreshSec > 0 ? 0 : 30)}
                title="自動更新のON/OFF"
              >
                {autoRefreshSec > 0 ? `⏱ 自動${autoRefreshSec}秒` : '⏱ 自動OFF'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}
                disabled={syncState === 'syncing'}
                onClick={onManualSync}
              >
                {syncState === 'syncing' ? '更新中...' : '🔄 更新'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-forest btn-sm"
              style={{ minHeight: 32, padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={onOpenSettings}
            >
              ☁ 共有設定を開く
            </button>
          )}
        </div>
      </div>

      {/* GAS未連携の案内（入力係のみ） */}
      {!syncConfig.gasUrl && !isViewerOnly && (
        <div className="alert alert-info no-print" style={{ fontSize: '0.8rem' }}>
          <div>
            <strong>チーム共有がまだ未設定です。</strong>
            「共有・設定」タブからNTCのスプレッドシート（GAS）を連携すると、複数人の採点結果と順位表がリアルタイムに全員へ反映されます。
          </div>
        </div>
      )}

      {/* 日付＆クラス絞り込みカード */}
      <div className="card no-print" style={{ padding: '10px 12px' }}>
        <div className="board-filter-row">
          <label className="field" style={{ minWidth: 150 }}>
            <span className="field-label">開催日（未来日・過去日も選択可）</span>
            <input
              type="date"
              className="input"
              style={{ minHeight: 38, padding: '6px 10px', fontSize: '0.88rem' }}
              value={targetDate}
              onChange={(e) => setSelectedDate(e.target.value || defaultDate)}
            />
          </label>

          <div className="field" style={{ flex: 1 }}>
            <span className="field-label">クラス区分</span>
            <div className="class-filter-pills">
              {CLASS_FILTERS.map((cf) => (
                <button
                  key={cf.value}
                  type="button"
                  className={`filter-pill ${classFilter === cf.value ? 'active' : ''}`}
                  onClick={() => setClassFilter(cf.value)}
                >
                  {cf.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(recordedDates.length > 0 || targetDate !== defaultDate) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              日付切替:
            </span>
            <button
              type="button"
              className={`filter-pill ${targetDate === defaultDate ? 'active' : ''}`}
              style={{ minHeight: 28, padding: '2px 9px', fontSize: '0.72rem' }}
              onClick={() => setSelectedDate(defaultDate)}
            >
              今日 ({defaultDate.slice(5)})
            </button>
            {recordedDates
              .filter((d) => d !== defaultDate)
              .slice(0, 4)
              .map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`filter-pill ${targetDate === d ? 'active' : ''}`}
                  style={{ minHeight: 28, padding: '2px 9px', fontSize: '0.72rem' }}
                  onClick={() => setSelectedDate(d)}
                >
                  {d}
                </button>
              ))}
          </div>
        )}

        {hasCustomDisciplines && (
          <div className="event-disc-summary-bar">
            <span>🎯 実施競技：</span>
            {COMPETITION_CLASSES.map((cls) => {
              const ids = getEnabledDisciplinesForClass(eventConfig, cls);
              const shortNames = DISCIPLINE_LIST.filter((d) => ids.includes(d.id))
                .map((d) => d.shortName)
                .join('・');
              const clsShort =
                cls === 'プロフェッショナル'
                  ? 'プロ'
                  : cls === 'ジュニア(U24)'
                    ? 'ジュニア'
                    : 'レディース';
              return (
                <span key={cls} className="chip" style={{ fontSize: '0.7rem', padding: '1px 7px' }}>
                  {clsShort} {ids.length}種目({shortNames})
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* 全体進捗ヒーローカード */}
      <div className="tournament-progress-card">
        <div className="tp-header-row">
          <div>
            <div className="tp-sub">
              {syncConfig.teamName ? `${syncConfig.teamName} ／ ` : ''}
              {targetDate}
            </div>
            <div className="tp-main-title">
              全体進捗 {board.totalTrialsCompleted}
              <span style={{ fontSize: '0.95rem', fontWeight: 700, opacity: 0.85 }}>
                {' '}
                / {board.totalTrialsExpected} 試技（{board.progressPercent}%）
              </span>
            </div>
          </div>
          <div className="tp-badge-col">
            <span className="tp-count-chip">
              {uniformDiscCount !== null ? `全${uniformDiscCount}種目完走` : '全競技完走'}{' '}
              {board.finishedAllCount}/{board.totalPlayers}名
            </span>
          </div>
        </div>

        <div className="progress-track" style={{ margin: '8px 0 6px' }}>
          <div className="progress-fill" style={{ width: `${board.progressPercent}%` }} />
        </div>

        {/* 実施種目別進捗チップ（タップで該当種目の出走順へ） */}
        <div
          className="disc-progress-grid no-print"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, board.disciplineStats.length)}, minmax(0, 1fr))`,
          }}
        >
          {board.disciplineStats.map((stat) => {
            const allDone =
              stat.totalPlayers > 0 && stat.completedCount >= stat.totalPlayers;
            const inProgress = stat.completedCount > 0 && !allDone;
            const isSelected = subMode === 'progress' && selectedDiscipline === stat.discipline;
            return (
              <button
                key={stat.discipline}
                type="button"
                className={`disc-prog-chip ${allDone ? 'done' : inProgress ? 'active' : ''} ${
                  isSelected ? 'focused' : ''
                }`}
                onClick={() => {
                  setSelectedDiscipline(stat.discipline);
                  setSubMode('progress');
                }}
              >
                <span className="disc-prog-name">{stat.shortName}</span>
                <span className="disc-prog-num">
                  {allDone ? '✓ ' : ''}
                  {stat.completedCount}/{stat.totalPlayers}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 表示切替セグメント（順位・得点 / 進行・出走順 / 全体一覧表） */}
      <div className="segmented segmented-3 no-print" role="tablist" aria-label="大会ボード表示切替">
        <button
          type="button"
          className={`seg-btn ${subMode === 'ranking' ? 'active' : ''}`}
          onClick={() => setSubMode('ranking')}
        >
          🏅 順位・得点
        </button>
        <button
          type="button"
          className={`seg-btn ${subMode === 'progress' ? 'active' : ''}`}
          onClick={() => setSubMode('progress')}
        >
          🚦 進行・出走順
        </button>
        <button
          type="button"
          className={`seg-btn ${subMode === 'matrix' ? 'active' : ''}`}
          onClick={() => setSubMode('matrix')}
        >
          📋 全体一覧表
        </button>
      </div>

      {/* 選手が0名のとき */}
      {board.totalPlayers === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>
            {totalRegisteredPlayers > 0
              ? 'この大会の出場メンバーがまだ選ばれていません'
              : '表示できる選手がまだいません'}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-sub)', marginBottom: 12 }}>
            {isViewerOnly
              ? '記録係が出場メンバー選択・採点を行うと、ここにリアルタイムで反映されます。'
              : totalRegisteredPlayers > 0
                ? `登録済みメンバー（${totalRegisteredPlayers}名）から、今回出場する選手を選んでください。`
                : '「共有・設定」のメンバー名簿から選手を登録するか、「採点」タブで入力してください。'}
          </div>
          {!isViewerOnly && (
            <button
              type="button"
              className="btn btn-forest"
              onClick={totalRegisteredPlayers > 0 ? onOpenEntrySelect : onOpenSettings}
            >
              {totalRegisteredPlayers > 0
                ? '👥 出場メンバーを選ぶ'
                : '👥 メンバー名簿を登録する'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* ① 順位・得点モード */}
          {subMode === 'ranking' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {board.rowsByRank.map((row) => {
                const medal =
                  row.rank === 1
                    ? '👑'
                    : row.rank === 2
                      ? '🥈'
                      : row.rank === 3
                        ? '🥉'
                        : null;
                const rankClass =
                  row.rank === 1
                    ? 'rank-1'
                    : row.rank === 2
                      ? 'rank-2'
                      : row.rank === 3
                        ? 'rank-3'
                        : '';
                const wonDisciplines = DISCIPLINE_LIST.filter(
                  (d) =>
                    row.enabledDisciplines.includes(d.id) && row.disciplineRanks[d.id] === 1
                );
                const playerDiscMetas = DISCIPLINE_LIST.filter((d) =>
                  row.enabledDisciplines.includes(d.id)
                );
                return (
                  <div key={row.playerName} className={`rank-card ${rankClass}`}>
                    <div className="rank-card-top">
                      <div className="rank-left">
                        <div className={`rank-badge ${rankClass}`}>
                          {row.rank !== null ? (
                            <>
                              {medal ? `${medal} ` : ''}
                              {row.rank}位{row.isTied ? 'タイ' : ''}
                            </>
                          ) : (
                            '待機'
                          )}
                        </div>
                        <div className="rank-player-meta">
                          <div className="rank-player-name">
                            {row.startOrder !== null && (
                              <span className="start-order-tag">#{row.startOrder}</span>
                            )}
                            {row.playerName}
                          </div>
                          <div className="rank-player-sub">
                            <span>{row.competitionClass}</span>
                            <span>・</span>
                            <span>
                              {row.summary.completedCount}/{row.expectedCount}種目
                            </span>
                            {row.summary.wlcTargetReached && (
                              <span className="wlc-mini-badge">★1200+</span>
                            )}
                            {wonDisciplines.map((d) => (
                              <span key={d.id} className="dept-win-badge">
                                🏆 {d.shortName}1位
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="rank-total-box">
                        <div className="rank-total-num">
                          {row.summary.totalScore}
                          <span className="rank-total-unit">点</span>
                        </div>
                        {row.summary.totalPenalty > 0 && (
                          <div className="rank-penalty-sub">
                            減点 -{row.summary.totalPenalty}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 実施種目ミニスコアグリッド */}
                    <div
                      className="mini-score-grid"
                      style={{
                        gridTemplateColumns: `repeat(${Math.max(1, playerDiscMetas.length)}, minmax(0, 1fr))`,
                      }}
                    >
                      {playerDiscMetas.map((d) => {
                        const cell = row.summary.scoresByDiscipline[d.id];
                        const rec = cell.record;
                        const isLinkedZero = Boolean(cell.linkedZeroNote);
                        const isDisqZero = Boolean(rec?.summary.disqualifiedZero);
                        const isDeptWinner = row.disciplineRanks[d.id] === 1;
                        const clickable = !isViewerOnly || Boolean(rec);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            disabled={!clickable}
                            className={`mini-score-cell ${rec ? 'filled' : 'empty'} ${
                              isLinkedZero || isDisqZero ? 'zeroed' : ''
                            } ${isDeptWinner ? 'dept-winner' : ''}`}
                            onClick={() =>
                              handleCellAction(d.id, row.playerName, row.startOrder, rec)
                            }
                            title={
                              rec
                                ? `${isDeptWinner ? '【部門賞1位】' : ''}${d.name}: ${cell.effectiveScore}点（タップで${isViewerOnly ? '詳細' : '編集'}）`
                                : isViewerOnly
                                  ? `${d.name}: 未実施`
                                  : `${d.name}: タップして採点`
                            }
                          >
                            <span className="mini-cell-label">{d.shortName}</span>
                            <span className="mini-cell-val">
                              {rec ? `${isDeptWinner ? '★' : ''}${cell.effectiveScore}` : '未'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ② 進行・出走順モード */}
          {subMode === 'progress' && activeDiscStat && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 種目切替ピル */}
              <div
                className="disc-pill-bar"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, board.disciplineStats.length)}, minmax(0, 1fr))`,
                }}
              >
                {board.disciplineStats.map((stat) => (
                  <button
                    key={stat.discipline}
                    type="button"
                    className={`disc-pill-btn ${
                      stat.discipline === activeDiscStat.discipline ? 'active' : ''
                    }`}
                    onClick={() => setSelectedDiscipline(stat.discipline)}
                  >
                    <span>{stat.shortName}</span>
                    <span className="disc-pill-count">
                      {stat.completedCount}/{stat.totalPlayers}
                    </span>
                  </button>
                ))}
              </div>

              {/* 次走者（NEXT）強調カード */}
              {activeDiscStat.nextPlayer ? (
                <div className="next-player-card">
                  <div className="next-tag-row">
                    <span className="next-badge">▶ 次に出走</span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-sub)' }}>
                      {activeDiscStat.name} ／ 残り{' '}
                      {activeDiscStat.totalPlayers - activeDiscStat.completedCount}名
                    </span>
                  </div>
                  <div className="next-main-row">
                    <div>
                      <div className="next-player-name">
                        {activeDiscStat.nextPlayer.startOrder !== null
                          ? `#${activeDiscStat.nextPlayer.startOrder} `
                          : ''}
                        {activeDiscStat.nextPlayer.playerName}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-sub)' }}>
                        {activeDiscStat.nextPlayer.competitionClass} ／ グループ
                        {activeDiscStat.nextPlayer.chainsawGroup} ／ 現在合計{' '}
                        {activeDiscStat.nextPlayer.summary.totalScore}点
                      </div>
                    </div>
                    {!isViewerOnly && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          onJumpToDiscipline(
                            activeDiscStat.discipline,
                            activeDiscStat.nextPlayer!.playerName,
                            targetDate
                          )
                        }
                      >
                        ▶ この選手を採点
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="alert alert-success">
                  ✓ {activeDiscStat.name} は全員（{activeDiscStat.totalPlayers}名）完了しました！
                </div>
              )}

              {/* 出走順リスト */}
              <div className="card" style={{ padding: '10px 12px' }}>
                <div className="card-title" style={{ marginBottom: 8 }}>
                  <span>
                    🚦 {activeDiscStat.name} 出走順（{activeDiscStat.completedCount}/
                    {activeDiscStat.totalPlayers}完了）
                  </span>
                </div>
                <div className="order-list">
                  {board.rowsByOrder
                    .filter((row) => row.enabledDisciplines.includes(activeDiscStat.discipline))
                    .map((row, idx) => {
                    const cell = row.summary.scoresByDiscipline[activeDiscStat.discipline];
                    const rec = cell.record;
                    const isNext =
                      activeDiscStat.nextPlayer?.playerName === row.playerName;
                    const clickable = !isViewerOnly || Boolean(rec);
                    return (
                      <button
                        key={row.playerName}
                        type="button"
                        disabled={!clickable}
                        className={`order-row ${rec ? 'done' : isNext ? 'next' : 'waiting'}`}
                        onClick={() =>
                          handleCellAction(
                            activeDiscStat.discipline,
                            row.playerName,
                            row.startOrder,
                            rec
                          )
                        }
                      >
                        <div className="order-row-left">
                          <span className="order-num">
                            {row.startOrder !== null ? `#${row.startOrder}` : `${idx + 1}.`}
                          </span>
                          <div>
                            <div className="order-name">{row.playerName}</div>
                            <div className="order-sub">
                              {rec ? (
                                <>
                                  {rec.summary.modeLabel}
                                  {rec.summary.avgTimeSec !== null
                                    ? ` ／ ${rec.summary.avgTimeSec}秒`
                                    : ''}
                                  {cell.penalty > 0 ? ` ／ 減点-${cell.penalty}` : ''}
                                </>
                              ) : isNext ? (
                                '次に出走予定'
                              ) : (
                                '出走待ち'
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="order-row-right">
                          {rec ? (
                            <>
                              {row.disciplineRanks[activeDiscStat.discipline] === 1 && (
                                <span className="dept-win-badge">🏆1位</span>
                              )}
                              <span
                                className={`order-score ${
                                  row.disciplineRanks[activeDiscStat.discipline] === 1
                                    ? 'dept-winner-text'
                                    : ''
                                }`}
                              >
                                {cell.effectiveScore}点
                              </span>
                              <span className="order-status done">✓ 済</span>
                            </>
                          ) : isNext ? (
                            <span className="order-status next">▶ 次</span>
                          ) : (
                            <span className="order-status wait">待機</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ③ 全体一覧表（マトリクス）モード */}
          {subMode === 'matrix' && (
            <div className="card" style={{ padding: '12px 10px' }}>
              <div className="card-title" style={{ marginBottom: 8 }}>
                <span>📋 全体スコア一覧表（{targetDate}）</span>
                <div className="no-print" style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className={`filter-pill ${matrixSortBy === 'rank' ? 'active' : ''}`}
                    onClick={() => setMatrixSortBy('rank')}
                  >
                    順位順
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${matrixSortBy === 'order' ? 'active' : ''}`}
                    onClick={() => setMatrixSortBy('order')}
                  >
                    出走順
                  </button>
                </div>
              </div>

              {/* 実施種目の部門賞（現在1位）サマリーバー */}
              {Object.values(board.disciplineLeaders).some(Boolean) && (
                <div className="dept-leaders-bar" aria-label="種目別トップ（部門賞）">
                  <div className="dept-leaders-title">🏅 種目別トップ（部門賞）</div>
                  <div
                    className="dept-leaders-grid"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(1, activeDisciplineMetas.length)}, minmax(0, 1fr))`,
                    }}
                  >
                    {activeDisciplineMetas.map((d) => {
                      const leader = board.disciplineLeaders[d.id];
                      const winnerLabel = leader
                        ? leader.winners.length > 1
                          ? `${leader.winners[0]} 他${leader.winners.length - 1}`
                          : leader.winners[0]
                        : '—';
                      return (
                        <div key={d.id} className={`dept-leader-chip ${leader ? 'active' : ''}`}>
                          <span className="dept-leader-disc">{d.shortName}</span>
                          <span className="dept-leader-score">
                            {leader ? `${leader.score}点` : '未'}
                          </span>
                          <span className="dept-leader-name" title={leader?.winners.join('・') ?? ''}>
                            {winnerLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="matrix-table-wrap">
                <table className="matrix-table">
                  <thead>
                    <tr>
                      <th>順</th>
                      <th className="sticky-col">選手</th>
                      {activeDisciplineMetas.map((d) => (
                        <th key={d.id}>{d.shortName}</th>
                      ))}
                      <th>合計</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrixRows.map((row) => {
                      const rowRankClass =
                        row.rank === 1
                          ? 'matrix-rank-1'
                          : row.rank === 2
                            ? 'matrix-rank-2'
                            : row.rank === 3
                              ? 'matrix-rank-3'
                              : '';
                      const rankIcon =
                        row.rank === 1
                          ? '👑'
                          : row.rank === 2
                            ? '🥈'
                            : row.rank === 3
                              ? '🥉'
                              : null;
                      return (
                        <tr key={row.playerName} className={rowRankClass}>
                          <td className="num-cell">
                            {row.rank !== null ? (
                              rankIcon ? (
                                <span className={`matrix-rank-badge rank-${row.rank}`}>
                                  {rankIcon}
                                  {row.rank}
                                  {row.isTied ? 'T' : ''}
                                </span>
                              ) : (
                                `${row.rank}${row.isTied ? 'T' : ''}`
                              )
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="sticky-col name-cell">
                            {row.startOrder !== null ? `#${row.startOrder} ` : ''}
                            {row.playerName}
                          </td>
                          {activeDisciplineMetas.map((d) => {
                            if (!row.enabledDisciplines.includes(d.id)) {
                              return (
                                <td key={d.id} className="num-cell">
                                  <span className="matrix-cell-na" title="このクラスでは対象外">
                                    ·
                                  </span>
                                </td>
                              );
                            }
                            const cell = row.summary.scoresByDiscipline[d.id];
                            const rec = cell.record;
                            const isZeroed = Boolean(
                              cell.linkedZeroNote || rec?.summary.disqualifiedZero
                            );
                            const isDeptWinner = row.disciplineRanks[d.id] === 1;
                            const clickable = !isViewerOnly || Boolean(rec);
                            return (
                              <td key={d.id} className="num-cell">
                                <button
                                  type="button"
                                  disabled={!clickable}
                                  className={`matrix-cell-btn ${rec ? 'has-score' : ''} ${
                                    isZeroed ? 'zeroed' : ''
                                  } ${isDeptWinner ? 'dept-winner' : ''}`}
                                  onClick={() =>
                                    handleCellAction(d.id, row.playerName, row.startOrder, rec)
                                  }
                                  title={
                                    rec && isDeptWinner
                                      ? `【部門賞1位】${d.name}: ${cell.effectiveScore}点`
                                      : undefined
                                  }
                                >
                                  {rec ? `${isDeptWinner ? '★' : ''}${cell.effectiveScore}` : '—'}
                                </button>
                              </td>
                            );
                          })}
                          <td className="num-cell total-cell">
                            <strong>{row.summary.totalScore}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 6 }}>
                ※ <strong style={{ color: '#dc2626' }}>★赤字＝種目別1位（部門賞）</strong>／ 灰＝0点（失格・連動）／ 各点数をタップすると{isViewerOnly ? '詳細内訳を表示' : '採点画面へ移動'}します（同点はJLC規定の減点少→伐倒高で自動判定）。
              </div>
            </div>
          )}

          {/* 共有・印刷ボタン */}
          <div className="field-grid no-print">
            <button type="button" className="btn btn-forest" onClick={handleCopyRanking}>
              📋 速報順位をLINE用にコピー
            </button>
            <button type="button" className="btn btn-outline" onClick={() => window.print()}>
              🖨 順位表を印刷
            </button>
          </div>
          {copiedMsg && <div className="alert alert-success no-print">{copiedMsg}</div>}
        </>
      )}
    </div>
  );
};
