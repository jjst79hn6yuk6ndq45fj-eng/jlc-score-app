import React from 'react';
import { DisciplineScoreResult } from '../../types/jlc';

interface NumberInputFieldProps {
  label: string;
  value: number | null;
  onChange: (val: number | null) => void;
  unit?: string;
  step?: string;
  placeholder?: string;
  hint?: string;
  isOptimal?: boolean;
  extraAction?: React.ReactNode;
}

/** 小数・負数防止と空文字→null変換を統一した数値入力フィールド */
export const NumberInputField: React.FC<NumberInputFieldProps> = ({
  label,
  value,
  onChange,
  unit,
  step = '0.1',
  placeholder = '0',
  hint,
  isOptimal,
  extraAction,
}) => {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {hint && <span className={`optimal-hint ${isOptimal ? 'perfect' : ''}`}>{hint}</span>}
      </div>
      <div className="input-with-unit">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min="0"
          className="input"
          placeholder={placeholder}
          value={value === null ? '' : value}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onChange(null);
              return;
            }
            const n = Number(raw);
            if (!Number.isNaN(n) && n >= 0) onChange(n);
          }}
        />
        {unit && <span className="unit-tag">{unit}</span>}
        {extraAction}
      </div>
    </div>
  );
};

interface TimePairCardProps {
  time1: number | null;
  time2: number | null;
  avgLabel: string;
  step?: string;
  onChangeTime1: (v: number | null) => void;
  onChangeTime2: (v: number | null) => void;
  onOpenStopwatch: () => void;
  extraNote?: string;
}

/** タイム(1)・タイム(2)入力＋平均表示＋内蔵ストップウォッチ起動カード */
export const TimePairFields: React.FC<TimePairCardProps> = ({
  time1,
  time2,
  avgLabel,
  step = '0.1',
  onChangeTime1,
  onChangeTime2,
  onOpenStopwatch,
  extraNote,
}) => {
  return (
    <div>
      <div className="field-grid">
        <NumberInputField
          label="タイム(1)"
          unit="秒"
          step={step}
          value={time1}
          onChange={onChangeTime1}
          placeholder="例: 18.2"
        />
        <NumberInputField
          label="タイム(2)"
          unit="秒"
          step={step}
          value={time2}
          onChange={onChangeTime2}
          placeholder="1名計測時は空欄可"
        />
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 8,
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--forest-800)' }}>
          採用タイム：{avgLabel}
        </span>
        <button type="button" className="btn btn-outline btn-sm" onClick={onOpenStopwatch}>
          ⏱ ストップウォッチで計測
        </button>
      </div>
      {extraNote && (
        <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: 'var(--text-sub)' }}>{extraNote}</p>
      )}
    </div>
  );
};

/** 各種目フォーム下部に表示する「得点内訳と警告」カード */
export const ScoreBreakdownCard: React.FC<{ result: DisciplineScoreResult }> = ({ result }) => {
  return (
    <div className="card">
      <div className="card-title">
        <span>📊 得点内訳</span>
        <span style={{ fontSize: '0.9rem', color: 'var(--forest-700)' }}>
          素点 {result.earnedPoints} − 減点 {result.totalPenaltyPoints} ={' '}
          <strong style={{ fontSize: '1.1rem', color: 'var(--accent-orange)' }}>
            {result.finalScore}点
          </strong>
        </span>
      </div>

      {result.notices.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
          {result.notices.map((n, idx) => (
            <div key={idx} className="alert alert-danger">
              {n}
            </div>
          ))}
        </div>
      )}

      {result.triggersChainZeroLink && (
        <div className="alert alert-warning" style={{ marginBottom: 10 }}>
          連動ルール：「ソーチェン着脱」競技の得点も0点になります（総合画面に自動反映されます）。
        </div>
      )}

      <div className="breakdown-list">
        {result.breakdown.map((b) => (
          <div key={b.label} className="breakdown-row">
            <div>
              <div style={{ fontWeight: 700 }}>{b.label}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-sub)' }}>入力: {b.valueLabel}</div>
            </div>
            <div style={{ textAlign: 'right', fontWeight: 900 }}>
              {b.zeroedByRule ? (
                <span style={{ color: 'var(--danger-red)' }}>0点（特例）</span>
              ) : (
                <span>
                  {b.points}点
                  {b.maxPoints !== undefined && (
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {' '}
                      / {b.maxPoints}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        ))}

        <div className="breakdown-row">
          <span style={{ fontWeight: 700, color: 'var(--danger-red)' }}>競技固有ペナルティ</span>
          <span style={{ fontWeight: 900, color: 'var(--danger-red)' }}>
            -{result.eventPenaltyPoints}点
          </span>
        </div>
        <div className="breakdown-row">
          <span style={{ fontWeight: 700, color: 'var(--danger-red)' }}>一般安全ルールペナルティ</span>
          <span style={{ fontWeight: 900, color: 'var(--danger-red)' }}>
            -{result.safetyPenaltyPoints}点
          </span>
        </div>
      </div>
    </div>
  );
};
