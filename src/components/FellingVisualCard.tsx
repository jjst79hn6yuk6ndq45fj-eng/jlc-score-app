import React from 'react';
import { FellingInput } from '../types/jlc';
import {
  calcFellingHingeHeightPoint,
  calcFellingHingeWidthPoint,
  calcFellingSinkAnglePoint,
  calcFellingSinkDepthPoint,
} from '../scoring/calculate';

interface FellingVisualCardProps {
  value: FellingInput;
}

type StatusTone = 'empty' | 'ok' | 'warn' | 'zero';

function getToneColor(tone: StatusTone): string {
  switch (tone) {
    case 'ok':
      return '#15803d';
    case 'warn':
      return '#ea580c';
    case 'zero':
      return '#dc2626';
    default:
      return '#6b7280';
  }
}

/**
 * 伐倒の「受け口・左右ツル」入力値から切り株断面＆上面バランスをリアルタイムSVG図解するカード
 */
export const FellingVisualCard: React.FC<FellingVisualCardProps> = ({ value }) => {
  const depthMm =
    value.sinkDepthMm !== undefined && value.sinkDepthMm !== null
      ? value.sinkDepthMm
      : value.sinkDepthCm !== undefined && value.sinkDepthCm !== null
        ? Math.round(value.sinkDepthCm * 10)
        : null;

  const angleDeg = value.sinkAngleDeg;
  const lw = value.hingeWidth1Mm;
  const rw = value.hingeWidth2Mm;
  const lh = value.hingeHeight1Mm;
  const rh = value.hingeHeight2Mm;

  const depthPt = depthMm !== null ? calcFellingSinkDepthPoint(depthMm) : null;
  const anglePt = angleDeg !== null ? calcFellingSinkAnglePoint(angleDeg) : null;
  const lwPt = lw !== null ? calcFellingHingeWidthPoint(lw) : null;
  const rwPt = rw !== null ? calcFellingHingeWidthPoint(rw) : null;
  const lhPt = lh !== null ? calcFellingHingeHeightPoint(lh) : null;
  const rhPt = rh !== null ? calcFellingHingeHeightPoint(rh) : null;

  const depthTone: StatusTone =
    depthPt === null ? 'empty' : depthPt === 20 ? 'ok' : depthPt > 0 ? 'warn' : 'zero';
  const angleTone: StatusTone =
    anglePt === null ? 'empty' : anglePt === 60 ? 'ok' : anglePt > 0 ? 'warn' : 'zero';
  const lwTone: StatusTone =
    lwPt === null ? 'empty' : lwPt === 60 ? 'ok' : lwPt > 0 ? 'warn' : 'zero';
  const rwTone: StatusTone =
    rwPt === null ? 'empty' : rwPt === 60 ? 'ok' : rwPt > 0 ? 'warn' : 'zero';
  const lhTone: StatusTone =
    lhPt === null ? 'empty' : lhPt === 60 ? 'ok' : lhPt > 0 ? 'warn' : 'zero';
  const rhTone: StatusTone =
    rhPt === null ? 'empty' : rhPt === 60 ? 'ok' : rhPt > 0 ? 'warn' : 'zero';

  // 横断面（左＝伐倒方向・受け口側、右＝追口側）
  const safeDepthPx =
    depthMm !== null ? Math.min(76, Math.max(24, (depthMm / 120) * 58)) : 46;
  const safeAngleDeg =
    angleDeg !== null ? Math.min(72, Math.max(25, angleDeg)) : 50;
  const rad = (safeAngleDeg * Math.PI) / 180;
  const notchTopY = Math.max(20, 98 - Math.tan(rad) * safeDepthPx);

  const avgH =
    lh !== null && rh !== null
      ? (lh + rh) / 2
      : lh !== null
        ? lh
        : rh !== null
          ? rh
          : 27;
  const backCutOffset = Math.min(26, Math.max(-10, (avgH / 35) * 18));
  const backCutY = 98 - backCutOffset;
  const worstHTone: StatusTone =
    lhPt !== null && rhPt !== null
      ? lhPt <= rhPt
        ? lhTone
        : rhTone
      : lhTone !== 'empty'
        ? lhTone
        : rhTone;

  // 上面プレビュー（向かって左ツル幅 vs 右ツル幅）
  const lwPx = lw !== null ? Math.min(34, Math.max(5, (lw / 35) * 20)) : 18;
  const rwPx = rw !== null ? Math.min(34, Math.max(5, (rw / 35) * 20)) : 18;

  return (
    <div className="card">
      <div className="card-title">
        <span>📐 切り株リアルタイム図解（横断面・上面）</span>
        <span className="chip">緑=最適 / 橙=減点 / 赤=0点</span>
      </div>

      <div className="felling-visual-grid">
        {/* 左：横断面プレビュー */}
        <div className="visual-box">
          <div className="visual-box-title">横断面（受け口・ツル高）</div>
          <svg viewBox="0 0 180 132" className="visual-svg" aria-label="伐倒切り株横断面図">
            {/* 地面・切り株シルエット */}
            <rect x="26" y="98" width="128" height="22" fill="#e9d8b4" stroke="#8b5a2b" strokeWidth="2" />
            <path
              d={`M 26 98 L ${26 + safeDepthPx} 98 L 26 ${notchTopY.toFixed(1)} L 26 22 L 154 22 L 154 ${backCutY.toFixed(1)} L ${26 + safeDepthPx + 24} ${backCutY.toFixed(1)}`}
              fill="#f5e6c8"
              stroke="#8b5a2b"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* 水平切り線（受口深さ） */}
            <line
              x1="26"
              y1="98"
              x2={26 + safeDepthPx}
              y2="98"
              stroke={getToneColor(depthTone)}
              strokeWidth="3.5"
            />
            {/* 斜め切り線（受口角度） */}
            <line
              x1={26 + safeDepthPx}
              y1="98"
              x2="26"
              y2={notchTopY}
              stroke={getToneColor(angleTone)}
              strokeWidth="3"
            />
            {/* 追い口線（ツル高） */}
            <line
              x1={26 + safeDepthPx + 24}
              y1={backCutY}
              x2="154"
              y2={backCutY}
              stroke={getToneColor(worstHTone)}
              strokeWidth="3.5"
            />
            {/* 方向ラベル・数値 */}
            <text x="16" y="14" fontSize="8.5" fontWeight="bold" fill="#374151">
              ◀ 倒す方向
            </text>
            <text x="52" y="114" textAnchor="middle" fontSize="9" fontWeight="bold" fill={getToneColor(depthTone)}>
              深さ {depthMm !== null ? `${depthMm}mm` : '—'}
            </text>
            <text x="46" y={Math.max(36, notchTopY + 12)} fontSize="9" fontWeight="bold" fill={getToneColor(angleTone)}>
              {angleDeg !== null ? `${angleDeg}°` : '角度—'}
            </text>
            <text x="122" y={Math.max(34, backCutY - 6)} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill={getToneColor(worstHTone)}>
              高 左{lh ?? '—'}/右{rh ?? '—'}mm
            </text>
          </svg>
        </div>

        {/* 右：上面プレビュー（向かって左・右ツル幅バランス） */}
        <div className="visual-box">
          <div className="visual-box-title">上面（向かって左／右ツル幅）</div>
          <svg viewBox="0 0 180 132" className="visual-svg" aria-label="伐倒切り株上面図">
            <text x="90" y="12" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#374151">
              ▲ 伐倒方向（受け口側）
            </text>
            {/* 切り株円盤 */}
            <circle cx="90" cy="70" r="48" fill="#e9d8b4" stroke="#8b5a2b" strokeWidth="2.5" />
            {/* 受け口側（上半分の一部） */}
            <path d="M 46 50 A 48 48 0 0 1 134 50 Z" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.5" />
            {/* ツル帯（左端lwPx、右端rwPxで台形描画） */}
            <polygon
              points={`43,${62 - lwPx / 2} 137,${62 - rwPx / 2} 137,${62 + rwPx / 2} 43,${62 + lwPx / 2}`}
              fill="#fde68a"
              stroke="#92400e"
              strokeWidth="1.5"
            />
            {/* 左ツル幅インジケータ */}
            <line
              x1="46"
              y1={62 - lwPx / 2}
              x2="46"
              y2={62 + lwPx / 2}
              stroke={getToneColor(lwTone)}
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* 右ツル幅インジケータ */}
            <line
              x1="134"
              y1={62 - rwPx / 2}
              x2="134"
              y2={62 + rwPx / 2}
              stroke={getToneColor(rwTone)}
              strokeWidth="5"
              strokeLinecap="round"
            />
            <text x="22" y="74" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill={getToneColor(lwTone)}>
              左
            </text>
            <text x="22" y="86" textAnchor="middle" fontSize="9" fontWeight="bold" fill={getToneColor(lwTone)}>
              {lw !== null ? `${lw}mm` : '—'}
            </text>
            <text x="158" y="74" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill={getToneColor(rwTone)}>
              右
            </text>
            <text x="158" y="86" textAnchor="middle" fontSize="9" fontWeight="bold" fill={getToneColor(rwTone)}>
              {rw !== null ? `${rw}mm` : '—'}
            </text>
            <text x="90" y="102" textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#4b5563">
              追口側（最適 25〜35mm）
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
};
