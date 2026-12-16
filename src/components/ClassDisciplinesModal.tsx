import React, { useEffect, useState } from 'react';
import {
  ALL_DISCIPLINE_IDS,
  COMPETITION_CLASSES,
  CompetitionClass,
  DISCIPLINE_LIST,
  DisciplineId,
  TournamentEventConfig,
} from '../types/jlc';
import { normalizeTournamentEventConfig } from '../storage/repository';

interface ClassDisciplinesModalProps {
  open: boolean;
  config: TournamentEventConfig;
  onClose: () => void;
  onSave: (next: TournamentEventConfig) => void;
}

const PRESETS: Array<{ label: string; ids: DisciplineId[] }> = [
  {
    label: '全5種目（公式フル）',
    ids: [...ALL_DISCIPLINE_IDS],
  },
  {
    label: '伐倒なし4種目',
    ids: ['chainFitting', 'combinedCuts', 'precisionBucking', 'limbing'],
  },
  {
    label: '輪切り系3種目',
    ids: ['chainFitting', 'combinedCuts', 'precisionBucking'],
  },
];

/**
 * 大会ごとに「プロ」「ジュニア(U24)」「レディース」各クラスで実施する競技を選べる設定モーダル
 */
export const ClassDisciplinesModal: React.FC<ClassDisciplinesModalProps> = ({
  open,
  config,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<TournamentEventConfig>(() =>
    normalizeTournamentEventConfig(config)
  );
  const [warnMsg, setWarnMsg] = useState<string>('');

  useEffect(() => {
    if (open) {
      setDraft(normalizeTournamentEventConfig(config));
      setWarnMsg('');
    }
  }, [open, config]);

  if (!open) return null;

  const applyPresetToAll = (ids: DisciplineId[]) => {
    setWarnMsg('');
    setDraft((prev) => ({
      ...prev,
      classDisciplines: {
        'プロフェッショナル': [...ids],
        'ジュニア(U24)': [...ids],
        'レディース': [...ids],
      },
    }));
  };

  const copyProToAll = () => {
    setWarnMsg('');
    setDraft((prev) => {
      const proIds = [...prev.classDisciplines['プロフェッショナル']];
      return {
        ...prev,
        classDisciplines: {
          'プロフェッショナル': proIds,
          'ジュニア(U24)': [...proIds],
          'レディース': [...proIds],
        },
      };
    });
  };

  const toggleDiscipline = (cls: CompetitionClass, discId: DisciplineId) => {
    const current = draft.classDisciplines[cls] ?? [...ALL_DISCIPLINE_IDS];
    const exists = current.includes(discId);
    if (exists && current.length <= 1) {
      setWarnMsg(`${cls}は最低1種目以上を選択してください。`);
      return;
    }
    setWarnMsg('');
    const nextList = exists
      ? current.filter((id) => id !== discId)
      : ALL_DISCIPLINE_IDS.filter((id) => id === discId || current.includes(id));

    setDraft((prev) => ({
      ...prev,
      classDisciplines: {
        ...prev.classDisciplines,
        [cls]: nextList,
      },
    }));
  };

  const handleConfirmSave = () => {
    const normalized = normalizeTournamentEventConfig({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    onSave(normalized);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="クラス別 実施競技設定"
      onClick={onClose}
    >
      <div className="modal-card entry-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title" style={{ marginBottom: 6 }}>
          <span>🎯 クラス別 実施競技の設定</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: 'var(--text-sub)', lineHeight: 1.45 }}>
          3競技大会やクラス別の種目違いに合わせて、各クラスで実施する種目を切り替えられます（ライブ順位・採点・個人総合に自動反映）。
        </p>

        {/* かんたん一括プリセット */}
        <div style={{ marginBottom: 10 }}>
          <div className="field-label" style={{ marginBottom: 4 }}>
            かんたん一括プリセット（全クラスに適用）
          </div>
          <div className="entry-action-bar" style={{ marginBottom: 0 }}>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => applyPresetToAll(p.ids)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {warnMsg && (
          <div className="alert alert-warning" style={{ marginBottom: 10, fontSize: '0.8rem' }}>
            {warnMsg}
          </div>
        )}

        {/* 3クラスごとの競技チェックカード */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {COMPETITION_CLASSES.map((cls) => {
            const selected = draft.classDisciplines[cls] ?? [...ALL_DISCIPLINE_IDS];
            return (
              <div key={cls} className="class-disc-card">
                <div className="class-disc-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong>{cls}</strong>
                    <span className="chip">{selected.length}種目</span>
                  </div>
                  {cls === 'プロフェッショナル' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.72rem' }}
                      onClick={copyProToAll}
                    >
                      この設定を全クラスへコピー
                    </button>
                  )}
                </div>
                <div className="class-disc-toggles">
                  {DISCIPLINE_LIST.map((d) => {
                    const active = selected.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        aria-pressed={active}
                        className={`disc-toggle-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleDiscipline(cls, d.id)}
                      >
                        {active ? '✓ ' : ''}
                        {d.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="field-grid" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            キャンセル
          </button>
          <button type="button" className="btn btn-primary" onClick={handleConfirmSave}>
            この競技構成で保存
          </button>
        </div>
      </div>
    </div>
  );
};
