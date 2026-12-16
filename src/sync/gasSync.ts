import { PlayerProfile, ScoreRecord, SyncRole, TeamSyncConfig, TournamentEventConfig } from '../types/jlc';
import {
  clearEventConfigDirtyIfUnchanged,
  clearPendingSyncIds,
  clearPlayersDirtyIfUnchanged,
  getEventConfigDirtyToken,
  getPlayersDirtyToken,
  loadAllRecords,
  loadPendingSyncIds,
  loadPlayers,
  loadTournamentEventConfig,
  markPlayersDirty,
  mergeIncomingEventConfig,
  mergeIncomingPlayers,
  mergeIncomingRecords,
  saveSyncConfig,
} from '../storage/repository';

export interface SyncResult {
  ok: boolean;
  message: string;
  records?: ScoreRecord[];
  players?: PlayerProfile[];
  eventConfig?: TournamentEventConfig;
  pushedCount: number;
  pulledCount: number;
  pushedPlayersCount?: number;
  pulledPlayersCount?: number;
  legacyGasWarning?: boolean;
  writeProtected?: boolean;
  serverTime?: string;
}

/**
 * 招待リンク（URLパラメータ ?sync=...）からチーム共有設定を読み込む
 * UTF-8安全なBase64デコードを使用
 */
export function parseInviteUrlParams(): Partial<TeamSyncConfig> | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('sync');
    if (!token) return null;
    const bin = atob(token);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<TeamSyncConfig>;
    if (!parsed.gasUrl) return null;
    const role: SyncRole = parsed.role === 'viewer' ? 'viewer' : 'editor';
    const refreshRaw = typeof parsed.autoRefreshSec === 'number' ? parsed.autoRefreshSec : 30;
    return {
      gasUrl: parsed.gasUrl.trim(),
      passcode: (parsed.passcode ?? '').trim(),
      editorPasscode: role === 'viewer' ? '' : (parsed.editorPasscode ?? '').trim(),
      role,
      teamName: (parsed.teamName ?? '').trim(),
      autoSync: true,
      autoRefreshSec: [0, 15, 30, 60].includes(refreshRaw) ? refreshRaw : 30,
    };
  } catch {
    return null;
  }
}

/** 現在のURLから ?sync= パラメータを取り除いて履歴をきれいにする */
export function cleanSyncParamFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('sync')) {
      url.searchParams.delete('sync');
      window.history.replaceState({}, document.title, url.toString());
    }
  } catch {
    // 無視
  }
}

/** チームメンバーにLINE等で配るための招待URLを生成（閲覧専用 / 入力係用） */
export function buildInviteUrl(config: TeamSyncConfig, targetRole: SyncRole = 'viewer'): string {
  const autoRefreshSec =
    typeof config.autoRefreshSec === 'number' ? config.autoRefreshSec : 30;
  const payload =
    targetRole === 'viewer'
      ? {
          gasUrl: config.gasUrl.trim(),
          passcode: config.passcode.trim(),
          teamName: config.teamName.trim(),
          role: 'viewer' as const,
          autoRefreshSec,
        }
      : {
          gasUrl: config.gasUrl.trim(),
          passcode: config.passcode.trim(),
          editorPasscode: (config.editorPasscode ?? '').trim(),
          teamName: config.teamName.trim(),
          role: 'editor' as const,
          autoRefreshSec,
        };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const token = btoa(bin);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?sync=${encodeURIComponent(token)}`;
}

/**
 * Google Apps Script (GAS) Webアプリとの同期
 * ・viewer（閲覧専用）時は読み込み（GET）のみ行い、書き込み（POST）は一切行わない
 * ・editor（入力係）時は未同期分をPOST送信した上で、最新の全データをGET取得する
 * ※CORSプリフライト回避のため Content-Type: text/plain;charset=utf-8 で送信する
 */
export async function syncWithGas(
  config: TeamSyncConfig,
  pushAll = false,
  options?: { forcePushPlayers?: boolean }
): Promise<SyncResult> {
  const gasUrl = config.gasUrl.trim();
  if (!gasUrl) {
    return { ok: false, message: 'GASのウェブアプリURLが設定されていません。', pushedCount: 0, pulledCount: 0 };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, message: 'オフラインのため同期できません（端末内には保存済みです）。', pushedCount: 0, pulledCount: 0 };
  }

  const isViewer = config.role === 'viewer';

  try {
    let pushedCount = 0;
    let pushedPlayersCount = 0;
    const dirtyTokenAtStart = getPlayersDirtyToken();
    const dirtyConfigTokenAtStart = getEventConfigDirtyToken();
    const shouldPushPlayers =
      !isViewer &&
      (pushAll || Boolean(options?.forcePushPlayers) || Boolean(dirtyTokenAtStart));
    const shouldPushConfig =
      !isViewer &&
      (pushAll || Boolean(options?.forcePushPlayers) || Boolean(dirtyConfigTokenAtStart));

    if (!isViewer) {
      const allLocal = loadAllRecords(true);
      const allPlayers = loadPlayers(true);
      const pendingIds = new Set(loadPendingSyncIds());
      const toPush = pushAll
        ? allLocal
        : allLocal.filter((r) => pendingIds.has(r.id));

      if (
        toPush.length > 0 ||
        pushAll ||
        (shouldPushPlayers && allPlayers.length > 0) ||
        shouldPushConfig
      ) {
        const postRes = await fetch(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'upsertBatch',
            role: 'editor',
            passcode: config.passcode.trim(),
            editorPasscode: (config.editorPasscode ?? '').trim(),
            records: toPush,
            players: shouldPushPlayers ? allPlayers : [],
            eventConfig: shouldPushConfig ? loadTournamentEventConfig() : undefined,
          }),
        });
        if (!postRes.ok) {
          throw new Error(`送信エラー (HTTP ${postRes.status})`);
        }
        const postJson = (await postRes.json()) as { ok?: boolean; error?: string; count?: number };
        if (!postJson.ok) {
          throw new Error(postJson.error || 'スプレッドシートへの書き込みに失敗しました');
        }
        pushedCount = toPush.length;
        pushedPlayersCount = shouldPushPlayers ? allPlayers.length : 0;
        if (toPush.length > 0) {
          clearPendingSyncIds(toPush.map((r) => r.id));
        }
        if (shouldPushPlayers) {
          // 通信中に新たな選手編集が入った場合はフラグを残して次回送信する
          clearPlayersDirtyIfUnchanged(dirtyTokenAtStart);
        }
        if (shouldPushConfig) {
          clearEventConfigDirtyIfUnchanged(dirtyConfigTokenAtStart);
        }
      }
    }

    // サーバーから最新一覧を取得
    const sep = gasUrl.includes('?') ? '&' : '?';
    const editorParam = !isViewer && (config.editorPasscode ?? '').trim()
      ? `&editorPasscode=${encodeURIComponent((config.editorPasscode ?? '').trim())}`
      : '';
    const getUrl = `${gasUrl}${sep}action=list&passcode=${encodeURIComponent(config.passcode.trim())}${editorParam}`;
    const getRes = await fetch(getUrl, { method: 'GET' });
    if (!getRes.ok) {
      throw new Error(`取得エラー (HTTP ${getRes.status})`);
    }
    const getJson = (await getRes.json()) as {
      ok?: boolean;
      error?: string;
      records?: ScoreRecord[];
      players?: PlayerProfile[];
      eventConfig?: TournamentEventConfig | null;
      writeProtected?: boolean;
      serverTime?: string;
    };
    if (!getJson.ok) {
      throw new Error(getJson.error || 'スプレッドシートからの読み込みに失敗しました');
    }

    const remoteRecords = Array.isArray(getJson.records) ? getJson.records : [];
    const merged = mergeIncomingRecords(remoteRecords);
    const hasPlayersField = Array.isArray(getJson.players);
    const legacyGasWarning = !hasPlayersField;
    const remotePlayers = hasPlayersField ? getJson.players! : [];
    const activeRemotePlayersCount = remotePlayers.filter((p) => p && !p.deleted).length;
    const mergedPlayers =
      remotePlayers.length > 0 ? mergeIncomingPlayers(remotePlayers) : loadPlayers();
    const mergedEventConfig = getJson.eventConfig
      ? mergeIncomingEventConfig(getJson.eventConfig)
      : loadTournamentEventConfig();

    // サーバー側に名簿が空で、手元に未削除名簿があるのに今回未送信だった場合は次回送る
    if (
      !isViewer &&
      hasPlayersField &&
      remotePlayers.length === 0 &&
      loadPlayers(false).length > 0 &&
      !shouldPushPlayers
    ) {
      markPlayersDirty();
    }

    const writeProtected = Boolean(getJson.writeProtected);
    const updatedConfig: TeamSyncConfig = {
      ...config,
      writeProtected,
      lastSyncedAt: new Date().toISOString(),
    };
    saveSyncConfig(updatedConfig);

    const baseMessage = isViewer
      ? `最新データを取得しました（記録 ${remoteRecords.length}件・名簿 ${activeRemotePlayersCount}名）`
      : `同期完了（記録 送信${pushedCount}件/取得${remoteRecords.length}件・名簿 送信${pushedPlayersCount}名/取得${activeRemotePlayersCount}名）`;
    const message = legacyGasWarning
      ? `${baseMessage} ※GASが旧版のため選手名簿が同期されません（Code.gsを更新し新しいバージョンで再デプロイしてください）`
      : baseMessage;

    return {
      ok: true,
      message,
      records: merged,
      players: mergedPlayers,
      eventConfig: mergedEventConfig,
      pushedCount,
      pulledCount: remoteRecords.length,
      pushedPlayersCount,
      pulledPlayersCount: activeRemotePlayersCount,
      legacyGasWarning,
      writeProtected,
      serverTime: getJson.serverTime,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '通信エラーが発生しました';
    return {
      ok: false,
      message: `同期失敗: ${msg}`,
      pushedCount: 0,
      pulledCount: 0,
    };
  }
}
