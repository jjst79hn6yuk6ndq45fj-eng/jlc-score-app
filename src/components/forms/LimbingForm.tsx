import React, { useState } from 'react';
import {
  BranchMarkType,
  DisciplineScoreResult,
  LimbingInput,
} from '../../types/jlc';
import { LIMBING_PENALTIES } from '../../scoring/penalties';
import { resolveAverageTime } from '../../scoring/calculate';
import {
  BRANCH_MARK_TO_PENALTY_ID,
  JLC_LATEST_LIMBING_PATTERN,
  LIMBING_PATTERN_LABEL,
  LimbingBranchDef,
  addBranchMarkWithScore,
  findPatternBranchByCode,
  removeBranchMarkAtWithScore,
  toggleBranchMarkWithScore,
  updateLimbingPenaltyWithMarks,
} from '../../scoring/limbingPattern';
import { PenaltySection } from '../PenaltySection';
import { ScoreBreakdownCard, TimePairFields } from './FormHelpers';

interface LimbingFormProps {
  value: LimbingInput;
  result: DisciplineScoreResult;
  disabled?: boolean;
  onChange: (next: LimbingInput) => void;
  onOpenStopwatch: () => void;
}

const MARK_TYPES: Array<{ id: BranchMarkType; label: string; pts: number }> = [
  { id: 'stub', label: '切り残し', pts: 20 },
  { id: 'deepCut', label: '深傷5mm', pts: 20 },
  { id: 'longCut', label: '長傷35cm', pts: 40 },
  { id: 'missed', label: '未切断', pts: 30 },
];

const MARK_TYPE_LABEL: Record<BranchMarkType, string> = {
  stub: '切り残し',
  deepCut: '深傷5mm',
  longCut: '長傷35cm',
  missed: '未切断',
};

/** 5. 枝払い競技フォーム */
export const LimbingForm: React.FC<LimbingFormProps> = ({
  value,
  result,
  disabled = false,
  onChange,
  onOpenStopwatch,
}) => {
  const [openMarks, setOpenMarks] = useState<boolean>(true);
  const [selectedType, setSelectedType] = useState<BranchMarkType>('stub');
  const [customCode, setCustomCode] = useState<string>('');

  const avg = resolveAverageTime(value.time1, value.time2);
  const avgLabel = avg !== null ? `${avg.toFixed(1)} 秒` : '未入力';

  const marks = value.branchMarks ?? [];

  const handleToggleBranch = (
    branch: LimbingBranchDef,
    e: React.MouseEvent<SVGGElement>
  ) => {
    if (disabled || e.currentTarget.closest('fieldset:disabled')) return;
    onChange(toggleBranchMarkWithScore(value, selectedType, branch.code));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <fieldset className="locked-fieldset" disabled={disabled}>
        <div className="card">
          <div className="card-title">
            <span>🌿 枝払い競技（クラス分けなし）</span>
            <span className="chip">基礎200点＋時間点</span>
          </div>

          <div className="segmented" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`seg-btn ${value.finished ? 'active' : ''}`}
              onClick={() => onChange({ ...value, finished: true })}
            >
              完走（フィニッシュ＋200点）
            </button>
            <button
              type="button"
              className={`seg-btn ${!value.finished ? 'active' : ''}`}
              style={
                !value.finished ? { background: 'var(--danger-bg)', color: '#991b1b' } : undefined
              }
              onClick={() => onChange({ ...value, finished: false })}
            >
              途中棄権（0点）
            </button>
          </div>

          <TimePairFields
            time1={value.time1}
            time2={value.time2}
            avgLabel={avgLabel}
            step="0.1"
            onChangeTime1={(time1) => onChange({ ...value, time1 })}
            onChangeTime2={(time2) => onChange({ ...value, time2 })}
            onOpenStopwatch={onOpenStopwatch}
            extraNote="※ 30.0〜30.4秒で時間200点（合計400点）。0.5秒早くなるごとに+2点、遅くなるごとに-2点。"
          />
        </div>
      </fieldset>

      {/* 公式パターン（9列・30本）図解タップで得点反映 */}
      <div className="card">
        <button
          type="button"
          className="accordion-header"
          onClick={() => setOpenMarks((v) => !v)}
          aria-expanded={openMarks}
        >
          <span>
            📍 公式パターン図解で減点入力（{LIMBING_PATTERN_LABEL}）
            {marks.length > 0 && (
              <span className="chip chip-red" style={{ marginLeft: 8 }}>
                {marks.length}箇所
              </span>
            )}
          </span>
          <span>{openMarks ? '▲ 閉じる' : '▼ 開く'}</span>
        </button>

        {openMarks && (
          <fieldset className="locked-fieldset" disabled={disabled} style={{ marginTop: 10 }}>
            <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-sub)' }}>
              ※ ミス種類を選んで図の枝をタップすると、<strong>そのまま減点回数と合計点に自動反映</strong>されます（下のペナルティ欄とも連動）。
            </p>

            {/* ミス種類選択（減点数＆現在件数付き） */}
            <div>
              <div className="field-label" style={{ marginBottom: 4 }}>
                ① 記録するミスの種類
              </div>
              <div className="branch-pad-row">
                {MARK_TYPES.map((t) => {
                  const cnt = value.penalties[BRANCH_MARK_TO_PENALTY_ID[t.id]] ?? 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`btn btn-sm ${selectedType === t.id ? 'btn-forest' : 'btn-outline'}`}
                      onClick={() => setSelectedType(t.id)}
                    >
                      {t.label} (-{t.pts}){cnt > 0 ? ` [${cnt}]` : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 公式9列×30本 図解グリッド */}
            <div className="pattern-grid">
              {JLC_LATEST_LIMBING_PATTERN.map((rowDef) => {
                const rowMarkCount = marks.filter((m) =>
                  rowDef.branches.some((b) => b.code === m.code)
                ).length;

                const cx = 90;
                const cy = 88;
                const rLog = 24;
                const lenTip = 54;
                const lenText = 73;

                return (
                  <div
                    key={rowDef.row}
                    className={`pattern-card ${rowMarkCount > 0 ? 'has-mark' : ''}`}
                  >
                    <div className="pattern-card-head">
                      <span>
                        No.{rowDef.row}（{rowDef.branches.length}本）
                      </span>
                      {rowMarkCount > 0 && (
                        <span className="chip chip-red" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                          {rowMarkCount}
                        </span>
                      )}
                    </div>

                    <svg viewBox="0 0 180 154" className="pattern-svg" aria-label={`No.${rowDef.row} 枝配置図`}>
                      <circle cx={cx} cy={cy} r={rLog} fill="#fef3c7" stroke="#8b5a2b" strokeWidth="3" />
                      <line x1={cx - 12} y1={cy} x2={cx + 12} y2={cy} stroke="#dc2626" strokeWidth="1" strokeDasharray="3 2" />
                      <line x1={cx} y1={cy - 12} x2={cx} y2={cy + 12} stroke="#dc2626" strokeWidth="1" strokeDasharray="3 2" />

                      {rowDef.branches.map((br) => {
                        const rad = (br.angleDeg * Math.PI) / 180;
                        const sx = cx + rLog * Math.sin(rad);
                        const sy = cy - rLog * Math.cos(rad);
                        const tx = cx + lenTip * Math.sin(rad);
                        const ty = cy - lenTip * Math.cos(rad);
                        const lx = cx + lenText * Math.sin(rad);
                        const ly = cy - lenText * Math.cos(rad);

                        const brMarks = marks.filter((m) => m.code === br.code);
                        const hasSelectedType = brMarks.some((m) => m.type === selectedType);
                        const hasAny = brMarks.length > 0;

                        return (
                          <g
                            key={br.code}
                            className="pattern-branch-hit"
                            onClick={(e) => handleToggleBranch(br, e)}
                          >
                            <line x1={sx} y1={sy} x2={tx} y2={ty} stroke="transparent" strokeWidth="14" />
                            <line
                              x1={sx}
                              y1={sy}
                              x2={tx}
                              y2={ty}
                              stroke={hasAny ? '#dc2626' : '#8b5a2b'}
                              strokeWidth={hasAny ? 4 : 3}
                              strokeLinecap="round"
                            />
                            <circle
                              cx={tx}
                              cy={ty}
                              r={11}
                              fill={hasSelectedType ? '#dc2626' : hasAny ? '#ea580c' : '#ffffff'}
                              stroke={hasAny ? '#991b1b' : '#1e4d34'}
                              strokeWidth="2"
                            />
                            <text
                              x={tx}
                              y={ty + 3.5}
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight="bold"
                              fill={hasAny ? '#ffffff' : '#111827'}
                            >
                              {br.indexInRow}
                            </text>
                            <text
                              x={lx}
                              y={ly + 3}
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="bold"
                              fill="#4b5563"
                            >
                              {Math.abs(br.angleDeg)}°
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })}
            </div>

            {/* 自由入力（練習用別パターン丸太にも対応） */}
            <div className="input-with-unit">
              <input
                type="text"
                className="input"
                placeholder="自由入力（別パターン丸太用 例: 1-12）"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  onChange(addBranchMarkWithScore(value, selectedType, customCode));
                  setCustomCode('');
                }}
                disabled={!customCode.trim()}
              >
                追加
              </button>
            </div>

            {/* 登録済みチップ一覧 */}
            {marks.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {marks.map((m, idx) => {
                  const def = findPatternBranchByCode(m.code);
                  return (
                    <span key={`${m.type}-${m.code}-${idx}`} className="branch-chip">
                      {MARK_TYPE_LABEL[m.type]} {m.code}
                      {def ? ` (${def.angleLabel})` : ''}
                      <button
                        type="button"
                        className="branch-chip-del"
                        aria-label={`${m.code}を削除`}
                        onClick={() => onChange(removeBranchMarkAtWithScore(value, idx))}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </fieldset>
        )}
      </div>

      <PenaltySection
        discipline="limbing"
        eventTitle="枝払いのペナルティー（図解と連動／その他違反）"
        eventDefs={LIMBING_PENALTIES}
        eventValues={value.penalties}
        safetyValues={value.safetyPenalties}
        eventPenaltyTotal={result.eventPenaltyPoints}
        safetyPenaltyTotal={result.safetyPenaltyPoints}
        disabled={disabled}
        onChangeEvent={(id, count) =>
          onChange(updateLimbingPenaltyWithMarks(value, id, count))
        }
        onChangeSafety={(id, count) =>
          onChange({ ...value, safetyPenalties: { ...value.safetyPenalties, [id]: count } })
        }
      />

      <ScoreBreakdownCard result={result} />
    </div>
  );
};
