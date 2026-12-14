import React, { useMemo, useState } from 'react';
import { PlayerProfile } from '../types/jlc';
import { isPlayerParticipating } from '../storage/repository';

interface EntrySelectModalProps {
  open: boolean;
  players: PlayerProfile[];
  onClose: () => void;
  onSetParticipationMap: (updates: Record<string, boolean>) => void;
  onMovePlayerOrder: (id: string, direction: -1 | 1) => void;
  onAutoAssignStartOrders: () => void;
  onOpenNewPlayer: () => void;
}

/**
 * メンバー名簿から「今回の大会に出場する選手」をチェックで選び、
 * 出走順（ゼッケン番号）もその場で整えられるモーダル
 */
export const EntrySelectModal: React.FC<EntrySelectModalProps> = ({
  open,
  players,
  onClose,
  onSetParticipationMap,
  onMovePlayerOrder,
  onAutoAssignStartOrders,
  onOpenNewPlayer,
}) => {
  const [search, setSearch] = useState('');

  const participatingPlayers = useMemo(
    () => players.filter((p) => isPlayerParticipating(p)),
    [players]
  );

  // 出場中を上に、待機中を下にして検索絞り込み
  const displayList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? players.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.competitionClass.toLowerCase().includes(q) ||
            (p.note ?? '').toLowerCase().includes(q)
        )
      : players;

    const active = filtered.filter((p) => isPlayerParticipating(p));
    const waiting = filtered.filter((p) => !isPlayerParticipating(p));
    return [...active, ...waiting];
  }, [players, search]);

  if (!open) return null;

  const handleToggleAll = (participating: boolean) => {
    const updates: Record<string, boolean> = {};
    for (const p of players) {
      updates[p.id] = participating;
    }
    onSetParticipationMap(updates);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="出場メンバー選択"
      onClick={onClose}
    >
      <div className="modal-card entry-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title" style={{ marginBottom: 8 }}>
          <span>
            👥 出場メンバー選択（出場 {participatingPlayers.length}名 / 全 {players.length}名）
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: 'var(--text-sub)' }}>
          チェックを入れた選手だけが「ライブ」と「採点」に表示されます（名簿のデータ自体は消えません）。
        </p>

        {/* 検索ボックス */}
        <input
          type="search"
          className="input"
          placeholder="名前・クラス・メモで検索..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minHeight: 38, marginBottom: 8 }}
        />

        {/* クイック操作バー */}
        <div className="entry-action-bar">
          <button
            type="button"
            className="btn btn-forest btn-sm"
            onClick={onOpenNewPlayer}
          >
            ＋ 新規メンバー
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={players.length === 0}
            onClick={() => handleToggleAll(true)}
          >
            全員出場
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={players.length === 0}
            onClick={() => handleToggleAll(false)}
          >
            全員解除
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={participatingPlayers.length === 0}
            onClick={onAutoAssignStartOrders}
            title="出場中のメンバーに上から #1, #2, #3... を付けます"
          >
            出場者に連番(#1〜)
          </button>
        </div>

        {players.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            まだメンバーが登録されていません。「＋ 新規メンバー」から追加してください。
          </div>
        ) : displayList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            条件に一致するメンバーが見つかりません
          </div>
        ) : (
          <div className="entry-list">
            {displayList.map((p) => {
              const active = isPlayerParticipating(p);
              const activeIdx = active
                ? participatingPlayers.findIndex((ap) => ap.id === p.id)
                : -1;
              return (
                <div
                  key={p.id}
                  className={`entry-row ${active ? 'active' : 'inactive'}`}
                >
                  <button
                    type="button"
                    className="entry-main-btn"
                    onClick={() => onSetParticipationMap({ [p.id]: !active })}
                  >
                    <span className={`entry-toggle-badge ${active ? 'on' : 'off'}`}>
                      {active ? '☑ 出場' : '☐ 待機'}
                    </span>
                    <div className="entry-info">
                      <div className="entry-name">
                        {active && p.startOrder ? (
                          <span className="start-order-tag">#{p.startOrder}</span>
                        ) : null}
                        {p.name}
                      </div>
                      <div className="entry-meta">
                        <span className="chip">{p.competitionClass}</span>
                        <span className="chip">Gr.{p.chainsawGroup}</span>
                        {p.note && <span className="penalty-note">{p.note}</span>}
                      </div>
                    </div>
                  </button>

                  {active && (
                    <div className="entry-order-btns">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ minWidth: 32, minHeight: 32, padding: '2px 6px' }}
                        disabled={activeIdx <= 0}
                        title="出走順を1つ前へ"
                        onClick={() => onMovePlayerOrder(p.id, -1)}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ minWidth: 32, minHeight: 32, padding: '2px 6px' }}
                        disabled={activeIdx < 0 || activeIdx >= participatingPlayers.length - 1}
                        title="出走順を1つ後へ"
                        onClick={() => onMovePlayerOrder(p.id, 1)}
                      >
                        ▼
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onClose}>
            完了して戻る（出場 {participatingPlayers.length}名）
          </button>
        </div>
      </div>
    </div>
  );
};
