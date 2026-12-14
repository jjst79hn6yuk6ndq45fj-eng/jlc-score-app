import React, { useEffect, useState } from 'react';
import { ChainsawGroup, CompetitionClass, PlayerProfile } from '../types/jlc';
import { generateRecordId, isPlayerParticipating } from '../storage/repository';
import { IS_TOURNAMENT } from '../config/appVariant';

interface PlayerQuickModalProps {
  open: boolean;
  initialPlayer?: PlayerProfile | null;
  onClose: () => void;
  onSave: (player: PlayerProfile) => void;
}

/** 現場で選手をその場登録・編集できるシンプルモーダル */
export const PlayerQuickModal: React.FC<PlayerQuickModalProps> = ({
  open,
  initialPlayer,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [startOrderText, setStartOrderText] = useState('');
  const [participating, setParticipating] = useState(true);
  const [competitionClass, setCompetitionClass] =
    useState<CompetitionClass>('プロフェッショナル');
  const [chainsawGroup, setChainsawGroup] = useState<ChainsawGroup>(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialPlayer) {
      setName(initialPlayer.name);
      setStartOrderText(
        initialPlayer.startOrder ? String(initialPlayer.startOrder) : ''
      );
      setParticipating(isPlayerParticipating(initialPlayer));
      setCompetitionClass(initialPlayer.competitionClass);
      setChainsawGroup(initialPlayer.chainsawGroup);
      setNote(initialPlayer.note ?? '');
    } else {
      setName('');
      setStartOrderText('');
      setParticipating(true);
      setCompetitionClass('プロフェッショナル');
      setChainsawGroup(1);
      setNote('');
    }
    setError('');
  }, [open, initialPlayer]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('選手名を入力してください');
      return;
    }
    const parsedOrder = startOrderText.trim() ? Number(startOrderText.trim()) : null;
    const validOrder =
      parsedOrder !== null && Number.isFinite(parsedOrder) && parsedOrder > 0
        ? Math.round(parsedOrder)
        : null;
    onSave({
      id: initialPlayer?.id ?? generateRecordId(),
      name: clean,
      startOrder: validOrder,
      participating: IS_TOURNAMENT ? participating : initialPlayer?.participating ?? true,
      competitionClass,
      chainsawGroup,
      note: note.trim(),
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="選手登録">
      <form className="modal-card" onSubmit={handleSubmit}>
        <div className="card-title">
          <span>👤 {initialPlayer ? '選手情報の編集' : '新しい選手を登録'}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className="field-grid-1">
          <label className="field">
            <span className="field-label">選手名（必須）</span>
            <input
              type="text"
              className="input"
              placeholder="例: 山田 太郎"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">ゼッケン／出走順番号（任意・大会用）</span>
            <input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              className="input"
              placeholder="例: 1（空欄可・設定すると出走順に並びます）"
              value={startOrderText}
              onChange={(e) => setStartOrderText(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">競技クラス</span>
            <select
              className="select"
              value={competitionClass}
              onChange={(e) => setCompetitionClass(e.target.value as CompetitionClass)}
            >
              <option value="プロフェッショナル">プロフェッショナル</option>
              <option value="ジュニア(U24)">ジュニア (U24)</option>
              <option value="レディース">レディース</option>
            </select>
          </label>

          <div className="field">
            <span className="field-label">よく使うチェンソー区分（自動セット用）</span>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${chainsawGroup === 1 ? 'active' : ''}`}
                onClick={() => setChainsawGroup(1)}
              >
                グループ1 (56cm³未満/2本ネジ)
              </button>
              <button
                type="button"
                className={`seg-btn ${chainsawGroup === 2 ? 'active' : ''}`}
                onClick={() => setChainsawGroup(2)}
              >
                グループ2 (56cm³以上/その他)
              </button>
            </div>
          </div>

          <label className="field">
            <span className="field-label">メモ（所属・使用機種など・任意）</span>
            <input
              type="text"
              className="input"
              placeholder="例: ○○森林組合 / MS261"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          {IS_TOURNAMENT && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 700,
                fontSize: '0.88rem',
                background: 'var(--bg-soft)',
                padding: '8px 10px',
                borderRadius: 8,
              }}
            >
              <input
                type="checkbox"
                checked={participating}
                onChange={(e) => setParticipating(e.target.checked)}
                style={{ width: 20, height: 20 }}
              />
              今回の大会に出場する（ライブ画面・採点に表示）
            </label>
          )}

          {error && <div className="alert alert-danger">{error}</div>}

          <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
            {initialPlayer ? '変更を保存' : '選手を登録する'}
          </button>
        </div>
      </form>
    </div>
  );
};
