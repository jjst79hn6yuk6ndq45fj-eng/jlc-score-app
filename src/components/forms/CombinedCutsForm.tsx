import React, { useState } from 'react';
import { CombinedCutsInput, CombinedLogInput, DisciplineScoreResult } from '../../types/jlc';
import { COMBINED_CUTS_PENALTIES } from '../../scoring/penalties';
import { calcCombinedAnglePoint, resolveAverageTime } from '../../scoring/calculate';
import { PenaltySection } from '../PenaltySection';
import { NumberInputField, ScoreBreakdownCard, TimePairFields } from './FormHelpers';

interface CombinedCutsFormProps {
  value: CombinedCutsInput;
  result: DisciplineScoreResult;
  disabled?: boolean;
  onChange: (next: CombinedCutsInput) => void;
  onOpenStopwatch: () => void;
}

const DIRECTION_UI = [
  { idx: 0, label: '⬆ 上', short: '上' },
  { idx: 1, label: '⬇ 下', short: '下' },
  { idx: 2, label: '⬅ 向かって左', short: '左' },
  { idx: 3, label: '➡ 向かって右', short: '右' },
] as const;

function formatAngleHint(val: number | null, pt: number | null): string {
  if (val === null || pt === null) return '88.75〜91.24°で30点';
  const diff = Math.round((val - 90) * 100) / 100;
  const diffStr = diff === 0 ? '±0.0°' : `${diff > 0 ? '+' : ''}${diff}°`;
  return `${pt}点 (${diffStr})`;
}

/** 3. 丸太合わせ輪切り競技フォーム（上・下・左・右の方向別入力） */
export const CombinedCutsForm: React.FC<CombinedCutsFormProps> = ({
  value,
  result,
  disabled = false,
  onChange,
  onOpenStopwatch,
}) => {
  const [simpleAngleMode, setSimpleAngleMode] = useState(false);

  const avg = resolveAverageTime(value.time1, value.time2);
  const avgLabel = avg !== null ? `${Math.round(avg)} 秒（平均 ${avg.toFixed(1)} 秒）` : '未入力';

  const updateLog = (key: 'log1' | 'log2', nextLog: CombinedLogInput) => {
    onChange({ ...value, [key]: nextLog });
  };

  const renderAngleBox = (
    key: 'log1' | 'log2',
    log: CombinedLogInput,
    idx: number,
    label: string,
    minPt: number | null,
    maxPt: number | null
  ) => {
    const val = log.angles[idx];
    const pt = val !== null ? calcCombinedAnglePoint(val) : null;
    const isWorst =
      !simpleAngleMode && pt !== null && minPt !== null && maxPt !== null && minPt < maxPt && pt === minPt;

    return (
      <div key={idx} className={`angle-box ${isWorst ? 'angle-worst' : ''}`}>
        <NumberInputField
          label={label}
          unit="°"
          step="0.05"
          value={val}
          placeholder="90.0"
          hint={formatAngleHint(val, pt)}
          isOptimal={pt === 30}
          onChange={(nextVal) => {
            const nextAngles = [...log.angles] as CombinedLogInput['angles'];
            nextAngles[idx] = nextVal;
            updateLog(key, { ...log, angles: nextAngles });
          }}
        />
      </div>
    );
  };

  const renderLogSection = (key: 'log1' | 'log2', title: string, zeroed?: boolean) => {
    const log = value[key];
    const validPts = log.angles
      .map((a) => (a !== null && Number.isFinite(a) && a > 0 ? calcCombinedAnglePoint(a) : null))
      .filter((p): p is number => p !== null);
    const minPt = validPts.length > 0 ? Math.min(...validPts) : null;
    const maxPt = validPts.length > 0 ? Math.max(...validPts) : null;

    return (
      <div className="card" style={zeroed ? { borderColor: '#f87171', background: '#fff5f5' } : undefined}>
        <div className="card-title">
          <span>🪵 {title}（角度30点 ＋ 段差45点）</span>
          {zeroed && <span className="chip chip-red">ルール特例 0点</span>}
        </div>

        {simpleAngleMode ? (
          <div style={{ marginBottom: 10 }}>
            {renderAngleBox(key, log, 0, '代表角度（最悪値）', minPt, maxPt)}
          </div>
        ) : (
          <div className="direction-cross">
            <div className="direction-center-row">
              {renderAngleBox(key, log, 0, DIRECTION_UI[0].label, minPt, maxPt)}
            </div>
            <div className="direction-lr-row">
              {renderAngleBox(key, log, 2, DIRECTION_UI[2].label, minPt, maxPt)}
              {renderAngleBox(key, log, 3, DIRECTION_UI[3].label, minPt, maxPt)}
            </div>
            <div className="direction-center-row">
              {renderAngleBox(key, log, 1, DIRECTION_UI[1].label, minPt, maxPt)}
            </div>
          </div>
        )}

        <NumberInputField
          label="合わせ切り段差（丸太と円板の大きい方）"
          unit="mm"
          step="0.5"
          value={log.stepMm}
          placeholder="0〜15"
          hint="0〜1mm=45点 / 15mm以上=0点"
          isOptimal={log.stepMm !== null && log.stepMm <= 1}
          onChange={(stepMm) => updateLog(key, { ...log, stepMm })}
        />
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card">
        <div className="card-title">
          <span>🪚 丸太合わせ輪切り競技</span>
          <span className="chip">1秒単位</span>
        </div>

        <div className="field" style={{ marginBottom: 12 }}>
          <span className="field-label">チェンソー排気量グループ</span>
          <fieldset className="locked-fieldset" disabled={disabled}>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${value.group === 1 ? 'active' : ''}`}
                onClick={() => onChange({ ...value, group: 1 })}
              >
                グループ1（56cm³未満）
              </button>
              <button
                type="button"
                className={`seg-btn ${value.group === 2 ? 'active' : ''}`}
                onClick={() => onChange({ ...value, group: 2 })}
              >
                グループ2（56cm³以上）
              </button>
            </div>
          </fieldset>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-sub)' }}>
            {value.group === 1 ? 'Gr.1基準：25秒=55点 / 80秒=0点' : 'Gr.2基準：22秒=55点 / 77秒=0点'}
          </span>
        </div>

        <fieldset className="locked-fieldset" disabled={disabled}>
          <TimePairFields
            time1={value.time1}
            time2={value.time2}
            avgLabel={avgLabel}
            step="0.1"
            onChangeTime1={(time1) => onChange({ ...value, time1 })}
            onChangeTime2={(time2) => onChange({ ...value, time2 })}
            onOpenStopwatch={onOpenStopwatch}
          />
        </fieldset>

        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-sub)' }}>
            ※ 上下左右のうち最も低い点数が採用（赤枠が最低点）
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setSimpleAngleMode((v) => !v)}
          >
            {simpleAngleMode ? '上下左右4方向入力に戻す' : '代表1箇所（簡易）だけ入力する'}
          </button>
        </div>
      </div>

      <fieldset className="locked-fieldset" disabled={disabled}>
        {renderLogSection('log1', '1本目の丸太', result.log1Zeroed)}
        {renderLogSection('log2', '2本目の丸太', result.log2Zeroed)}
      </fieldset>

      <PenaltySection
        discipline="combinedCuts"
        eventTitle="丸太合わせ輪切りのペナルティー"
        eventDefs={COMBINED_CUTS_PENALTIES}
        eventValues={value.penalties}
        safetyValues={value.safetyPenalties}
        eventPenaltyTotal={result.eventPenaltyPoints}
        safetyPenaltyTotal={result.safetyPenaltyPoints}
        disabled={disabled}
        onChangeEvent={(id, count) =>
          onChange({ ...value, penalties: { ...value.penalties, [id]: count } })
        }
        onChangeSafety={(id, count) =>
          onChange({ ...value, safetyPenalties: { ...value.safetyPenalties, [id]: count } })
        }
      />

      <ScoreBreakdownCard result={result} />
    </div>
  );
};
