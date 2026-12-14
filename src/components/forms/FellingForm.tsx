import React, { useEffect, useRef, useState } from 'react';
import { DisciplineScoreResult, FellingInput } from '../../types/jlc';
import { FELLING_PENALTIES } from '../../scoring/penalties';
import {
  calcFellingHingeHeightPoint,
  calcFellingHingeWidthPoint,
  formatMinutesSeconds,
  resolveAverageTime,
} from '../../scoring/calculate';
import { PenaltySection } from '../PenaltySection';
import { FellingVisualCard } from '../FellingVisualCard';
import { NumberInputField, ScoreBreakdownCard } from './FormHelpers';

interface MinSecFieldProps {
  label: string;
  valueSec: number | null;
  onChange: (sec: number | null) => void;
}

/** 「○分 ○○秒」で直感的に入力でき、内部では秒数として保存するフィールド */
const MinSecField: React.FC<MinSecFieldProps> = ({ label, valueSec, onChange }) => {
  const toParts = (v: number | null): [string, string] => {
    if (v === null || !Number.isFinite(v) || v < 0) return ['', ''];
    const m = Math.floor(v / 60);
    const s = Math.round((v - m * 60) * 10) / 10;
    return [String(m), String(s)];
  };

  const [minText, setMinText] = useState<string>(() => toParts(valueSec)[0]);
  const [secText, setSecText] = useState<string>(() => toParts(valueSec)[1]);
  const lastEmittedRef = useRef<number | null>(valueSec);

  // 選手切替・クリア・ストップウォッチ反映など外部から値が変わったときだけ表示を同期
  useEffect(() => {
    if (valueSec !== lastEmittedRef.current) {
      const [mStr, sStr] = toParts(valueSec);
      setMinText(mStr);
      setSecText(sStr);
      lastEmittedRef.current = valueSec;
    }
  }, [valueSec]);

  const emit = (nextMinStr: string, nextSecStr: string) => {
    setMinText(nextMinStr);
    setSecText(nextSecStr);
    if (nextMinStr === '' && nextSecStr === '') {
      lastEmittedRef.current = null;
      onChange(null);
      return;
    }
    const m = nextMinStr === '' ? 0 : Math.max(0, Math.floor(Number(nextMinStr)));
    const s = nextSecStr === '' ? 0 : Math.max(0, Number(nextSecStr));
    if (Number.isNaN(m) || Number.isNaN(s)) return;
    const total = Math.round((m * 60 + s) * 10) / 10;
    lastEmittedRef.current = total;
    onChange(total);
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="minsec-row">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          className="input"
          placeholder="0"
          aria-label={`${label} 分`}
          value={minText}
          onChange={(e) => emit(e.target.value, secText)}
        />
        <span className="unit-tag">分</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.1"
          className="input"
          placeholder="00"
          aria-label={`${label} 秒`}
          value={secText}
          onChange={(e) => emit(minText, e.target.value)}
        />
        <span className="unit-tag">秒</span>
      </div>
    </div>
  );
};

interface FellingFormProps {
  value: FellingInput;
  result: DisciplineScoreResult;
  disabled?: boolean;
  onChange: (next: FellingInput) => void;
  onOpenStopwatch: () => void;
}

/** 1. 伐倒競技（簡易方式）フォーム */
export const FellingForm: React.FC<FellingFormProps> = ({
  value,
  result,
  disabled = false,
  onChange,
  onOpenStopwatch,
}) => {
  const avg = resolveAverageTime(value.time1, value.time2);
  const roundedAvg = avg !== null ? Math.round(avg) : null;
  const avgLabel =
    roundedAvg !== null ? `${formatMinutesSeconds(roundedAvg)}（${roundedAvg}秒）` : '未入力';

  // 旧cmデータがある場合はmmに自動換算して表示
  const depthMm =
    value.sinkDepthMm !== undefined && value.sinkDepthMm !== null
      ? value.sinkDepthMm
      : value.sinkDepthCm !== undefined && value.sinkDepthCm !== null
        ? Math.round(value.sinkDepthCm * 10)
        : null;

  const inRange = (v: number | null, min: number, max: number) =>
    v !== null && v >= min && v <= max;

  const leftWidthPt =
    value.hingeWidth1Mm !== null && Number.isFinite(value.hingeWidth1Mm)
      ? calcFellingHingeWidthPoint(value.hingeWidth1Mm)
      : null;
  const rightWidthPt =
    value.hingeWidth2Mm !== null && Number.isFinite(value.hingeWidth2Mm)
      ? calcFellingHingeWidthPoint(value.hingeWidth2Mm)
      : null;
  const leftHeightPt =
    value.hingeHeight1Mm !== null && Number.isFinite(value.hingeHeight1Mm)
      ? calcFellingHingeHeightPoint(value.hingeHeight1Mm)
      : null;
  const rightHeightPt =
    value.hingeHeight2Mm !== null && Number.isFinite(value.hingeHeight2Mm)
      ? calcFellingHingeHeightPoint(value.hingeHeight2Mm)
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <fieldset className="locked-fieldset" disabled={disabled}>
        <div className="card">
          <div className="card-title">
            <span>🌲 伐倒競技（簡易方式・最高 660点）</span>
            <span className="chip">固定丸太</span>
          </div>

          <div className="field-grid stack-mobile">
            <MinSecField
              label="タイム(1)"
              valueSec={value.time1}
              onChange={(time1) => onChange({ ...value, time1 })}
            />
            <MinSecField
              label="タイム(2) ※1名計測は空欄"
              valueSec={value.time2}
              onChange={(time2) => onChange({ ...value, time2 })}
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
            <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--forest-800)' }}>
              採用タイム：{avgLabel}
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={onOpenStopwatch}>
              ⏱ ストップウォッチで計測
            </button>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: 'var(--text-sub)' }}>
            ※ 3分00秒以内＝60点満点。3分超過1秒ごとに-1点。5分00秒以上＝競技全体0点。
          </p>
        </div>

        <div className="card">
          <div className="card-title">
            <span>📏 伐倒精度・切り株計測</span>
            <span className="chip chip-orange">1mm / 1cm / 1°単位</span>
          </div>

          <div className="field-grid-1" style={{ marginBottom: 10 }}>
            <NumberInputField
              label="伐倒方向のずれ（目標杭からの距離）"
              unit="cm"
              step="0.5"
              value={value.deviationCm}
              onChange={(deviationCm) => onChange({ ...value, deviationCm })}
              hint="0cm=400点 (1cm毎に-1点)"
              isOptimal={value.deviationCm === 0}
              placeholder="0〜400"
              extraAction={
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onChange({ ...value, deviationCm: 100 })}
                  title="計測不能な場合は100cm扱い"
                >
                  計測不能(100cm)
                </button>
              }
            />
          </div>

          <div className="field-grid stack-mobile" style={{ marginBottom: 12 }}>
            <NumberInputField
              label="受口・深さ（水平切り）"
              unit="mm"
              step="1"
              value={depthMm}
              onChange={(nextMm) =>
                onChange({ ...value, sinkDepthMm: nextMm, sinkDepthCm: undefined })
              }
              hint="最適 70〜120mm (20点)"
              isOptimal={inRange(depthMm, 70, 120)}
              placeholder="例: 90"
            />
            <NumberInputField
              label="受口・切り込み角度"
              unit="°"
              step="0.5"
              value={value.sinkAngleDeg}
              onChange={(sinkAngleDeg) => onChange({ ...value, sinkAngleDeg })}
              hint="最適 45〜55° (60点)"
              isOptimal={inRange(value.sinkAngleDeg, 45, 55)}
              placeholder="例: 48"
            />
          </div>

          {/* 向かって左側・向かって右側のツル計測 */}
          <div className="field-grid stack-mobile">
            <div className="side-panel">
              <div className="side-panel-title">
                <span>⬅ 向かって左側</span>
              </div>
              <NumberInputField
                label="左・ツル幅"
                unit="mm"
                step="0.5"
                value={value.hingeWidth1Mm}
                onChange={(hingeWidth1Mm) => onChange({ ...value, hingeWidth1Mm })}
                hint={leftWidthPt !== null ? `${leftWidthPt}点` : '最適 25〜35mm'}
                isOptimal={inRange(value.hingeWidth1Mm, 25, 35)}
                placeholder="例: 30"
              />
              <NumberInputField
                label="左・ツル高"
                unit="mm"
                step="0.5"
                value={value.hingeHeight1Mm}
                onChange={(hingeHeight1Mm) => onChange({ ...value, hingeHeight1Mm })}
                hint={leftHeightPt !== null ? `${leftHeightPt}点` : '最適 20〜35mm'}
                isOptimal={inRange(value.hingeHeight1Mm, 20, 35)}
                placeholder="水平より下は0"
              />
            </div>

            <div className="side-panel">
              <div className="side-panel-title">
                <span>➡ 向かって右側</span>
              </div>
              <NumberInputField
                label="右・ツル幅"
                unit="mm"
                step="0.5"
                value={value.hingeWidth2Mm}
                onChange={(hingeWidth2Mm) => onChange({ ...value, hingeWidth2Mm })}
                hint={rightWidthPt !== null ? `${rightWidthPt}点` : '最適 25〜35mm'}
                isOptimal={inRange(value.hingeWidth2Mm, 25, 35)}
                placeholder="例: 30"
              />
              <NumberInputField
                label="右・ツル高"
                unit="mm"
                step="0.5"
                value={value.hingeHeight2Mm}
                onChange={(hingeHeight2Mm) => onChange({ ...value, hingeHeight2Mm })}
                hint={rightHeightPt !== null ? `${rightHeightPt}点` : '最適 20〜35mm'}
                isOptimal={inRange(value.hingeHeight2Mm, 20, 35)}
                placeholder="水平より下は0"
              />
            </div>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: '0.76rem', color: 'var(--text-sub)' }}>
            ※ ツル幅・ツル高は、向かって左・右それぞれの点数のうち悪い方（低い方）が自動で採用されます。
          </p>
        </div>
      </fieldset>

      <FellingVisualCard value={value} />

      <PenaltySection
        discipline="felling"
        eventTitle="伐倒競技（簡易方式）のペナルティー"
        eventDefs={FELLING_PENALTIES}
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
