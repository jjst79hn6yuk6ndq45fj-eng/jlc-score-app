import React, { useEffect, useRef, useState } from 'react';
import {
  COMPETITION_CLASSES,
  DISCIPLINE_LIST,
  PlayerProfile,
  ScoreRecord,
  SyncRole,
  TeamSyncConfig,
  TournamentEventConfig,
} from '../types/jlc';
import {
  exportRecordsToCsv,
  exportRecordsToJson,
  getEnabledDisciplinesForClass,
  isPlayerParticipating,
  mergeIncomingPlayers,
  mergeIncomingRecords,
} from '../storage/repository';
import { buildInviteUrl, syncWithGas } from '../sync/gasSync';
import {
  APP_VERSION,
  IS_PRACTICE,
  IS_TOURNAMENT,
  RULE_EDITION,
} from '../config/appVariant';
import { QrPosterModal } from './QrPosterModal';

interface SettingsViewProps {
  records: ScoreRecord[];
  players: PlayerProfile[];
  editMode: boolean;
  isViewerOnly: boolean;
  pendingSyncCount: number;
  syncConfig: TeamSyncConfig;
  eventConfig?: TournamentEventConfig;
  onUpdateSyncConfig: (cfg: TeamSyncConfig) => void;
  onRecordsReplaced: (records: ScoreRecord[]) => void;
  onPlayersReplaced: (players: PlayerProfile[]) => void;
  onEventConfigReplaced?: (cfg: TournamentEventConfig) => void;
  onOpenNewPlayer: () => void;
  onOpenEntrySelect: () => void;
  onOpenDisciplinesConfig?: () => void;
  onEditPlayer: (player: PlayerProfile) => void;
  onDeletePlayer: (id: string) => void;
  onMovePlayerOrder: (id: string, direction: -1 | 1) => void;
  onTogglePlayerParticipating: (id: string, participating: boolean) => void;
  onReopenGuide?: () => void;
}

/** 選手名簿管理、チーム共有（Googleスプレッドシート/GAS連携）、CSV・JSON入出力、公式採点ルール早見表 */
export const SettingsView: React.FC<SettingsViewProps> = ({
  records,
  players,
  editMode,
  isViewerOnly,
  pendingSyncCount,
  syncConfig,
  eventConfig,
  onUpdateSyncConfig,
  onRecordsReplaced,
  onPlayersReplaced,
  onEventConfigReplaced,
  onOpenNewPlayer,
  onOpenEntrySelect,
  onOpenDisciplinesConfig,
  onEditPlayer,
  onDeletePlayer,
  onMovePlayerOrder,
  onTogglePlayerParticipating,
  onReopenGuide,
}) => {
  const [draftConfig, setDraftConfig] = useState<TeamSyncConfig>(syncConfig);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [statusLevel, setStatusLevel] = useState<'success' | 'warning' | 'danger'>('success');
  const [backupMsg, setBackupMsg] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftConfig(syncConfig);
  }, [syncConfig]);

  const handleSaveAndSync = async (pushAll = false) => {
    onUpdateSyncConfig(draftConfig);
    if (!draftConfig.gasUrl.trim()) {
      setStatusLevel('warning');
      setStatusMsg('設定を保存しました（URLが空のため端末内保存のみ有効です）。');
      return;
    }
    setBusy(true);
    setStatusLevel('success');
    setStatusMsg(
      isViewerOnly
        ? '最新データを取得しています...'
        : 'Googleスプレッドシートと同期しています...'
    );
    const res = await syncWithGas(draftConfig, isViewerOnly ? false : pushAll, {
      forcePushPlayers: !isViewerOnly,
    });
    setBusy(false);
    setStatusLevel(!res.ok ? 'danger' : res.legacyGasWarning ? 'warning' : 'success');
    setStatusMsg(res.message);
    if (res.ok && res.records) {
      onRecordsReplaced(res.records);
      if (res.players) onPlayersReplaced(res.players);
      if (res.eventConfig && onEventConfigReplaced) {
        onEventConfigReplaced(res.eventConfig);
      }
      setDraftConfig((prev) => ({
        ...prev,
        writeProtected: res.writeProtected,
        lastSyncedAt: new Date().toISOString(),
      }));
    }
  };

  const handleCopyInvite = async (targetRole: SyncRole) => {
    if (!draftConfig.gasUrl.trim()) {
      setStatusLevel('warning');
      setStatusMsg('先にGASのウェブアプリURLを入力してください。');
      return;
    }
    onUpdateSyncConfig(draftConfig);
    const url = buildInviteUrl(draftConfig, targetRole);
    const msg =
      targetRole === 'viewer'
        ? '👁 閲覧専用リンクをコピーしました。選手・関係者・観客のLINE等へ安心して共有できます（編集・保存はできません）。'
        : '✏️ 入力係用リンクをコピーしました。※書き込み権限が含まれるため、審判・記録係にのみお送りください。';
    try {
      await navigator.clipboard.writeText(url);
      setStatusLevel('success');
      setStatusMsg(msg);
    } catch {
      window.prompt(
        targetRole === 'viewer'
          ? '以下の「閲覧専用リンク」をコピーしてください'
          : '以下の「入力係用リンク」をコピーしてください（審判・記録係限定）',
        url
      );
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg(`「${filename}」を機器の「ダウンロード」フォルダに保存しました。`);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as
        | { records?: ScoreRecord[]; players?: PlayerProfile[] }
        | ScoreRecord[];
      const arr = Array.isArray(parsed) ? parsed : parsed.records ?? [];
      const merged = mergeIncomingRecords(arr);
      onRecordsReplaced(merged);
      if (!Array.isArray(parsed) && Array.isArray(parsed.players)) {
        onPlayersReplaced(mergeIncomingPlayers(parsed.players));
      }
      setBackupMsg(`${arr.length}件のバックアップデータを取り込みました。`);
    } catch {
      setBackupMsg('JSONファイルの読み込みに失敗しました。');
    } finally {
      e.target.value = '';
    }
  };

  const refreshSec =
    typeof draftConfig.autoRefreshSec === 'number' ? draftConfig.autoRefreshSec : 30;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 大会用・閲覧専用モードのシンプル接続カード */}
      {IS_TOURNAMENT && isViewerOnly && (
        <div className="card">
          <div className="card-title">
            <span>👁 閲覧専用モードで接続中</span>
            <span className="role-chip viewer">閲覧のみ</span>
          </div>

          <div className="alert alert-info" style={{ marginBottom: 12 }}>
            <div>
              <strong>チーム・大会：</strong>
              {syncConfig.teamName || 'NTC大会ライブ'}
              <br />
              <strong>権限：</strong>
              閲覧専用（データの入力・変更・スプレッドシート送信はロックされています）
              <br />
              <strong>最終更新：</strong>
              {syncConfig.lastSyncedAt
                ? new Date(syncConfig.lastSyncedAt).toLocaleString('ja-JP')
                : '未取得'}
            </div>
          </div>

          <div className="field-grid-1" style={{ marginBottom: 12 }}>
            <label className="field">
              <span className="field-label">自動更新の間隔</span>
              <select
                className="select"
                value={refreshSec}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  const next = { ...draftConfig, autoRefreshSec: sec };
                  setDraftConfig(next);
                  onUpdateSyncConfig(next);
                }}
              >
                <option value={15}>15秒ごと（大会ライブ向け）</option>
                <option value={30}>30秒ごと（標準）</option>
                <option value={60}>60秒ごと（省電力）</option>
                <option value={0}>手動更新のみ</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={busy || !draftConfig.gasUrl.trim()}
            onClick={() => handleSaveAndSync(false)}
          >
            {busy ? '取得中...' : '🔄 今すぐ最新データを取得'}
          </button>

          {statusMsg && (
            <div className={`alert alert-${statusLevel}`} style={{ marginTop: 10 }}>
              {statusMsg}
            </div>
          )}

          <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            ※ 記録係へ切り替える場合は、管理者から受け取った「入力係用リンク」を開いてください。
          </p>
        </div>
      )}

      {/* 選手名簿（閲覧専用では非表示） */}
      {!isViewerOnly && (
        <div className="card">
          <div className="card-title">
            <span>
              {IS_TOURNAMENT
                ? `👥 メンバー名簿（出場 ${players.filter((p) => isPlayerParticipating(p)).length}名 / 全 ${players.length}名）`
                : `👥 選手名簿（登録数 ${players.length}名）`}
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {IS_TOURNAMENT && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenEntrySelect}>
                  ✔ 出場選択
                </button>
              )}
              <button type="button" className="btn btn-forest btn-sm" onClick={onOpenNewPlayer}>
                ＋ メンバー追加
              </button>
            </div>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: 'var(--text-sub)' }}>
            {IS_TOURNAMENT
              ? 'チーム全員をあらかじめ登録し、「☑ 出場 / ☐ 待機」または「✔ 出場選択」で今回の出場選手だけを選べます。'
              : 'ここに登録した選手だけが採点画面のプルダウンから選べます（クラスやグループも自動で引き継がれます）。'}
          </p>

          {players.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 14, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              まだ選手が登録されていません。「＋ メンバー追加」から登録してください。
            </div>
          ) : (
            <div className="penalty-list">
              {players.map((p, idx) => {
                const active = isPlayerParticipating(p);
                return (
                  <div
                    key={p.id}
                    className={`penalty-row roster-row ${IS_TOURNAMENT && !active ? 'roster-waiting' : ''}`}
                  >
                    <div className="penalty-info">
                      <div className="penalty-title">
                        {p.startOrder ? (
                          <span className="start-order-tag">#{p.startOrder}</span>
                        ) : null}
                        {p.name}
                      </div>
                      <div className="penalty-meta">
                        <span className="chip">{p.competitionClass}</span>
                        <span className="chip">グループ{p.chainsawGroup}</span>
                        {p.note && <span className="penalty-note">{p.note}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                      {IS_TOURNAMENT && (
                        <>
                          <button
                            type="button"
                            className={`entry-toggle-btn ${active ? 'on' : 'off'}`}
                            onClick={() => onTogglePlayerParticipating(p.id, !active)}
                            title="今回の大会への出場／待機を切替"
                          >
                            {active ? '☑ 出場' : '☐ 待機'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ minWidth: 34, padding: '4px 6px' }}
                            disabled={idx === 0}
                            title="出走順を1つ前へ"
                            onClick={() => onMovePlayerOrder(p.id, -1)}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ minWidth: 34, padding: '4px 6px' }}
                            disabled={idx === players.length - 1}
                            title="出走順を1つ後へ"
                            onClick={() => onMovePlayerOrder(p.id, 1)}
                          >
                            ▼
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onEditPlayer(p)}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        disabled={!editMode}
                        onClick={() => {
                          if (window.confirm(`選手「${p.name}」を名簿から削除しますか？（過去の記録自体は残ります）`)) {
                            onDeletePlayer(p.id);
                          }
                        }}
                      >
                        削除
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* クラス別 実施競技設定カード（大会用・入力係のみ） */}
      {IS_TOURNAMENT && !isViewerOnly && eventConfig && onOpenDisciplinesConfig && (
        <div className="card">
          <div className="card-title">
            <span>🎯 クラス別 実施競技の設定</span>
            <button
              type="button"
              className="btn btn-forest btn-sm"
              onClick={onOpenDisciplinesConfig}
            >
              ⚙ 競技を変更する
            </button>
          </div>
          <p style={{ margin: '0 0 8px', fontSize: '0.78rem', color: 'var(--text-sub)' }}>
            3競技だけの大会や、プロ・ジュニア・レディースで実施種目が違う場合に使います。
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {COMPETITION_CLASSES.map((cls) => {
              const ids = getEnabledDisciplinesForClass(eventConfig, cls);
              const names = DISCIPLINE_LIST.filter((d) => ids.includes(d.id))
                .map((d) => d.shortName)
                .join('・');
              return (
                <div
                  key={cls}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'var(--bg-soft)',
                    fontSize: '0.8rem',
                  }}
                >
                  <strong>{cls}</strong>
                  <span style={{ color: 'var(--forest-800)', fontWeight: 700, textAlign: 'right' }}>
                    {ids.length}種目（{names}）
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* チーム共有設定カード（大会用・入力係のみ表示。練習用では完全非表示） */}
      {IS_TOURNAMENT && !isViewerOnly && (
        <div className="card">
          <div className="card-title">
            <span>☁ チーム共有・権限設定（NTCスプレッドシート連携）</span>
            {pendingSyncCount > 0 && (
              <span className="chip chip-orange">未送信 {pendingSyncCount}件</span>
            )}
          </div>

          <div className="alert alert-info" style={{ marginBottom: 12, fontWeight: 600 }}>
            <div>
              同じスプレッドシートに接続した上で、<strong>「閲覧専用リンク（選手・観客用）」</strong>と
              <strong>「入力係用リンク（審判・記録係のみ）」</strong>を配り分けられます。
            </div>
          </div>

          {draftConfig.gasUrl.trim() && draftConfig.lastSyncedAt && (
            <div
              className={`alert ${draftConfig.writeProtected ? 'alert-success' : 'alert-warning'}`}
              style={{ marginBottom: 12, fontSize: '0.8rem' }}
            >
              {draftConfig.writeProtected
                ? '🔒 GAS側書き込みロック有効（閲覧専用リンクからの書き込みはサーバー側で遮断されます）'
                : '⚠ GAS側の書き込み合言葉（EDITOR_PASSCODE）が未設定です。本番大会では gas/Code.gs の EDITOR_PASSCODE 設定をおすすめします。'}
            </div>
          )}

          <div className="field-grid-1">
            <label className="field">
              <span className="field-label">チーム・大会名（表示用）</span>
              <input
                type="text"
                className="input"
                placeholder="例: NTC / 第○回 JLC九州予選"
                value={draftConfig.teamName}
                onChange={(e) => setDraftConfig({ ...draftConfig, teamName: e.target.value })}
              />
            </label>

            <label className="field">
              <span className="field-label">GAS ウェブアプリ URL</span>
              <input
                type="url"
                className="input"
                placeholder="https://script.google.com/macros/s/xxxxx/exec"
                value={draftConfig.gasUrl}
                onChange={(e) => setDraftConfig({ ...draftConfig, gasUrl: e.target.value })}
              />
            </label>

            <div className="field-grid stack-mobile">
              <label className="field">
                <span className="field-label">閲覧用合言葉（任意・GAS VIEWER_PASSCODE）</span>
                <input
                  type="text"
                  className="input"
                  placeholder="設定しない場合は空欄"
                  value={draftConfig.passcode}
                  onChange={(e) => setDraftConfig({ ...draftConfig, passcode: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-label">入力係用合言葉（推奨・GAS EDITOR_PASSCODE）</span>
                <input
                  type="text"
                  className="input"
                  placeholder="例: ntc-judge-2026"
                  value={draftConfig.editorPasscode ?? ''}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, editorPasscode: e.target.value })
                  }
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">大会ライブ自動更新の間隔</span>
              <select
                className="select"
                value={refreshSec}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, autoRefreshSec: Number(e.target.value) })
                }
              >
                <option value={15}>15秒ごと（リアルタイム重視）</option>
                <option value={30}>30秒ごと（標準）</option>
                <option value={60}>60秒ごと（省電力）</option>
                <option value={0}>手動更新のみ</option>
              </select>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.9rem' }}>
              <input
                type="checkbox"
                checked={draftConfig.autoSync}
                onChange={(e) => setDraftConfig({ ...draftConfig, autoSync: e.target.checked })}
                style={{ width: 20, height: 20 }}
              />
              記録の保存時に自動でクラウド同期する（オフライン時はあとで同期）
            </label>
          </div>

          <div className="field-grid-1" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => handleSaveAndSync(false)}
            >
              {busy ? '同期中...' : '設定保存 ＆ 今すぐ同期'}
            </button>

            <div className="field-grid stack-mobile">
              <button
                type="button"
                className="btn btn-forest"
                disabled={busy || !draftConfig.gasUrl.trim()}
                onClick={() => handleCopyInvite('viewer')}
              >
                👁 閲覧専用リンクをコピー（選手・観客用）
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy || !draftConfig.gasUrl.trim()}
                onClick={() => handleCopyInvite('editor')}
              >
                ✏️ 入力係用リンクをコピー（審判・記録係のみ）
              </button>
            </div>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy || !draftConfig.gasUrl.trim()}
              onClick={() => {
                onUpdateSyncConfig(draftConfig);
                setQrOpen(true);
              }}
            >
              📱 閲覧専用QRを表示・印刷（会場掲示用）
            </button>
          </div>

          {draftConfig.gasUrl.trim() && (
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-sub)' }}>
                最終同期: {draftConfig.lastSyncedAt ? new Date(draftConfig.lastSyncedAt).toLocaleString('ja-JP') : '未同期'}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busy}
                onClick={() => handleSaveAndSync(true)}
              >
                端末の全記録・名簿をシートへ再送信
              </button>
            </div>
          )}

          {statusMsg && (
            <div className={`alert alert-${statusLevel}`} style={{ marginTop: 10 }}>
              {statusMsg}
            </div>
          )}
        </div>
      )}

      {/* バックアップ・Excel出力（閲覧専用では非表示） */}
      {!isViewerOnly && (
        <div className="card">
          <div className="card-title">
            <span>💾 データ出力・バックアップ（{records.length}件）</span>
          </div>

          {IS_PRACTICE && (
            <div className="alert alert-info" style={{ marginBottom: 10, fontSize: '0.8rem', fontWeight: 600 }}>
              <div>
                <strong>📱 データの保存先について</strong>
                <br />
                練習用の記録は<strong>それぞれの携帯（アプリ／ブラウザの中）だけ</strong>に保存され、外部や大会シートへは送信されません。
                <br />
                ※ 毎回同じ<strong>「ホーム画面のアイコン」</strong>から開いてください（LINE内ブラウザとは保存先が別になります）。機種変更や履歴の全消去をする前には下のバックアップ保存をおすすめします。
              </div>
            </div>
          )}

          {backupMsg && (
            <div className="alert alert-success" style={{ marginBottom: 10 }}>
              {backupMsg}
            </div>
          )}

          <div className="field-grid stack-mobile">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                downloadFile(
                  exportRecordsToCsv(records),
                  `JLC記録_${new Date().toISOString().slice(0, 10)}.csv`,
                  'text/csv;charset=utf-8'
                )
              }
            >
              📄 Excel用CSVを保存
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                downloadFile(
                  exportRecordsToJson(records, players),
                  `JLCバックアップ_${new Date().toISOString().slice(0, 10)}.json`,
                  'application/json'
                )
              }
            >
              📦 JSONバックアップ保存
            </button>
          </div>

          <div style={{ marginTop: 10 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportJson}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              📥 JSONバックアップから復元・結合
            </button>
          </div>

          <div
            style={{
              marginTop: 10,
              padding: '8px 10px',
              background: 'var(--bg-soft)',
              borderRadius: 8,
              fontSize: '0.78rem',
              color: 'var(--text-sub)',
              lineHeight: 1.5,
            }}
          >
            <strong>📁 保存される場所（目安）</strong>
            <br />
            ・<strong>iPhone：</strong>「ファイル」アプリ →「ダウンロード」フォルダ
            <br />
            ・<strong>Android：</strong>「Files（ファイル）」アプリ →「ダウンロード」フォルダ
            <br />
            ・<strong>パソコン：</strong>「ダウンロード」フォルダ
            <br />
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              ※ CSVはExcelで文字化けせず開ける表データ、JSONはアプリへの復元・機種変更用です。
            </span>
          </div>
        </div>
      )}

      {/* 公式採点ルール早見表 */}
      <div className="card">
        <div className="card-title">📖 JLC公式採点基準 早見表（2024スコアシート準拠）</div>
        <div style={{ fontSize: '0.84rem', color: 'var(--text-sub)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>
            <strong>1. 伐倒競技（簡易方式・最高660点）</strong>
            <br />
            タイム：3分以内=60点（超過1秒毎に-1点、5分以上で全体0点）／ずれ：0cm=400点（1cm毎に-1点）／受口深さ（水平切り）：70〜120mm=20点／受口角度：45〜55°=60点／ツル幅：25〜35mm=60点／ツル高：20〜35mm=60点
          </div>
          <div>
            <strong>2. ソーチェン着脱</strong>
            <br />
            Gr.1（2本ネジ）：18.1〜18.5秒=100点（0.5秒早毎+2点、遅毎-1点）／Gr.2：12.6〜12.9秒=100点（0.4秒毎）／3分以上または後続輪切りで部品脱落時は0点
          </div>
          <div>
            <strong>3. 丸太合わせ輪切り</strong>
            <br />
            タイム：Gr.1は25秒=55点、Gr.2は22秒=55点（1秒毎±1点）／角度（4箇所最低）：88.75〜91.24°=30点×2本／段差：0〜1mm=45点×2本
          </div>
          <div>
            <strong>4. 接地丸太輪切り</strong>
            <br />
            タイム：合わせ輪切りと同じ／角度（3箇所最低）：88.75〜91.24°=20点×2本／伐り残し：0mm=80点（1mm毎-2点）×2本／敷板傷は該当丸太0点
          </div>
          <div>
            <strong>5. 枝払い競技</strong>
            <br />
            完走基礎点200点 ＋ 時間（30.0〜30.4秒=200点、0.5秒毎±2点）／枝残し5mm以上(-20)・傷深さ5mm以上(-20)・長さ35cm以上(-40)・未切断(-30)
          </div>
        </div>
      </div>

      {/* このアプリについて・免責事項・プライバシー */}
      <div id="app-about-card" className="card">
        <div className="card-title">ℹ️ このアプリについて・免責事項・プライバシー</div>
        <div className="about-section-block">
          <div className="about-section-item">
            <strong>■ アプリ情報</strong>
            <br />
            種別：
            {IS_PRACTICE
              ? 'JLC練習アプリ（非公式・個人練習支援）'
              : 'NTC大会ライブ（非公式・大会運営補助）'}
            <br />
            バージョン：v{APP_VERSION}（{RULE_EDITION}）
          </div>

          <div className="about-section-item">
            <strong>■ 非公式ツール・免責事項</strong>
            <br />
            本アプリは日本伐木チャンピオンシップ（JLC）の非公式支援ツールです。採点結果は練習・運営補助のための参考値であり、公式大会の採点結果・失格判定・最新のルール改定への対応を保証するものではありません。最終判断は必ず最新の公式ルールブックおよび公式審判の判定に従ってください。
          </div>

          <div className="about-section-item">
            <strong>■ プライバシー（データの取り扱い）</strong>
            <br />
            {IS_PRACTICE
              ? '入力された氏名・スコア・メモはすべてお使いのスマホ・パソコン内（ブラウザの保存領域）だけに保存されます。開発者や外部サーバーへ送信・収集されることは一切なく、アクセス解析や広告トラッキングも行いません。'
              : '共有設定を行った場合のみ、利用者が指定したGoogleスプレッドシート（GAS）と同期されます。開発者側のサーバーにデータが保存されることはありません。'}
          </div>

          <div className="about-section-item">
            <strong>■ データ消失について</strong>
            <br />
            ブラウザの履歴・キャッシュ消去、端末故障、機種変更等によるデータ消失について開発者は責任を負いません。大切な記録は「JSONバックアップ保存」または「Excel用CSVを保存」で定期的に保管してください。
          </div>

          {IS_PRACTICE && onReopenGuide && (
            <div style={{ paddingTop: 2 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onReopenGuide}
              >
                📖 はじめての3ステップガイドを再表示
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 会場掲示用 閲覧専用QRコードポスターモーダル */}
      {IS_TOURNAMENT && !isViewerOnly && (
        <QrPosterModal
          open={qrOpen}
          viewerUrl={
            draftConfig.gasUrl.trim() ? buildInviteUrl(draftConfig, 'viewer') : ''
          }
          teamName={draftConfig.teamName.trim()}
          onClose={() => setQrOpen(false)}
        />
      )}
    </div>
  );
};
