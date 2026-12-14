import React, { useState } from 'react';
import {
  JLC_LATEST_LIMBING_PATTERN,
  LIMBING_PATTERN_LABEL,
} from '../scoring/limbingPattern';
import { LimbingTrend } from '../scoring/analytics';

interface LimbingHeatmapCardProps {
  heatMap: LimbingTrend['branchHeatMap'];
  maxMissCount: number;
}

function getHeatColors(count: number, maxCount: number): {
  stroke: string;
  fill: string;
  text: string;
  border: string;
} {
  if (count <= 0) {
    return {
      stroke: '#8b5a2b',
      fill: '#ffffff',
      text: '#374151',
      border: '#cbd5e1',
    };
  }
  const ratio = maxCount > 1 ? count / maxCount : 1;
  if (count >= 3 || ratio >= 0.75) {
    return {
      stroke: '#dc2626',
      fill: '#dc2626',
      text: '#ffffff',
      border: '#991b1b',
    };
  }
  if (count === 2 || ratio >= 0.4) {
    return {
      stroke: '#ea580c',
      fill: '#ea580c',
      text: '#ffffff',
      border: '#9a3412',
    };
  }
  return {
    stroke: '#f59e0b',
    fill: '#fef3c7',
    text: '#92400e',
    border: '#d97706',
  };
}

/**
 * 過去全練習のミス枝データを公式最新パターン（9列・30本）図解へヒートマップ表示するコンポーネント
 */
export const LimbingHeatmapCard: React.FC<LimbingHeatmapCardProps> = ({
  heatMap,
  maxMissCount,
}) => {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  const selectedStats = selectedCode ? heatMap[selectedCode] : undefined;
  const selectedDef = selectedCode
    ? JLC_LATEST_LIMBING_PATTERN.flatMap((r) => r.branches).find((b) => b.code === selectedCode)
    : undefined;

  return (
    <div style={{ marginTop: 10 }}>
      <div className="trend-heading" style={{ marginBottom: 6 }}>
        <span>🔥 30本弱点ヒートマップ（{LIMBING_PATTERN_LABEL}）</span>
      </div>

      <div className="heatmap-legend">
        <span className="hm-item">
          <span className="hm-dot" style={{ background: '#ffffff', borderColor: '#cbd5e1' }} /> 0回
        </span>
        <span className="hm-item">
          <span className="hm-dot" style={{ background: '#fef3c7', borderColor: '#d97706' }} /> 1回
        </span>
        <span className="hm-item">
          <span className="hm-dot" style={{ background: '#ea580c', borderColor: '#9a3412' }} /> 2回
        </span>
        <span className="hm-item">
          <span className="hm-dot" style={{ background: '#dc2626', borderColor: '#991b1b' }} /> 3回以上
        </span>
      </div>

      <div className="pattern-grid">
        {JLC_LATEST_LIMBING_PATTERN.map((rowDef) => {
          const rowTotal = rowDef.branches.reduce(
            (acc, br) => acc + (heatMap[br.code]?.total ?? 0),
            0
          );
          const cx = 90;
          const cy = 88;
          const rLog = 24;
          const lenTip = 54;
          const lenText = 73;

          return (
            <div key={rowDef.row} className={`pattern-card ${rowTotal > 0 ? 'has-mark' : ''}`}>
              <div className="pattern-card-head">
                <span>No.{rowDef.row}</span>
                {rowTotal > 0 && (
                  <span className="chip chip-red" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                    計{rowTotal}回
                  </span>
                )}
              </div>

              <svg viewBox="0 0 180 154" className="pattern-svg" aria-label={`ヒートマップ No.${rowDef.row}`}>
                <circle cx={cx} cy={cy} r={rLog} fill="#fef3c7" stroke="#8b5a2b" strokeWidth="3" />
                {rowDef.branches.map((br) => {
                  const rad = (br.angleDeg * Math.PI) / 180;
                  const sx = cx + rLog * Math.sin(rad);
                  const sy = cy - rLog * Math.cos(rad);
                  const tx = cx + lenTip * Math.sin(rad);
                  const ty = cy - lenTip * Math.cos(rad);
                  const lx = cx + lenText * Math.sin(rad);
                  const ly = cy - lenText * Math.cos(rad);

                  const cnt = heatMap[br.code]?.total ?? 0;
                  const col = getHeatColors(cnt, maxMissCount);
                  const isSelected = selectedCode === br.code;

                  return (
                    <g
                      key={br.code}
                      className="pattern-branch-hit"
                      onClick={() => setSelectedCode(isSelected ? null : br.code)}
                    >
                      <line x1={sx} y1={sy} x2={tx} y2={ty} stroke="transparent" strokeWidth="14" />
                      <line
                        x1={sx}
                        y1={sy}
                        x2={tx}
                        y2={ty}
                        stroke={col.stroke}
                        strokeWidth={cnt > 0 ? 4 : 2.5}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={tx}
                        cy={ty}
                        r={isSelected ? 13 : 11}
                        fill={col.fill}
                        stroke={isSelected ? '#0f2447' : col.border}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                      <text
                        x={tx}
                        y={ty + 3.5}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="bold"
                        fill={col.text}
                      >
                        {cnt > 0 ? cnt : br.indexInRow}
                      </text>
                      <text
                        x={lx}
                        y={ly + 3}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="bold"
                        fill="#4b5563"
                      >
                        {br.indexInRow}番
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>

      {selectedCode && (
        <div className="alert alert-info" style={{ marginTop: 8, fontSize: '0.78rem' }}>
          <strong>
            枝 {selectedCode}
            {selectedDef ? `（${selectedDef.angleLabel}）` : ''}：
          </strong>
          {selectedStats ? (
            <span>
              計{selectedStats.total}回（
              {[
                selectedStats.stub > 0 ? `切り残し${selectedStats.stub}` : '',
                selectedStats.deepCut > 0 ? `深傷${selectedStats.deepCut}` : '',
                selectedStats.longCut > 0 ? `長傷${selectedStats.longCut}` : '',
                selectedStats.missed > 0 ? `未切断${selectedStats.missed}` : '',
              ]
                .filter(Boolean)
                .join('・')}
              ）
            </span>
          ) : (
            <span>これまでの記録でミスはありません（0回）</span>
          )}
        </div>
      )}
      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
        ※ 丸の中の数字は「ミス回数（0回は枝番号）」です。タップすると内訳を見られます。
      </div>
    </div>
  );
};
