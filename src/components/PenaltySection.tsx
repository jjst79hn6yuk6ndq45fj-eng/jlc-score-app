import React, { useState } from 'react';
import { DisciplineId, PenaltyDefinition } from '../types/jlc';
import { getSafetyPenalties } from '../scoring/penalties';

interface PenaltyListProps {
  defs: PenaltyDefinition[];
  values: Record<string, number>;
  onChange: (id: string, count: number) => void;
}

const PenaltyItems: React.FC<PenaltyListProps> = ({ defs, values, onChange }) => {
  return (
    <div className="penalty-list">
      {defs.map((def) => {
        const count = values[def.id] ?? 0;
        const active = count > 0;

        return (
          <div key={def.id} className={`penalty-row ${active ? 'triggered' : ''}`}>
            <div className="penalty-info">
              <div className="penalty-title">
                {def.no}. {def.label}
              </div>
              <div className="penalty-meta">
                <span className="penalty-pts">
                  {def.points > 0
                    ? `-${def.points}点${def.inputType === 'count' ? ' / 回' : ''}`
                    : def.specialEffect === 'noStartWarning'
                      ? '開始不可警告'
                      : '特別ルール(0点)'}
                </span>
                {active && def.points > 0 && def.inputType === 'count' && (
                  <span className="chip chip-red">小計 -{def.points * count}点</span>
                )}
                {def.note && <span className="penalty-note">{def.note}</span>}
              </div>
            </div>

            {def.inputType === 'toggle' ? (
              <button
                type="button"
                className={`toggle-pill ${active ? 'on' : ''}`}
                onClick={() => onChange(def.id, active ? 0 : 1)}
                aria-pressed={active}
              >
                {active ? '違反あり' : 'なし'}
              </button>
            ) : (
              <div className="counter-box">
                <button
                  type="button"
                  className="counter-btn"
                  aria-label={`${def.label} を減らす`}
                  onClick={() => onChange(def.id, Math.max(0, count - 1))}
                  disabled={count <= 0}
                >
                  −
                </button>
                <span className="counter-val">{count}</span>
                <button
                  type="button"
                  className="counter-btn"
                  aria-label={`${def.label} を増やす`}
                  onClick={() =>
                    onChange(
                      def.id,
                      def.maxCount !== undefined ? Math.min(def.maxCount, count + 1) : count + 1
                    )
                  }
                  disabled={def.maxCount !== undefined && count >= def.maxCount}
                >
                  ＋
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

interface PenaltySectionProps {
  discipline: DisciplineId;
  eventTitle?: string;
  eventDefs: PenaltyDefinition[];
  eventValues: Record<string, number>;
  safetyValues: Record<string, number>;
  eventPenaltyTotal: number;
  safetyPenaltyTotal: number;
  disabled?: boolean;
  onChangeEvent: (id: string, count: number) => void;
  onChangeSafety: (id: string, count: number) => void;
  defaultOpenEvent?: boolean;
}

/** 競技固有ペナルティ＋折りたたみ式「一般安全ルール」ペナルティ入力欄（閲覧中でも開閉は可能） */
export const PenaltySection: React.FC<PenaltySectionProps> = ({
  discipline,
  eventTitle = '競技のペナルティー項目',
  eventDefs,
  eventValues,
  safetyValues,
  eventPenaltyTotal,
  safetyPenaltyTotal,
  disabled = false,
  onChangeEvent,
  onChangeSafety,
  defaultOpenEvent = true,
}) => {
  const [openEvent, setOpenEvent] = useState(defaultOpenEvent);
  const [openSafety, setOpenSafety] = useState(false);

  const safetyDefs = getSafetyPenalties(discipline);
  const activeEventCount = eventDefs.filter((d) => (eventValues[d.id] ?? 0) > 0).length;
  const activeSafetyCount = safetyDefs.filter((d) => (safetyValues[d.id] ?? 0) > 0).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="card">
        <button
          type="button"
          className="accordion-header"
          onClick={() => setOpenEvent((v) => !v)}
          aria-expanded={openEvent}
        >
          <span>
            ⚠ {eventTitle}
            {activeEventCount > 0 && (
              <span className="chip chip-red" style={{ marginLeft: 8 }}>
                {activeEventCount}件 (-{eventPenaltyTotal}点)
              </span>
            )}
          </span>
          <span>{openEvent ? '▲ 閉じる' : '▼ 開く'}</span>
        </button>

        {openEvent && (
          <fieldset className="locked-fieldset" disabled={disabled} style={{ marginTop: 10 }}>
            <PenaltyItems defs={eventDefs} values={eventValues} onChange={onChangeEvent} />
          </fieldset>
        )}
      </div>

      <div className="card">
        <button
          type="button"
          className="accordion-header"
          onClick={() => setOpenSafety((v) => !v)}
          aria-expanded={openSafety}
        >
          <span>
            🦺 一般安全ルールのペナルティー（共通10項目）
            {activeSafetyCount > 0 && (
              <span className="chip chip-red" style={{ marginLeft: 8 }}>
                {activeSafetyCount}件 (-{safetyPenaltyTotal}点)
              </span>
            )}
          </span>
          <span>{openSafety ? '▲ 閉じる' : '▼ 開く'}</span>
        </button>

        {openSafety && (
          <fieldset className="locked-fieldset" disabled={disabled} style={{ marginTop: 10 }}>
            <PenaltyItems defs={safetyDefs} values={safetyValues} onChange={onChangeSafety} />
          </fieldset>
        )}
      </div>
    </div>
  );
};
