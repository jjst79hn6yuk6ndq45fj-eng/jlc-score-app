import React from 'react';
import { ChainFittingInput, DisciplineScoreResult } from '../../types/jlc';
import { CHAIN_FITTING_PENALTIES } from '../../scoring/penalties';
import { resolveAverageTime } from '../../scoring/calculate';
import { PenaltySection } from '../PenaltySection';
import { ScoreBreakdownCard, TimePairFields } from './FormHelpers';

interface ChainFittingFormProps {
  value: ChainFittingInput;
  result: DisciplineScoreResult;
  disabled?: boolean;
  onChange: (next: ChainFittingInput) => void;
  onOpenStopwatch: () => void;
}

/** 2. ソーチェン着脱競技フォーム */
export const ChainFittingForm: React.FC<ChainFittingFormProps> = ({
  value,
  result,
  disabled = false,
  onChange,
  onOpenStopwatch,
}) => {
  const avg = resolveAverageTime(value.time1, value.time2);
  const avgLabel = avg !== null ? `${avg.toFixed(1)} 秒` : '未入力';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <fieldset className="locked-fieldset" disabled={disabled}>
        <div className="card">
        <div className="card-title">
          <span>🔧 ソーチェン着脱競技</span>
          <span className="chip">0.1秒単位</span>
        </div>

        <div className="field" style={{ marginBottom: 12 }}>
          <span className="field-label">チェンソー固定タイプ（グループ区分）</span>
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${value.group === 1 ? 'active' : ''}`}
              onClick={() => onChange({ ...value, group: 1 })}
            >
              グループ1（2本ネジ・標準）
            </button>
            <button
              type="button"
              className={`seg-btn ${value.group === 2 ? 'active' : ''}`}
              onClick={() => onChange({ ...value, group: 2 })}
            >
              グループ2（その他・1本等）
            </button>
          </div>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-sub)' }}>
            {value.group === 1
              ? 'Gr.1基準：18.1〜18.5秒＝100点（0.5秒早毎に+2点 / 遅毎に-1点）'
              : 'Gr.2基準：12.6〜12.9秒＝100点（0.4秒早毎に+2点 / 遅毎に-1点）'}
          </span>
        </div>

        <TimePairFields
          time1={value.time1}
          time2={value.time2}
          avgLabel={avgLabel}
          step="0.1"
          onChangeTime1={(time1) => onChange({ ...value, time1 })}
          onChangeTime2={(time2) => onChange({ ...value, time2 })}
          onOpenStopwatch={onOpenStopwatch}
        />

        <div className="penalty-list" style={{ marginTop: 12 }}>
          <div className={`penalty-row ${value.incompleteOrOver3Min ? 'triggered' : ''}`}>
            <div className="penalty-info">
              <div className="penalty-title">作業未完了 ／ 3分(180秒)以上かかった</div>
              <div className="penalty-meta">
                <span className="penalty-pts">本競技・合わせ輪切り・接地丸太の3種目が0点</span>
              </div>
            </div>
            <button
              type="button"
              className={`toggle-pill ${value.incompleteOrOver3Min ? 'on' : ''}`}
              onClick={() =>
                onChange({ ...value, incompleteOrOver3Min: !value.incompleteOrOver3Min })
              }
            >
              {value.incompleteOrOver3Min ? '該当' : 'なし'}
            </button>
          </div>

          <div className={`penalty-row ${value.chainFellOffInLaterEvents ? 'triggered' : ''}`}>
            <div className="penalty-info">
              <div className="penalty-title">後続の輪切り競技でチェン・カバー・ナットが脱落した</div>
              <div className="penalty-meta">
                <span className="penalty-pts">ソーチェン着脱の得点が0点（ルール4.5.3）</span>
              </div>
            </div>
            <button
              type="button"
              className={`toggle-pill ${value.chainFellOffInLaterEvents ? 'on' : ''}`}
              onClick={() =>
                onChange({ ...value, chainFellOffInLaterEvents: !value.chainFellOffInLaterEvents })
              }
            >
              {value.chainFellOffInLaterEvents ? '該当' : 'なし'}
            </button>
          </div>
        </div>
        </div>
      </fieldset>

      <PenaltySection
        discipline="chainFitting"
        eventTitle="ソーチェン着脱のペナルティー"
        eventDefs={CHAIN_FITTING_PENALTIES}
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
