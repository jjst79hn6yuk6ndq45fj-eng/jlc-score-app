import React, { useMemo, useState } from 'react';
import {
  ALL_DISCIPLINE_IDS,
  DISCIPLINE_LIST,
  DisciplineId,
  PlayerProfile,
  ScoreRecord,
  TournamentEventConfig,
} from '../types/jlc';
import { calculateCombinedSummary } from '../scoring/calculate';
import {
  formatSummaryForShare,
  getEnabledDisciplinesForClass,
  getKnownPlayerNames,
} from '../storage/repository';

interface SummaryViewProps {
  records: ScoreRecord[];
  players?: PlayerProfile[];
  eventConfig?: TournamentEventConfig;
  defaultPlayerName: string;
  defaultDate: string;
  todayDate: string;
  readOnly?: boolean;
  onJumpToDiscipline: (discipline: DisciplineId, playerName: string, date: string, existing?: ScoreRecord) => void;
  onInspectRecord?: (record: ScoreRecord) => void;
}

/** 選手 × 日付単位で対象種目を自動合算して表示する総合スコアシート */
export const SummaryView: React.FC<SummaryViewProps> = ({
  records,
  players = [],
  eventConfig,
  defaultPlayerName,
  defaultDate,
  todayDate,
  readOnly = false,
  onJumpToDiscipline,
  onInspectRecord,
}) => {
  // 登録選手＋記録あり選手を統合し、ゼッケン順→名前順で選べるようにする
  const playerOptions = useMemo(() => {
    const map = new Map<string, { name: string; startOrder: number | null }>();
    for (const p of players) {
      if (p.deleted) continue;
      const nm = p.name.trim();
      if (!nm) continue;
      map.set(nm.toLowerCase(), {
        name: nm,
        startOrder: p.startOrder && p.startOrder > 0 ? p.startOrder : null,
      });
    }
    for (const nm of getKnownPlayerNames(records)) {
      const k = nm.toLowerCase();
      if (!map.has(k)) {
        map.set(k, { name: nm, startOrder: null });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const ao = a.startOrder ?? Number.POSITIVE_INFINITY;
      const bo = b.startOrder ?? Number.POSITIVE_INFINITY;
      if (ao !== bo) return ao - bo;
      return a.name.localeCompare(b.name, 'ja');
    });
  }, [players, records]);

  const [selectedPlayer, setSelectedPlayer] = useState<string>(
    defaultPlayerName || playerOptions[0]?.name || ''
  );
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate);
  const [copiedMsg, setCopiedMsg] = useState<string>('');

  // 記録がある日付リスト（選択中の選手優先・降順）
  const recordedDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.deleted) continue;
      if (!selectedPlayer || r.playerName === selectedPlayer) {
        set.add(r.date);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records, selectedPlayer]);

  const targetDate = selectedDate || defaultDate;

  const sessionRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          !r.deleted &&
          (!selectedPlayer || r.playerName === selectedPlayer) &&
          r.date === targetDate
      ),
    [records, selectedPlayer, targetDate]
  );

  const sampleRec = sessionRecords[0];
  const playerProfile = useMemo(() => {
    const targetName = (selectedPlayer || sampleRec?.playerName || '').trim().toLowerCase();
    if (!targetName) return undefined;
    return players.find((p) => !p.deleted && p.name.trim().toLowerCase() === targetName);
  }, [players, selectedPlayer, sampleRec?.playerName]);

  const targetClass =
    sampleRec?.competitionClass ?? playerProfile?.competitionClass ?? 'プロフェッショナル';

  const enabledDisciplines = useMemo(
    () =>
      eventConfig
        ? getEnabledDisciplinesForClass(eventConfig, targetClass)
        : ALL_DISCIPLINE_IDS,
    [eventConfig, targetClass]
  );

  const visibleDisciplineMetas = useMemo(
    () => DISCIPLINE_LIST.filter((d) => enabledDisciplines.includes(d.id)),
    [enabledDisciplines]
  );

  const summary = useMemo(
    () => calculateCombinedSummary(sessionRecords, enabledDisciplines),
    [sessionRecords, enabledDisciplines]
  );
  const wlcProgressPct = Math.min(100, Math.round((summary.totalScore / 1200) * 100));

  const handleCopyText = async () => {
    const text = formatSummaryForShare(
      selectedPlayer || sampleRec?.playerName || '',
      targetDate,
      sampleRec?.eventName || '練習',
      targetClass,
      summary,
      enabledDisciplines
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('LINEやメールに貼り付けできる形式でコピーしました');
      setTimeout(() => setCopiedMsg(''), 3000);
    } catch {
      setCopiedMsg('コピーに失敗しました（ブラウザ権限をご確認ください）');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card no-print">
        <div className="card-title">
          🏆 総合スコアシート（{enabledDisciplines.length}種目合算）
        </div>
        <div className="field-grid stack-mobile">
          <label className="field">
            <span className="field-label">選手を選択</span>
            <select
              className="select"
              value={selectedPlayer}
              onChange={(e) => setSelectedPlayer(e.target.value)}
            >
              <option value="">（すべての選手から最新表示）</option>
              {playerOptions.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.startOrder ? `#${p.startOrder} ` : ''}
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">日付（未来日・過去日も選択可）</span>
            <input
              type="date"
              className="input"
              value={targetDate}
              onChange={(e) => setSelectedDate(e.target.value || defaultDate)}
            />
          </label>
        </div>

        {(recordedDates.length > 0 || targetDate !== todayDate) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              日付切替:
            </span>
            <button
              type="button"
              className={`filter-pill ${targetDate === todayDate ? 'active' : ''}`}
              style={{ minHeight: 28, padding: '2px 9px', fontSize: '0.72rem' }}
              onClick={() => setSelectedDate(todayDate)}
            >
              今日 ({todayDate.slice(5)})
            </button>
            {recordedDates
              .filter((d) => d !== todayDate)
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
      </div>

      {/* 総合得点ヒーローカード */}
      <div className="summary-hero">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <div style={{ fontSize: '0.82rem', opacity: 0.9 }}>
              {targetDate} ／ {sampleRec?.eventName || '未記録'} ／ {sampleRec?.competitionClass || '-'}
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 900, marginTop: 2 }}>
              {selectedPlayer || sampleRec?.playerName || '記録がまだありません'}
            </div>
          </div>
          <span className="chip" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>
            {summary.completedCount} / {enabledDisciplines.length}種目
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 12 }}>
          <span style={{ fontSize: '2.5rem', fontWeight: 900, color: '#fde047', lineHeight: 1 }}>
            {summary.totalScore}
          </span>
          <span style={{ fontSize: '1rem', fontWeight: 700 }}>点</span>
          <span style={{ marginLeft: 'auto', fontSize: '0.86rem', color: '#fecaca', fontWeight: 700 }}>
            総ペナルティ：-{summary.totalPenalty}点
          </span>
        </div>

        {enabledDisciplines.length === 5 && (
          <>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${wlcProgressPct}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', opacity: 0.92 }}>
              <span>WLC代表目安 1,200点まで：{Math.max(0, 1200 - summary.totalScore)}点</span>
              <span>{summary.wlcTargetReached ? '★ 1,200点ライン達成' : `${wlcProgressPct}%`}</span>
            </div>
          </>
        )}
      </div>

      {summary.chainZeroedByLaterEvent && (
        <div className="alert alert-danger">
          連動ルール発動：輪切り競技中にチェン等の不具合が記録されたため、「ソーチェン着脱」の実効得点が0点になっています（ルール4.5.3）。
        </div>
      )}
      {summary.laterEventsZeroedByChain && (
        <div className="alert alert-danger">
          連動ルール発動：「ソーチェン着脱」が3分以上／未完了のため、「丸太合わせ」「接地丸太」の得点が0点になっています（ルール4.5.2）。
        </div>
      )}

      {/* 5種目明細 */}
      <div className="card">
        <div className="card-title">
          {readOnly ? '種目別の得点明細（タップで詳細）' : '種目別の得点明細（タップで入力・修正）'}
        </div>
        <div className="breakdown-list">
          {visibleDisciplineMetas.map((meta) => {
            const item = summary.scoresByDiscipline[meta.id];
            const rec = item.record;
            const clickable = !readOnly || Boolean(rec);
            return (
              <div
                key={meta.id}
                className="breakdown-row"
                style={{ cursor: clickable ? 'pointer' : 'default', padding: '10px 4px' }}
                onClick={() => {
                  if (readOnly) {
                    if (rec && onInspectRecord) onInspectRecord(rec);
                    return;
                  }
                  onJumpToDiscipline(
                    meta.id,
                    selectedPlayer || rec?.playerName || '',
                    targetDate,
                    rec ?? undefined
                  );
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{meta.name}</div>
                  {rec ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-sub)' }}>
                      {rec.summary.modeLabel}
                      {rec.summary.avgTimeSec !== null ? ` ／ ${rec.summary.avgTimeSec}秒` : ''}
                      {item.penalty > 0 ? ` ／ 減点-${item.penalty}` : ''}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {readOnly ? '未計測' : '未入力（タップして入力）'}
                    </div>
                  )}
                  {item.linkedZeroNote && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--danger-red)', fontWeight: 700 }}>
                      ※ {item.linkedZeroNote}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: rec ? 'var(--forest-800)' : 'var(--text-muted)' }}>
                    {rec ? `${item.effectiveScore}点` : '—'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 共有・印刷ボタン */}
      <div className="field-grid no-print">
        <button type="button" className="btn btn-forest" onClick={handleCopyText}>
          📋 LINE用テキストコピー
        </button>
        <button type="button" className="btn btn-outline" onClick={() => window.print()}>
          🖨 印刷 / PDF保存
        </button>
      </div>

      {copiedMsg && <div className="alert alert-success no-print">{copiedMsg}</div>}
    </div>
  );
};
