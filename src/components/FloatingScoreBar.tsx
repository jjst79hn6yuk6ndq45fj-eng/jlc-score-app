import React from 'react';
import { DisciplineScoreResult } from '../types/jlc';

interface FloatingScoreBarProps {
  disciplineName: string;
  result: DisciplineScoreResult;
  editMode: boolean;
  isEditing: boolean;
  previousScore: number | null;
  hasUnsavedChanges: boolean;
  hasPlayerSelected: boolean;
  onEnableEdit: () => void;
  onSave: () => void;
  onResetForm: () => void;
}

/** 画面下部に常駐し、入力ロック状態・重複保存防止・リアルタイム得点を表示するバー */
export const FloatingScoreBar: React.FC<FloatingScoreBarProps> = ({
  disciplineName,
  result,
  editMode,
  isEditing,
  previousScore,
  hasUnsavedChanges,
  hasPlayerSelected,
  onEnableEdit,
  onSave,
  onResetForm,
}) => {
  const alreadySavedUnchanged = isEditing && !hasUnsavedChanges;

  let saveLabel = '履歴に保存';
  if (alreadySavedUnchanged) {
    saveLabel = '保存済み ✓';
  } else if (isEditing && previousScore !== null && previousScore !== result.finalScore) {
    saveLabel = `上書き(${previousScore}→${result.finalScore})`;
  } else if (isEditing) {
    saveLabel = '上書き保存';
  }

  return (
    <div className="floating-score-bar no-print">
      <div>
        <div className="score-sub-line">
          {disciplineName}：素点 {result.earnedPoints}点 ／ 減点 -{result.totalPenaltyPoints}点
        </div>
        <div className="score-main-num">
          {result.finalScore} <span style={{ fontSize: '0.9rem', color: '#ffffff' }}>点</span>
          {result.disqualifiedZero && (
            <span className="chip chip-red" style={{ marginLeft: 8, verticalAlign: 'middle' }}>
              0点特例
            </span>
          )}
        </div>
      </div>

      {!editMode ? (
        <button type="button" className="btn btn-primary" onClick={onEnableEdit}>
          ✏️ 入力をONにする
        </button>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.4)',
            }}
            onClick={onResetForm}
            disabled={!hasUnsavedChanges && !isEditing}
          >
            クリア
          </button>
          <button
            type="button"
            className={alreadySavedUnchanged ? 'btn btn-forest' : 'btn btn-primary'}
            onClick={onSave}
            disabled={alreadySavedUnchanged || !hasPlayerSelected}
          >
            {saveLabel}
          </button>
        </div>
      )}
    </div>
  );
};

