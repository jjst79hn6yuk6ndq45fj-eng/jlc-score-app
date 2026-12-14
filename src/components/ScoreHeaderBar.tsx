import React from 'react';
import { CompetitionClass, DisciplineId, PlayerProfile, ScoreRecord } from '../types/jlc';
import { findSessionRecord } from '../storage/repository';
import { IS_TOURNAMENT } from '../config/appVariant';

interface ScoreHeaderBarProps {
  players: PlayerProfile[];
  records: ScoreRecord[];
  activeDiscipline: DisciplineId;
  playerName: string;
  date: string;
  eventName: string;
  competitionClass: CompetitionClass;
  editMode: boolean;
  readOnly?: boolean;
  totalRegisteredCount?: number;
  editingRecordId: string | null;
  hasUnsavedChanges: boolean;
  onSelectPlayer: (name: string) => void;
  onOpenNewPlayer: () => void;
  onOpenEntrySelect?: () => void;
  onChangeDate: (v: string) => void;
  onChangeEventName: (v: string) => void;
  onChangeClass: (v: CompetitionClass) => void;
}

/**
 * 選手選択（データベース登録・かわりがわり進行用）と日付・クラス入力バー
 * ※ 入力OFF（閲覧モード）中でも、選手・日付の切り替えは自由に行える
 */
export const ScoreHeaderBar: React.FC<ScoreHeaderBarProps> = ({
  players,
  records,
  activeDiscipline,
  playerName,
  date,
  eventName,
  competitionClass,
  editMode,
  readOnly = false,
  totalRegisteredCount = 0,
  editingRecordId,
  hasUnsavedChanges,
  onSelectPlayer,
  onOpenNewPlayer,
  onOpenEntrySelect,
  onChangeDate,
  onChangeEventName,
  onChangeClass,
}) => {
  const currentIdx = players.findIndex((p) => p.name === playerName);

  const handleStepPlayer = (delta: number) => {
    if (players.length === 0) return;
    const base = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (base + delta + players.length) % players.length;
    onSelectPlayer(players[nextIdx].name);
  };

  return (
    <div className="card">
      {/* ステータス表示 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {editingRecordId ? (
            <span className="chip" style={{ background: 'var(--success-bg)', color: 'var(--success-green)' }}>
              ✓ この日の記録を呼び出し中
            </span>
          ) : (
            <span className="chip">新規入力（この日の記録なし）</span>
          )}
          {hasUnsavedChanges && editMode && (
            <span className="chip chip-orange">● 未保存の変更あり</span>
          )}
        </div>
        {!editMode && (
          <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-sub)' }}>
            {readOnly
              ? '👁 閲覧専用モード'
              : '🔒 閲覧中（右上「入力OFF」をタップで編集可）'}
          </span>
        )}
      </div>

      <div className="field-grid-1" style={{ marginBottom: 10 }}>
        <div className="field">
          <div className="field-label">
            <span>{IS_TOURNAMENT ? '出場選手（名簿から選択）' : '選手名（登録済みから選択）'}</span>
            {!readOnly && (
              <div style={{ display: 'flex', gap: 6 }}>
                {IS_TOURNAMENT && onOpenEntrySelect && (
                  <button
                    type="button"
                    className="btn btn-forest btn-sm"
                    style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.76rem' }}
                    onClick={onOpenEntrySelect}
                  >
                    👥 出場選択
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.76rem' }}
                  onClick={onOpenNewPlayer}
                >
                  ＋ 選手登録
                </button>
              </div>
            )}
          </div>

          {players.length === 0 ? (
            readOnly ? (
              <div className="alert alert-info">登録された選手がまだありません</div>
            ) : IS_TOURNAMENT && totalRegisteredCount > 0 && onOpenEntrySelect ? (
              <button
                type="button"
                className="btn btn-forest"
                style={{ width: '100%' }}
                onClick={onOpenEntrySelect}
              >
                👥 登録メンバー（{totalRegisteredCount}名）から出場選手を選択してください
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-forest"
                style={{ width: '100%' }}
                onClick={onOpenNewPlayer}
              >
                ＋ まず選手を登録してください（登録後すぐ選べます）
              </button>
            )
          ) : (
            <div className="player-switcher">
              <button
                type="button"
                className="player-nav-btn"
                title="前の選手"
                onClick={() => handleStepPlayer(-1)}
                disabled={players.length <= 1}
              >
                ◀
              </button>
              <select
                className="select"
                value={playerName}
                onChange={(e) => onSelectPlayer(e.target.value)}
                aria-label="選手を選択"
              >
                {!playerName && <option value="">-- 選手を選択 --</option>}
                {players.map((p) => {
                  const rec = findSessionRecord(records, p.name, date, activeDiscipline);
                  const badge = rec ? `（✓ ${rec.summary.finalScore}点）` : '（未入力）';
                  const orderPrefix = p.startOrder ? `#${p.startOrder} ` : '';
                  return (
                    <option key={p.id} value={p.name}>
                      {orderPrefix}
                      {p.name} {badge}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                className="player-nav-btn"
                title="次の選手"
                onClick={() => handleStepPlayer(1)}
                disabled={players.length <= 1}
              >
                ▶
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="field-grid stack-mobile">
        <label className="field">
          <span className="field-label">日付</span>
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => onChangeDate(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">大会・練習会名</span>
          <input
            type="text"
            className="input"
            placeholder="例: 練習 / 県予選 / JLC本戦"
            value={eventName}
            disabled={!editMode}
            onChange={(e) => onChangeEventName(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">競技クラス</span>
          <select
            className="select"
            value={competitionClass}
            disabled={!editMode}
            onChange={(e) => onChangeClass(e.target.value as CompetitionClass)}
          >
            <option value="プロフェッショナル">プロフェッショナル</option>
            <option value="ジュニア(U24)">ジュニア (U24)</option>
            <option value="レディース">レディース</option>
          </select>
        </label>
      </div>
    </div>
  );
};

