import React from 'react';
import {
  BranchMarkType,
  DisciplineId,
  LimbingInput,
  PenaltyDefinition,
  ScoreRecord,
} from '../types/jlc';
import { calculateDisciplineScore } from '../scoring/calculate';
import {
  CHAIN_FITTING_PENALTIES,
  COMBINED_CUTS_PENALTIES,
  FELLING_PENALTIES,
  getSafetyPenalties,
  LIMBING_PENALTIES,
  PRECISION_BUCKING_PENALTIES,
} from '../scoring/penalties';
import { getDisciplineName } from '../storage/repository';

interface ScoreDetailModalProps {
  record: ScoreRecord | null;
  startOrder?: number | null;
  canEdit: boolean;
  onClose: () => void;
  onEditInInput?: (record: ScoreRecord) => void;
}

const BRANCH_TYPE_LABELS: Record<BranchMarkType, string> = {
  stub: '枝残し5mm+',
  deepCut: '傷深さ5mm+',
  longCut: '傷長さ35cm+',
  missed: '未切断',
};

function getEventPenalties(discipline: DisciplineId): PenaltyDefinition[] {
  switch (discipline) {
    case 'felling':
      return FELLING_PENALTIES;
    case 'chainFitting':
      return CHAIN_FITTING_PENALTIES;
    case 'combinedCuts':
      return COMBINED_CUTS_PENALTIES;
    case 'precisionBucking':
      return PRECISION_BUCKING_PENALTIES;
    case 'limbing':
      return LIMBING_PENALTIES;
  }
}

/**
 * 記録の採点内訳・ペナルティ・メモを読み取り専用で確認するモーダル
 * （閲覧専用ユーザーや大会ボードからの詳細確認に使用）
 */
export const ScoreDetailModal: React.FC<ScoreDetailModalProps> = ({
  record,
  startOrder,
  canEdit,
  onClose,
  onEditInInput,
}) => {
  if (!record) return null;

  const result = calculateDisciplineScore(record.discipline, record.payload);
  const eventDefs = getEventPenalties(record.discipline);
  const safetyDefs = getSafetyPenalties(record.discipline);

  const triggeredEventPenalties = eventDefs
    .map((def) => ({
      def,
      count: record.payload.penalties[def.id] ?? 0,
    }))
    .filter((x) => x.count > 0);

  const triggeredSafetyPenalties = safetyDefs
    .map((def) => ({
      def,
      count: record.payload.safetyPenalties[def.id] ?? 0,
    }))
    .filter((x) => x.count > 0);

  const branchMarks =
    record.discipline === 'limbing'
      ? (record.payload as LimbingInput).branchMarks ?? []
      : [];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="採点詳細"
      onClick={onClose}
    >
      <div className="modal-card detail-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title">
          <span>
            📋 {startOrder ? `#${startOrder} ` : ''}
            {record.playerName} ／ {getDisciplineName(record.discipline)}
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className="detail-meta-row">
          <span>{record.date}</span>
          <span>・</span>
          <span>{record.eventName || '練習'}</span>
          <span>・</span>
          <span>{record.competitionClass}</span>
          <span>・</span>
          <span>{record.summary.modeLabel}</span>
        </div>

        {/* 総合得点サマリー */}
        <div className="detail-score-box">
          <div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-sub)', fontWeight: 700 }}>
              素点 {result.earnedPoints}点 ／ 総減点 -{result.totalPenaltyPoints}点
            </div>
            <div style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--forest-800)', lineHeight: 1.1 }}>
              {result.finalScore}
              <span style={{ fontSize: '0.95rem', marginLeft: 4 }}>点</span>
            </div>
          </div>
          {result.disqualifiedZero && (
            <span className="chip chip-red">0点特例適用</span>
          )}
        </div>

        {result.notices.length > 0 && (
          <div className="alert alert-danger" style={{ marginBottom: 10 }}>
            {result.notices.map((n, idx) => (
              <div key={idx}>・{n}</div>
            ))}
          </div>
        )}

        {/* 計測・項目内訳 */}
        <div style={{ marginBottom: 12 }}>
          <div className="detail-section-title">計測値・得点内訳</div>
          <div className="breakdown-list">
            {result.breakdown.map((b, idx) => (
              <div key={idx} className="breakdown-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{b.label}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-sub)' }}>
                    {b.valueLabel}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontWeight: 800, color: b.zeroedByRule ? 'var(--danger-red)' : 'var(--forest-800)' }}>
                  {b.points}点
                  {b.maxPoints ? (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      /{b.maxPoints}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ペナルティ一覧 */}
        <div style={{ marginBottom: 12 }}>
          <div className="detail-section-title">発生ペナルティ</div>
          {triggeredEventPenalties.length === 0 && triggeredSafetyPenalties.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--success-green)', fontWeight: 700, padding: '6px 0' }}>
              ✓ ペナルティなし
            </div>
          ) : (
            <div className="breakdown-list">
              {triggeredEventPenalties.map(({ def, count }) => (
                <div key={def.id} className="breakdown-row">
                  <div style={{ fontSize: '0.82rem' }}>
                    <span className="chip" style={{ marginRight: 6 }}>固有#{def.no}</span>
                    {def.label}
                  </div>
                  <div style={{ fontWeight: 800, color: 'var(--danger-red)', whiteSpace: 'nowrap' }}>
                    {def.points > 0 ? `-${def.points * count}点` : '特例'}
                    {def.inputType === 'count' ? ` (${count}回)` : ''}
                  </div>
                </div>
              ))}
              {triggeredSafetyPenalties.map(({ def, count }) => (
                <div key={def.id} className="breakdown-row">
                  <div style={{ fontSize: '0.82rem' }}>
                    <span className="chip chip-orange" style={{ marginRight: 6 }}>安全#{def.no}</span>
                    {def.label}
                  </div>
                  <div style={{ fontWeight: 800, color: 'var(--danger-red)', whiteSpace: 'nowrap' }}>
                    {def.points > 0 ? `-${def.points * count}点` : '警告'}
                    {def.inputType === 'count' ? ` (${count}回)` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 枝払いミス箇所 */}
        {branchMarks.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div className="detail-section-title">枝払い減点箇所</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {branchMarks.map((m, idx) => (
                <span key={`${m.type}_${m.code}_${idx}`} className="chip chip-red">
                  {m.code} ({BRANCH_TYPE_LABELS[m.type]})
                </span>
              ))}
            </div>
          </div>
        )}

        {/* メモ */}
        {record.memo && (
          <div style={{ marginBottom: 12 }}>
            <div className="detail-section-title">振り返りメモ</div>
            <div className="detail-memo-box">{record.memo}</div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
          {canEdit && onEditInInput && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => {
                onClose();
                onEditInInput(record);
              }}
            >
              ✏️ 採点画面で編集する
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
