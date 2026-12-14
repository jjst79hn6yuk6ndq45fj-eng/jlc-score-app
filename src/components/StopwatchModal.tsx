import React, { useEffect, useRef, useState } from 'react';
import { DisciplineId } from '../types/jlc';
import { formatMinutesSeconds } from '../scoring/calculate';

interface StopwatchModalProps {
  open: boolean;
  discipline: DisciplineId;
  onClose: () => void;
  onApplyTime1: (sec: number) => void;
  onApplyTime2: (sec: number) => void;
}

type TimerZone = 'normal' | 'warn' | 'urgent' | 'over';

function triggerVibrate(pattern: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // 非対応ブラウザでは無視
  }
}

/** 現場でタイム計測して「タイム(1)」「タイム(2)」にワンタップ反映できる内蔵ストップウォッチ（色＆バイブ警告付き） */
export const StopwatchModal: React.FC<StopwatchModalProps> = ({
  open,
  discipline,
  onClose,
  onApplyTime1,
  onApplyTime2,
}) => {
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [vibrateOn, setVibrateOn] = useState(true);
  const startRef = useRef<number | null>(null);
  const baseMsRef = useRef<number>(0);
  const lastZoneRef = useRef<TimerZone>('normal');

  useEffect(() => {
    if (!running) return;
    startRef.current = performance.now();
    let rafId = 0;
    const tick = () => {
      if (startRef.current !== null) {
        setElapsedMs(baseMsRef.current + (performance.now() - startRef.current));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [running]);

  const secRounded = Math.round((elapsedMs / 1000) * 10) / 10;

  let zone: TimerZone = 'normal';
  let statusBanner = '';
  if (discipline === 'felling') {
    if (secRounded >= 300) {
      zone = 'over';
      statusBanner = '🚨 5分00秒超過：0点ライン到達！';
    } else if (secRounded >= 270) {
      zone = 'urgent';
      const rem = Math.max(0, 300 - secRounded).toFixed(1);
      statusBanner = `⚠ 4分30秒経過！ 5分まであと ${rem}秒`;
    } else if (secRounded >= 180) {
      zone = 'warn';
      const over = Math.floor(secRounded - 180);
      statusBanner = `⏱ 3分経過（減点開始 -${over}点）／ 5分まであと ${Math.ceil(300 - secRounded)}秒`;
    } else {
      const rem3 = Math.max(0, 180 - secRounded);
      statusBanner = `満点リミット（3分00秒）まであと ${formatMinutesSeconds(rem3, 1)}`;
    }
  } else if (discipline === 'chainFitting') {
    if (secRounded >= 180) {
      zone = 'over';
      statusBanner = '🚨 3分00秒到達：3種目0点ライン！';
    } else if (secRounded >= 150) {
      zone = 'urgent';
      statusBanner = `⚠ 3分まであと ${(180 - secRounded).toFixed(1)}秒`;
    }
  }

  // 警告ゾーン境界をまたいだ瞬間に1度だけバイブレーション通知
  useEffect(() => {
    if (!running) {
      lastZoneRef.current = zone;
      return;
    }
    if (zone !== lastZoneRef.current) {
      if (zone === 'warn') triggerVibrate(160, vibrateOn);
      else if (zone === 'urgent') triggerVibrate([180, 90, 180], vibrateOn);
      else if (zone === 'over') triggerVibrate([450, 120, 450], vibrateOn);
      lastZoneRef.current = zone;
    }
  }, [zone, running, vibrateOn]);

  if (!open) return null;

  const toggle = () => {
    if (running) {
      if (startRef.current !== null) {
        baseMsRef.current += performance.now() - startRef.current;
        setElapsedMs(baseMsRef.current);
      }
      setRunning(false);
    } else {
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    baseMsRef.current = 0;
    startRef.current = null;
    lastZoneRef.current = 'normal';
    setElapsedMs(0);
  };

  const displayZoneClass =
    zone === 'over'
      ? 'sw-over'
      : zone === 'urgent'
        ? 'sw-urgent'
        : zone === 'warn'
          ? 'sw-warn'
          : '';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ストップウォッチ">
      <div className="modal-card">
        <div className="card-title" style={{ marginBottom: 4 }}>
          <span>⏱ 計測ストップウォッチ</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className={`btn btn-sm ${vibrateOn ? 'btn-forest' : 'btn-outline'}`}
              style={{ minHeight: 30, fontSize: '0.72rem', padding: '2px 8px' }}
              onClick={() => setVibrateOn((v) => !v)}
            >
              {vibrateOn ? '📳 振動ON' : '振動OFF'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
              閉じる
            </button>
          </div>
        </div>
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-sub)' }}>
          計測後に「タイム(1)」または「タイム(2)」へそのまま転記できます（0.1秒単位）。
        </p>

        <div
          className={`stopwatch-display ${displayZoneClass}`}
          style={secRounded >= 60 ? { fontSize: '1.9rem' } : undefined}
        >
          {secRounded >= 60
            ? `${formatMinutesSeconds(secRounded, 1)} (${secRounded.toFixed(1)}秒)`
            : `${secRounded.toFixed(1)} 秒`}
        </div>

        {statusBanner && (
          <div
            className={`alert ${
              zone === 'over' || zone === 'urgent'
                ? 'alert-danger'
                : zone === 'warn'
                  ? 'alert-warning'
                  : 'alert-info'
            }`}
            style={{ marginBottom: 10, fontSize: '0.8rem', padding: '7px 10px' }}
          >
            {statusBanner}
          </div>
        )}

        <div className="field-grid" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className={`btn ${running ? 'btn-danger-outline' : 'btn-primary'}`}
            onClick={toggle}
          >
            {running ? '⏹ ストップ' : '▶ スタート'}
          </button>
          <button type="button" className="btn btn-outline" onClick={reset} disabled={running}>
            リセット
          </button>
        </div>

        <div className="field-grid">
          <button
            type="button"
            className="btn btn-forest btn-sm"
            disabled={running || secRounded <= 0}
            onClick={() => {
              onApplyTime1(secRounded);
              onClose();
            }}
          >
            タイム(1)へ反映
          </button>
          <button
            type="button"
            className="btn btn-forest btn-sm"
            disabled={running || secRounded <= 0}
            onClick={() => {
              onApplyTime2(secRounded);
              onClose();
            }}
          >
            タイム(2)へ反映
          </button>
        </div>
      </div>
    </div>
  );
};
