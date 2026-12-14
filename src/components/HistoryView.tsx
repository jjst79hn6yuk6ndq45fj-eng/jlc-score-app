import React, { useMemo, useState } from 'react';
import { DISCIPLINE_LIST, DisciplineId, ScoreRecord } from '../types/jlc';
import { getDisciplineName, getKnownPlayerNames } from '../storage/repository';
import {
  buildGoalSimulation,
  buildPlayerAnalyticsReport,
  buildPlayerComparisonList,
  DirectionAngleStats,
} from '../scoring/analytics';
import { LimbingHeatmapCard } from './LimbingHeatmapCard';
import { IS_PRACTICE } from '../config/appVariant';

type HistorySubMode = 'analysis' | 'list';

interface HistoryViewProps {
  records: ScoreRecord[];
  editMode: boolean;
  readOnly?: boolean;
  onEdit: (record: ScoreRecord) => void;
  onInspect?: (record: ScoreRecord) => void;
  onDuplicate: (record: ScoreRecord) => void;
  onDelete: (id: string) => void;
}

/** 過去分析・平均得点・推移グラフ・履歴検索／編集画面 */
export const HistoryView: React.FC<HistoryViewProps> = ({
  records,
  editMode,
  readOnly = false,
  onEdit,
  onInspect,
  onDuplicate,
  onDelete,
}) => {
  const players = useMemo(() => getKnownPlayerNames(records), [records]);

  const [subMode, setSubMode] = useState<HistorySubMode>(
    IS_PRACTICE ? 'analysis' : 'list'
  );
  // 登録選手1名のときは最初からその個人分析を表示し、複数名のときは全体比較を表示
  const [filterPlayer, setFilterPlayer] = useState<string>(() =>
    players.length === 1 ? players[0] : ''
  );
  const [filterDiscipline, setFilterDiscipline] = useState<DisciplineId | 'all'>('all');
  const [chartDiscipline, setChartDiscipline] = useState<DisciplineId>('felling');
  const [searchText, setSearchText] = useState<string>('');
  const [openTrend, setOpenTrend] = useState<boolean>(true);
  const [goalTarget, setGoalTarget] = useState<number>(1200);

  const activePlayerFilter = players.includes(filterPlayer) ? filterPlayer : '';

  const activeAllRecords = useMemo(
    () => records.filter((r) => !r.deleted),
    [records]
  );

  // 分析対象レコード（選手絞り込みのみ反映）
  const playerScopedRecords = useMemo(
    () =>
      activeAllRecords.filter(
        (r) => !activePlayerFilter || r.playerName === activePlayerFilter
      ),
    [activeAllRecords, activePlayerFilter]
  );

  // 選手別比較一覧（全アクティブ記録から集計）
  const comparisonList = useMemo(
    () => buildPlayerComparisonList(activeAllRecords),
    [activeAllRecords]
  );

  // 過去分析レポート（平均得点・直近トレンド・傾向・アドバイス）
  const report = useMemo(
    () => buildPlayerAnalyticsReport(playerScopedRecords),
    [playerScopedRecords]
  );
  const trendSummary = report.trends;
  const hasTrendData = Boolean(
    trendSummary.combined ||
      trendSummary.precision ||
      trendSummary.felling ||
      trendSummary.chainFitting ||
      trendSummary.limbing ||
      trendSummary.topPenalties.length > 0
  );

  // 推移チャート対象種目（記録がある種目を優先フォールバック）
  const effectiveChartDisc = useMemo(() => {
    if (report.byDiscipline[chartDiscipline].count > 0) return chartDiscipline;
    const firstAvailable = DISCIPLINE_LIST.find((d) => report.byDiscipline[d.id].count > 0);
    return firstAvailable ? firstAvailable.id : chartDiscipline;
  }, [chartDiscipline, report.byDiscipline]);

  const chartPoints = useMemo(() => {
    return playerScopedRecords
      .filter((r) => r.discipline === effectiveChartDisc)
      .sort((a, b) =>
        a.date !== b.date ? a.date.localeCompare(b.date) : a.updatedAt.localeCompare(b.updatedAt)
      )
      .slice(-15);
  }, [playerScopedRecords, effectiveChartDisc]);

  // 記録一覧用（選手＋種目＋キーワード絞り込み）
  const filteredList = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return playerScopedRecords
      .filter((r) => filterDiscipline === 'all' || r.discipline === filterDiscipline)
      .filter((r) => {
        if (!q) return true;
        return (
          r.playerName.toLowerCase().includes(q) ||
          r.eventName.toLowerCase().includes(q) ||
          r.memo.toLowerCase().includes(q) ||
          r.date.includes(q)
        );
      })
      .sort((a, b) =>
        b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt.localeCompare(a.updatedAt)
      );
  }, [playerScopedRecords, filterDiscipline, searchText]);

  const wlcAvgPct = Math.min(100, Math.round((report.estimatedTotalAvg / 1200) * 100));
  const goalSim = useMemo(
    () => buildGoalSimulation(report, goalTarget),
    [report, goalTarget]
  );

  const renderDirBox = (d: DirectionAngleStats, weakest: string | null) => {
    const isWeak = weakest !== null && d.direction === weakest;
    const diffStr =
      d.avgDiff === null ? '—' : d.avgDiff === 0 ? '±0.0°' : `${d.avgDiff > 0 ? '+' : ''}${d.avgDiff}°`;
    return (
      <div key={d.direction} className={`trend-box ${isWeak ? 'weak' : ''}`}>
        <div style={{ fontWeight: 800 }}>
          {d.direction}方向 {isWeak && <span style={{ color: 'var(--danger-red)' }}>⚠</span>}
        </div>
        {d.count === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>未計測</div>
        ) : (
          <>
            <div>
              平均 <strong>{d.avgAngle?.toFixed(2)}°</strong> ({diffStr})
            </div>
            <div style={{ fontSize: '0.72rem', color: d.worstCount > 0 ? 'var(--danger-red)' : 'var(--text-sub)' }}>
              最低点 {d.worstCount}回（{d.count}本中）
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 上部コントロールカード：選手選択 ＋ 表示切替 */}
      <div className="card">
        <div className="card-title">
          <span>{subMode === 'analysis' ? '📊 過去分析・平均得点' : `📚 記録一覧（${filteredList.length}件）`}</span>
          {activePlayerFilter && players.length >= 2 && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setFilterPlayer('')}
            >
              全員比較へ戻る
            </button>
          )}
        </div>

        <label className="field" style={{ marginBottom: 10 }}>
          <span className="field-label">対象の選手を選択</span>
          <select
            className="select"
            value={activePlayerFilter}
            onChange={(e) => setFilterPlayer(e.target.value)}
          >
            <option value="">すべての選手（全体／比較）</option>
            {players.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>

        <div className="segmented" role="tablist" aria-label="表示切替">
          <button
            type="button"
            className={`seg-btn ${subMode === 'analysis' ? 'active' : ''}`}
            onClick={() => setSubMode('analysis')}
          >
            📊 過去分析・平均
          </button>
          <button
            type="button"
            className={`seg-btn ${subMode === 'list' ? 'active' : ''}`}
            onClick={() => setSubMode('list')}
          >
            📚 記録一覧（{playerScopedRecords.length}）
          </button>
        </div>
      </div>

      {/* 記録が0件のとき */}
      {activeAllRecords.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-sub)', padding: 24 }}>
          まだ記録が保存されていません。「採点」タブから記録を保存すると、ここに平均得点や傾向分析が表示されます。
        </div>
      ) : subMode === 'analysis' ? (
        <>
          {/* 複数選手がいる＆全員選択時は「選手別・平均得点比較」カードを表示 */}
          {!activePlayerFilter && comparisonList.length >= 2 && (
            <div className="card">
              <div className="card-title">
                <span>👥 選手別・平均得点比較（タップで個人分析）</span>
              </div>
              <div className="compare-list">
                {comparisonList.map((row) => (
                  <button
                    key={row.playerName}
                    type="button"
                    className="compare-row"
                    onClick={() => setFilterPlayer(row.playerName)}
                  >
                    <div className="compare-top">
                      <div>
                        <div className="compare-name">{row.playerName}</div>
                        <div className="compare-sub">
                          {row.practiceDays}日・{row.recordCount}件（{row.completedDisciplineCount}/5種目）
                          {row.avgPenaltyPer5 > 0 ? ` ／ 平均減点 -${row.avgPenaltyPer5}` : ''}
                        </div>
                      </div>
                      <div className="compare-score-col">
                        <div className="compare-total">{row.estimatedTotalAvg}点</div>
                        <div className="compare-best">理論ベスト {row.estimatedTotalBest}点</div>
                      </div>
                    </div>
                    <div className="mini-score-grid">
                      {DISCIPLINE_LIST.map((d) => {
                        const avg = row.avgByDiscipline[d.id];
                        return (
                          <div
                            key={d.id}
                            className={`mini-score-cell ${avg !== null ? 'filled' : 'empty'}`}
                          >
                            <span className="mini-cell-label">{d.shortName}</span>
                            <span className="mini-cell-val">
                              {avg !== null ? Math.round(avg) : '—'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 実力サマリーヒーローカード */}
          <div className="analysis-hero">
            <div className="tp-header-row">
              <div>
                <div className="tp-sub">
                  {activePlayerFilter || '全選手合計'} ／ {report.practiceDays}日・計{report.totalRecords}回
                </div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, opacity: 0.92, marginTop: 2 }}>
                  5種目 平均合算（実力目安）
                </div>
                <div className="tp-main-title" style={{ fontSize: '2.1rem' }}>
                  {report.estimatedTotalAvg}
                  <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', marginLeft: 4 }}>
                    点
                  </span>
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <span className="tp-count-chip">{report.completedDisciplineCount} / 5種目計測</span>
                <div style={{ fontSize: '0.78rem', marginTop: 8, color: '#fde68a', fontWeight: 800, whiteSpace: 'nowrap' }}>
                  理論ベスト：{report.estimatedTotalBest}点
                </div>
                <div style={{ fontSize: '0.74rem', color: '#fecaca', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  平均減点：-{report.avgPenaltyPer5}点
                </div>
              </div>
            </div>

            <div className="progress-track" style={{ margin: '10px 0 4px' }}>
              <div className="progress-fill" style={{ width: `${wlcAvgPct}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', opacity: 0.9 }}>
              <span>WLC代表目安 1,200点まで：あと{Math.max(0, 1200 - report.estimatedTotalAvg)}点</span>
              <span>{wlcAvgPct}%</span>
            </div>
          </div>

          {/* 目標スコア達成シミュレーター */}
          <div className="card goal-sim-card">
            <div className="card-title">
              <span>🎯 目標スコア達成シミュレーター</span>
              {goalSim.achieved ? (
                <span className="chip" style={{ background: 'var(--success-bg)', color: 'var(--success-green)' }}>
                  ★ 目標達成済み
                </span>
              ) : (
                <span className="chip chip-orange">あと {goalSim.gap}点</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
              {[1000, 1200, 1400].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`filter-pill ${goalTarget === preset ? 'active' : ''}`}
                  onClick={() => setGoalTarget(preset)}
                >
                  {preset === 1200 ? '1,200点 (WLC目安)' : `${preset.toLocaleString()}点`}
                </button>
              ))}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', fontWeight: 700 }}>
                <span>目標:</span>
                <input
                  type="number"
                  min={100}
                  max={2000}
                  step={50}
                  className="input"
                  style={{ width: 88, minHeight: 34, padding: '4px 8px', fontSize: '0.86rem' }}
                  value={goalTarget}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0) setGoalTarget(v);
                  }}
                />
                <span>点</span>
              </label>
            </div>

            {goalSim.suggestions.length > 0 && (
              <>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-sub)', marginBottom: 6 }}>
                  下の改善を実行すると：現在 {goalSim.currentAvgTotal}点 ＋{' '}
                  <strong style={{ color: 'var(--success-green)' }}>+{goalSim.totalPotentialGain}点</strong> ＝{' '}
                  <strong style={{ color: 'var(--forest-800)', fontSize: '0.92rem' }}>
                    見込み {goalSim.projectedTotal}点
                  </strong>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {goalSim.suggestions.map((s) => (
                    <div key={`${s.discipline}_${s.title}`} className="goal-sim-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                          {s.title}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-sub)' }}>{s.detail}</div>
                      </div>
                      <span className="goal-gain-chip">+{s.gainPoints}点</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* 重点改善・好調ポイント（自動アドバイス） */}
          {report.advice.length > 0 && (
            <div className="card">
              <div className="card-title">
                <span>💡 過去データからの傾向・アドバイス</span>
              </div>
              <div className="advice-list">
                {report.advice.map((msg, idx) => (
                  <div key={idx} className="advice-item">
                    <span>•</span>
                    <span>{msg}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5種目別の平均得点＆直近トレンド */}
          <div className="card">
            <div className="card-title">
              <span>📊 種目別の平均得点・直近3回比較</span>
            </div>
            <div className="avg-grid">
              {DISCIPLINE_LIST.map((d) => {
                const st = report.byDiscipline[d.id];
                const trendClass =
                  st.trendDiff === null
                    ? 'flat'
                    : st.trendDiff > 0
                      ? 'up'
                      : st.trendDiff < 0
                        ? 'down'
                        : 'flat';
                const trendLabel =
                  st.trendDiff === null
                    ? null
                    : st.trendDiff > 0
                      ? `+${st.trendDiff} ↑`
                      : st.trendDiff < 0
                        ? `${st.trendDiff} ↓`
                        : '±0 →';
                return (
                  <div key={d.id} className="avg-card">
                    <div className="avg-card-head">
                      <span className="avg-disc-name">{d.name}</span>
                      <span className="chip">{st.count}回</span>
                    </div>

                    {st.count === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '6px 0' }}>
                        まだ記録がありません
                      </div>
                    ) : (
                      <>
                        <div className="avg-main-row">
                          <div>
                            <div className="avg-label">平均得点</div>
                            <div className="avg-score-num">
                              {st.avgScore}
                              <span style={{ fontSize: '0.82rem', fontWeight: 700, marginLeft: 2 }}>点</span>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="avg-label">直近3回平均</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end' }}>
                              <strong style={{ fontSize: '0.96rem', color: 'var(--forest-800)' }}>
                                {st.recentAvgScore}点
                              </strong>
                              {trendLabel && (
                                <span className={`trend-badge ${trendClass}`}>{trendLabel}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="avg-meta-grid">
                          <div>
                            最高 <strong>{st.bestScore}点</strong>
                            {st.bestDate ? ` (${st.bestDate.slice(5)})` : ''}
                          </div>
                          <div>
                            最低 <strong>{st.minScore}点</strong>
                          </div>
                          <div>
                            平均減点{' '}
                            <strong style={{ color: (st.avgPenalty ?? 0) > 0 ? 'var(--danger-red)' : 'inherit' }}>
                              -{st.avgPenalty}点
                            </strong>
                          </div>
                          <div>
                            平均タイム{' '}
                            <strong>{st.avgTimeSec !== null ? `${st.avgTimeSec}秒` : '—'}</strong>
                            {st.bestTimeSec !== null ? ` (最速${st.bestTimeSec}秒)` : ''}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 種目別スコア推移チャート */}
          <div className="card">
            <div className="card-title">
              <span>📈 得点推移グラフ（{getDisciplineName(effectiveChartDisc)}）</span>
            </div>
            <div className="disc-pill-bar" style={{ marginBottom: 10 }}>
              {DISCIPLINE_LIST.map((d) => {
                const cnt = report.byDiscipline[d.id].count;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`disc-pill-btn ${effectiveChartDisc === d.id ? 'active' : ''}`}
                    onClick={() => setChartDiscipline(d.id)}
                  >
                    <span>{d.shortName}</span>
                    <span className="disc-pill-count">{cnt}回</span>
                  </button>
                );
              })}
            </div>
            {chartPoints.length >= 2 ? (
              <>
                <ScoreTrendSvg
                  records={chartPoints}
                  avgScore={report.byDiscipline[effectiveChartDisc].avgScore}
                />
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  ※ 緑の破線が全体平均（{report.byDiscipline[effectiveChartDisc].avgScore}点）、直近最大15回分を表示しています。
                </div>
              </>
            ) : (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: 14 }}>
                {getDisciplineName(effectiveChartDisc)}の記録が2回以上になると推移グラフが表示されます（現在 {chartPoints.length}回）。
              </div>
            )}
          </div>

          {/* 詳しい傾向と失敗の分析カード */}
          {hasTrendData && (
            <div className="card">
              <button
                type="button"
                className="accordion-header"
                onClick={() => setOpenTrend((v) => !v)}
                aria-expanded={openTrend}
              >
                <span>🎯 詳しい傾向と失敗の分析（{activePlayerFilter || '全選手'}）</span>
                <span>{openTrend ? '▲ 閉じる' : '▼ 開く'}</span>
              </button>

              {openTrend && (
                <div style={{ marginTop: 10 }}>
                  {trendSummary.felling && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>🌲 伐倒の左右・精度傾向（{trendSummary.felling.recordCount}回）</span>
                      </div>
                      <div className="trend-grid">
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>ツル幅（左 vs 右）</div>
                          <div>
                            左 {trendSummary.felling.leftWidthAvgMm ?? '—'}mm / 右{' '}
                            {trendSummary.felling.rightWidthAvgMm ?? '—'}mm
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            悪い方：左 {trendSummary.felling.leftWidthWorseCount}回 ・ 右{' '}
                            {trendSummary.felling.rightWidthWorseCount}回
                          </div>
                        </div>
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>ツル高（左 vs 右）</div>
                          <div>
                            左 {trendSummary.felling.leftHeightAvgMm ?? '—'}mm / 右{' '}
                            {trendSummary.felling.rightHeightAvgMm ?? '—'}mm
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            悪い方：左 {trendSummary.felling.leftHeightWorseCount}回 ・ 右{' '}
                            {trendSummary.felling.rightHeightWorseCount}回
                          </div>
                        </div>
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>平均値</div>
                          <div>ずれ {trendSummary.felling.avgDeviationCm ?? '—'}cm</div>
                          <div>
                            深さ {trendSummary.felling.avgSinkDepthMm ?? '—'}mm / 角度{' '}
                            {trendSummary.felling.avgSinkAngleDeg ?? '—'}°
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {trendSummary.chainFitting && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>🔧 ソーチェン着脱の傾向（{trendSummary.chainFitting.recordCount}回）</span>
                      </div>
                      <div className="trend-grid">
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>タイム・得点</div>
                          <div>
                            平均 {trendSummary.chainFitting.avgTimeSec ?? '—'}秒 / 最速{' '}
                            {trendSummary.chainFitting.bestTimeSec ?? '—'}秒
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            平均得点 {trendSummary.chainFitting.avgScore ?? '—'}点
                          </div>
                        </div>
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>主なミス累計</div>
                          <div>
                            部品落下 {trendSummary.chainFitting.droppedPartCount}回 ／ たるみ{' '}
                            {trendSummary.chainFitting.looseChainCount}回
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            バー回転忘れ {trendSummary.chainFitting.noBarFlipCount}回 ／ 3分超{' '}
                            {trendSummary.chainFitting.over3MinCount}回
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {trendSummary.combined && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>🪚 合わせ輪切り（{trendSummary.combined.recordCount}回）</span>
                        {trendSummary.combined.weakestDirection && (
                          <span className="chip chip-red">
                            要注意：{trendSummary.combined.weakestDirection}方向が崩れやすい
                          </span>
                        )}
                      </div>
                      <div className="trend-grid">
                        {trendSummary.combined.directions.map((d) =>
                          renderDirBox(d, trendSummary.combined?.weakestDirection ?? null)
                        )}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-sub)', marginTop: 6 }}>
                        平均段差：{trendSummary.combined.avgStepMm ?? '—'}mm ／ 合わせ失敗・未落下：
                        <strong style={{ color: trendSummary.combined.failLogCount > 0 ? 'var(--danger-red)' : 'inherit' }}>
                          {trendSummary.combined.failLogCount}本
                        </strong>
                      </div>
                    </div>
                  )}

                  {trendSummary.precision && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>🎯 接地丸太輪切り（{trendSummary.precision.recordCount}回）</span>
                        {trendSummary.precision.weakestDirection && (
                          <span className="chip chip-red">
                            要注意：{trendSummary.precision.weakestDirection}方向が崩れやすい
                          </span>
                        )}
                      </div>
                      <div className="trend-grid">
                        {trendSummary.precision.directions.map((d) =>
                          renderDirBox(d, trendSummary.precision?.weakestDirection ?? null)
                        )}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-sub)', marginTop: 6 }}>
                        平均伐り残し：{trendSummary.precision.avgRemainingMm ?? '—'}mm ／ 敷板傷・未切離：
                        <strong
                          style={{
                            color:
                              trendSummary.precision.boardDamageLog1Count +
                                trendSummary.precision.boardDamageLog2Count >
                              0
                                ? 'var(--danger-red)'
                                : 'inherit',
                          }}
                        >
                          1本目 {trendSummary.precision.boardDamageLog1Count}回 ・ 2本目{' '}
                          {trendSummary.precision.boardDamageLog2Count}回
                        </strong>
                      </div>
                    </div>
                  )}

                  {trendSummary.limbing && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>🌿 枝払い傾向・失点分析（{trendSummary.limbing.recordCount}回）</span>
                        {trendSummary.limbing.topLossReason && (
                          <span className="chip chip-red">
                            最大失点：{trendSummary.limbing.topLossReason.label}（平均-
                            {trendSummary.limbing.topLossReason.avgLostPoints}点＝タイム
                            {trendSummary.limbing.topLossReason.equivalentSec}秒分）
                          </span>
                        )}
                      </div>
                      <div className="trend-grid">
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>タイム・得点</div>
                          <div>
                            平均 {trendSummary.limbing.avgTimeSec ?? '—'}秒 / ベスト{' '}
                            {trendSummary.limbing.bestTimeSec ?? '—'}秒
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            平均 {trendSummary.limbing.avgScore ?? '—'}点（完走{' '}
                            {trendSummary.limbing.finishedCount}/{trendSummary.limbing.recordCount}）
                          </div>
                        </div>
                        <div className="trend-box">
                          <div style={{ fontWeight: 800 }}>1回あたりの平均ミス</div>
                          <div>
                            切り残し {trendSummary.limbing.avgStubCount}個 / 深傷{' '}
                            {trendSummary.limbing.avgDeepCutCount}個
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-sub)' }}>
                            長傷 {trendSummary.limbing.avgLongCutCount}個 / 未切断{' '}
                            {trendSummary.limbing.avgMissedCount}本 / 歩行{' '}
                            {trendSummary.limbing.avgWalkPenaltyCount}回
                          </div>
                        </div>
                      </div>

                      {(trendSummary.limbing.hotRows.length > 0 ||
                        trendSummary.limbing.hotAngleZones.length > 0 ||
                        trendSummary.limbing.hotBranches.length > 0) && (
                        <div style={{ marginTop: 6, fontSize: '0.76rem', color: 'var(--text-sub)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {trendSummary.limbing.hotAngleZones.length > 0 && (
                            <div>
                              ミスが多い角度・向き：
                              <strong>
                                {trendSummary.limbing.hotAngleZones
                                  .map((z) => `${z.zone}(${z.count}回)`)
                                  .join(' ／ ')}
                              </strong>
                            </div>
                          )}
                          {trendSummary.limbing.hotRows.length > 0 && (
                            <div>
                              ミスが多い列：
                              {trendSummary.limbing.hotRows
                                .map((r) => `${r.row}(${r.count}回)`)
                                .join(' ／ ')}
                            </div>
                          )}
                          {trendSummary.limbing.hotBranches.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                              <span>ミスが多い枝番号：</span>
                              {trendSummary.limbing.hotBranches.map((b) => (
                                <span key={b.code} className="chip chip-orange">
                                  {b.code}
                                  {b.angleLabel ? ` ${b.angleLabel}` : ''}（{b.count}回：{b.breakdown}）
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {Object.keys(trendSummary.limbing.branchHeatMap).length > 0 && (
                        <LimbingHeatmapCard
                          heatMap={trendSummary.limbing.branchHeatMap}
                          maxMissCount={trendSummary.limbing.maxBranchMissCount}
                        />
                      )}
                    </div>
                  )}

                  {trendSummary.topPenalties.length > 0 && (
                    <div className="trend-section">
                      <div className="trend-heading">
                        <span>⚠ よくある減点・失敗 TOP{trendSummary.topPenalties.length}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {trendSummary.topPenalties.map((p, i) => (
                          <div
                            key={p.label}
                            style={{
                              fontSize: '0.78rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 8,
                              background: '#fff1f2',
                              padding: '5px 8px',
                              borderRadius: 6,
                            }}
                          >
                            <span>
                              {i + 1}. {p.label}
                            </span>
                            <strong style={{ color: 'var(--danger-red)', whiteSpace: 'nowrap' }}>
                              {p.count}回（-{p.totalPoints}点）
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* 記録一覧モード */
        <>
          <div className="card">
            <div className="field-grid stack-mobile">
              <label className="field">
                <span className="field-label">種目で絞り込み</span>
                <select
                  className="select"
                  value={filterDiscipline}
                  onChange={(e) => setFilterDiscipline(e.target.value as DisciplineId | 'all')}
                >
                  <option value="all">全5種目</option>
                  {DISCIPLINE_LIST.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">キーワード検索（大会名・日付・メモ）</span>
                <input
                  type="search"
                  className="input"
                  placeholder="例: 練習 / 2026-12 / 県大会"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </label>
            </div>
          </div>

          {filteredList.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-sub)', padding: 24 }}>
              条件に一致する記録がまだありません。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredList.map((rec) => (
                <div key={rec.id} className="history-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-sub)', fontWeight: 700 }}>
                        {rec.date} ／ {rec.eventName || '練習'} ／ {rec.competitionClass}
                      </div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, marginTop: 2 }}>
                        {rec.playerName} — {getDisciplineName(rec.discipline)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--forest-800)' }}>
                        {rec.summary.finalScore}点
                      </div>
                      {rec.summary.totalPenaltyPoints > 0 && (
                        <span className="chip chip-red">減点 -{rec.summary.totalPenaltyPoints}</span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {rec.summary.modeLabel && <span className="chip">{rec.summary.modeLabel}</span>}
                    {rec.summary.avgTimeSec !== null && (
                      <span className="chip">⏱ {rec.summary.avgTimeSec}秒</span>
                    )}
                    {rec.summary.disqualifiedZero && <span className="chip chip-red">0点特例</span>}
                    {rec.summary.triggersChainZeroLink && (
                      <span className="chip chip-orange">着脱0点連動</span>
                    )}
                  </div>

                  {rec.memo && (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-sub)', background: '#f9fafb', padding: '6px 8px', borderRadius: 6 }}>
                      📝 {rec.memo}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 2 }}>
                    {readOnly ? (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => (onInspect ? onInspect(rec) : onEdit(rec))}
                      >
                        詳細を見る
                      </button>
                    ) : (
                      <>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => onEdit(rec)}>
                          {editMode ? '編集' : '採点画面で開く'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={!editMode}
                          onClick={() => onDuplicate(rec)}
                        >
                          今日へ複製
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          disabled={!editMode}
                          onClick={() => {
                            if (window.confirm(`${rec.date} ${rec.playerName} の記録を削除しますか？`)) {
                              onDelete(rec.id);
                            }
                          }}
                        >
                          削除
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/** 軽量SVG折れ線チャート（平均線付き） */
const ScoreTrendSvg: React.FC<{ records: ScoreRecord[]; avgScore: number | null }> = ({
  records,
  avgScore,
}) => {
  const scores = records.map((r) => r.summary.finalScore);
  const maxScore = Math.max(100, ...scores, avgScore ?? 0);
  const minScore = Math.max(0, Math.min(...scores, avgScore ?? 999) - 20);
  const range = Math.max(10, maxScore - minScore);

  const w = 320;
  const h = 115;
  const padX = 20;
  const padY = 18;

  const toY = (val: number) =>
    h - padY - ((val - minScore) / range) * (h - padY * 2);

  const points = records.map((r, i) => {
    const x = padX + (i / Math.max(1, records.length - 1)) * (w - padX * 2);
    const y = toY(r.summary.finalScore);
    return { x, y, score: r.summary.finalScore, date: r.date.slice(5) };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const avgY = avgScore !== null ? toY(avgScore) : null;

  return (
    <svg viewBox={`0 0 ${w} ${h + 16}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="#d1d5db" strokeWidth="1" />
      {avgY !== null && (
        <line
          x1={padX}
          y1={avgY}
          x2={w - padX}
          y2={avgY}
          stroke="#15803d"
          strokeWidth="1.3"
          strokeDasharray="4 4"
        />
      )}
      <polyline fill="none" stroke="#1e4d34" strokeWidth="2.5" points={polyline} />
      {points.map((p, idx) => (
        <g key={idx}>
          <circle cx={p.x} cy={p.y} r="4" fill="#ea580c" />
          <text x={p.x} y={p.y - 7} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#111827">
            {p.score}
          </text>
          {(idx === 0 || idx === points.length - 1 || points.length <= 6) && (
            <text x={p.x} y={h + 10} textAnchor="middle" fontSize="8" fill="#6b7280">
              {p.date}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
};
