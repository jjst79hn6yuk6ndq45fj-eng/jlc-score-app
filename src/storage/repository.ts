import {
  ALL_DISCIPLINE_IDS,
  COMPETITION_CLASSES,
  CompetitionClass,
  DISCIPLINE_LIST,
  DisciplineId,
  PlayerProfile,
  ScoreRecord,
  SyncRole,
  TeamSyncConfig,
  TournamentEventConfig,
} from '../types/jlc';
import { CombinedSummaryResult } from '../scoring/calculate';
import { STORAGE_PREFIX } from '../config/appVariant';

const RECORDS_KEY = `${STORAGE_PREFIX}jlc_score_records_v1`;
const PLAYERS_KEY = `${STORAGE_PREFIX}jlc_players_v1`;
const EDIT_MODE_KEY = `${STORAGE_PREFIX}jlc_edit_mode_enabled_v1`;
const PENDING_QUEUE_KEY = `${STORAGE_PREFIX}jlc_pending_sync_ids_v1`;
const PENDING_PLAYERS_KEY = `${STORAGE_PREFIX}jlc_players_dirty_v1`;
const SYNC_CONFIG_KEY = `${STORAGE_PREFIX}jlc_team_sync_config_v1`;
const LAST_PROFILE_KEY = `${STORAGE_PREFIX}jlc_last_profile_v1`;
const GUIDE_DISMISSED_KEY = `${STORAGE_PREFIX}jlc_guide_dismissed_v1`;
const EVENT_CONFIG_KEY = `${STORAGE_PREFIX}jlc_event_config_v1`;
const PENDING_EVENT_CONFIG_KEY = `${STORAGE_PREFIX}jlc_event_config_dirty_v1`;

export interface LastProfile {
  playerName: string;
  competitionClass: ScoreRecord['competitionClass'];
  eventName: string;
  chainsawGroup: 1 | 2;
}

/** 一意なID生成 */
export function generateRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** 今日の日付（ローカルタイム YYYY-MM-DD） */
export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 保存済み記録の読み込み（削除フラグ付きも含めて取得可能） */
export function loadAllRecords(includeDeleted = false): ScoreRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScoreRecord[];
    if (!Array.isArray(parsed)) return [];
    return includeDeleted ? parsed : parsed.filter((r) => !r.deleted);
  } catch {
    return [];
  }
}

export function saveAllRecords(records: ScoreRecord[]): void {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

/** 記録の追加・更新（同じIDがあれば上書き） */
export function upsertLocalRecord(record: ScoreRecord): ScoreRecord[] {
  const all = loadAllRecords(true);
  const idx = all.findIndex((r) => r.id === record.id);
  const next = [...all];
  if (idx >= 0) next[idx] = record;
  else next.unshift(record);
  saveAllRecords(next);
  markPendingSync(record.id);
  return next.filter((r) => !r.deleted);
}

/** 論理削除（クラウド同期時に他端末へ削除を伝えるため tombstone を残す） */
export function deleteLocalRecord(id: string): ScoreRecord[] {
  const all = loadAllRecords(true);
  const next = all.map((r) =>
    r.id === id ? { ...r, deleted: true, updatedAt: new Date().toISOString() } : r
  );
  saveAllRecords(next);
  markPendingSync(id);
  return next.filter((r) => !r.deleted);
}

/** 未同期IDキューの管理 */
export function loadPendingSyncIds(): string[] {
  try {
    const raw = localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function markPendingSync(id: string): void {
  const current = new Set(loadPendingSyncIds());
  current.add(id);
  localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(Array.from(current)));
}

export function clearPendingSyncIds(syncedIds: string[]): void {
  const removeSet = new Set(syncedIds);
  const remaining = loadPendingSyncIds().filter((id) => !removeSet.has(id));
  localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(remaining));
}

/** 選手名簿の未送信変更トークン管理（通信中の新規変更を誤って消さないため） */
export function getPlayersDirtyToken(): string | null {
  try {
    return localStorage.getItem(PENDING_PLAYERS_KEY);
  } catch {
    return null;
  }
}

export function markPlayersDirty(): void {
  try {
    const token = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(PENDING_PLAYERS_KEY, token);
  } catch {
    // 無視
  }
}

export function hasPlayersDirty(): boolean {
  return Boolean(getPlayersDirtyToken());
}

export function clearPlayersDirtyIfUnchanged(expectedToken: string | null): void {
  if (!expectedToken) return;
  try {
    if (localStorage.getItem(PENDING_PLAYERS_KEY) === expectedToken) {
      localStorage.removeItem(PENDING_PLAYERS_KEY);
    }
  } catch {
    // 無視
  }
}

export function clearPlayersDirty(): void {
  try {
    localStorage.removeItem(PENDING_PLAYERS_KEY);
  } catch {
    // 無視
  }
}

/** デフォルトのチーム同期設定 */
function defaultSyncConfig(): TeamSyncConfig {
  return {
    gasUrl: '',
    passcode: '',
    editorPasscode: '',
    role: 'editor',
    teamName: '',
    autoSync: true,
    autoRefreshSec: 30,
    lastSyncedAt: null,
    writeProtected: false,
  };
}

/** チーム同期設定の保存・読込 */
export function loadSyncConfig(): TeamSyncConfig {
  const def = defaultSyncConfig();
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<TeamSyncConfig>;
    const role: SyncRole = parsed.role === 'viewer' ? 'viewer' : 'editor';
    const refreshRaw = typeof parsed.autoRefreshSec === 'number' ? parsed.autoRefreshSec : 30;
    return {
      gasUrl: parsed.gasUrl ?? '',
      passcode: parsed.passcode ?? '',
      editorPasscode: role === 'viewer' ? '' : parsed.editorPasscode ?? '',
      role,
      teamName: parsed.teamName ?? '',
      autoSync: parsed.autoSync ?? true,
      autoRefreshSec: [0, 15, 30, 60].includes(refreshRaw) ? refreshRaw : 30,
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      writeProtected: Boolean(parsed.writeProtected),
    };
  } catch {
    return def;
  }
}

export function saveSyncConfig(config: TeamSyncConfig): void {
  localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
}

/** 前回入力した選手情報（入力の手間を省く） */
export function loadLastProfile(): LastProfile {
  try {
    const raw = localStorage.getItem(LAST_PROFILE_KEY);
    if (!raw) {
      return {
        playerName: '',
        competitionClass: 'プロフェッショナル',
        eventName: '練習',
        chainsawGroup: 1,
      };
    }
    const p = JSON.parse(raw) as Partial<LastProfile>;
    return {
      playerName: p.playerName ?? '',
      competitionClass: p.competitionClass ?? 'プロフェッショナル',
      eventName: p.eventName ?? '練習',
      chainsawGroup: p.chainsawGroup === 2 ? 2 : 1,
    };
  } catch {
    return {
      playerName: '',
      competitionClass: 'プロフェッショナル',
      eventName: '練習',
      chainsawGroup: 1,
    };
  }
}

export function saveLastProfile(profile: LastProfile): void {
  localStorage.setItem(LAST_PROFILE_KEY, JSON.stringify(profile));
}

/** 入力 ON/OFF 状態（初回起動時は必ず false=OFF を返す） */
export function loadEditModeEnabled(): boolean {
  try {
    return localStorage.getItem(EDIT_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveEditModeEnabled(enabled: boolean): void {
  localStorage.setItem(EDIT_MODE_KEY, enabled ? 'true' : 'false');
}

/** 初回ガイド（練習用3ステップ案内）の非表示状態を管理 */
export function loadGuideDismissed(): boolean {
  try {
    return localStorage.getItem(GUIDE_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveGuideDismissed(dismissed: boolean): void {
  try {
    localStorage.setItem(GUIDE_DISMISSED_KEY, dismissed ? 'true' : 'false');
  } catch {
    // ストレージ不可環境では無視
  }
}

/** クラス別実施競技設定のデフォルト（全クラス全5種目） */
export function defaultTournamentEventConfig(): TournamentEventConfig {
  return {
    classDisciplines: {
      'プロフェッショナル': [...ALL_DISCIPLINE_IDS],
      'ジュニア(U24)': [...ALL_DISCIPLINE_IDS],
      'レディース': [...ALL_DISCIPLINE_IDS],
    },
    updatedAt: '',
  };
}

/** 実施競技設定を正規化（定義順維持・重複除去・空なら全5種目にフォールバック） */
export function normalizeTournamentEventConfig(
  raw?: Partial<TournamentEventConfig> | null
): TournamentEventConfig {
  const def = defaultTournamentEventConfig();
  const srcMap = raw?.classDisciplines;
  for (const cls of COMPETITION_CLASSES) {
    const rawList = srcMap?.[cls];
    if (Array.isArray(rawList)) {
      const validSet = new Set(
        rawList.filter((id): id is DisciplineId => ALL_DISCIPLINE_IDS.includes(id))
      );
      const ordered = ALL_DISCIPLINE_IDS.filter((id) => validSet.has(id));
      def.classDisciplines[cls] = ordered.length > 0 ? ordered : [...ALL_DISCIPLINE_IDS];
    }
  }
  def.updatedAt = typeof raw?.updatedAt === 'string' ? raw.updatedAt : '';
  return def;
}

export function getEnabledDisciplinesForClass(
  config: TournamentEventConfig | null | undefined,
  cls: CompetitionClass
): DisciplineId[] {
  const normalized = normalizeTournamentEventConfig(config);
  return normalized.classDisciplines[cls] ?? [...ALL_DISCIPLINE_IDS];
}

export function getEventConfigDirtyToken(): string | null {
  try {
    return localStorage.getItem(PENDING_EVENT_CONFIG_KEY);
  } catch {
    return null;
  }
}

export function markEventConfigDirty(): void {
  try {
    const token = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(PENDING_EVENT_CONFIG_KEY, token);
  } catch {
    // 無視
  }
}

export function clearEventConfigDirtyIfUnchanged(expectedToken: string | null): void {
  if (!expectedToken) return;
  try {
    if (localStorage.getItem(PENDING_EVENT_CONFIG_KEY) === expectedToken) {
      localStorage.removeItem(PENDING_EVENT_CONFIG_KEY);
    }
  } catch {
    // 無視
  }
}

export function loadTournamentEventConfig(): TournamentEventConfig {
  try {
    const raw = localStorage.getItem(EVENT_CONFIG_KEY);
    if (!raw) return defaultTournamentEventConfig();
    const parsed = JSON.parse(raw) as Partial<TournamentEventConfig>;
    return normalizeTournamentEventConfig(parsed);
  } catch {
    return defaultTournamentEventConfig();
  }
}

export function saveTournamentEventConfig(
  config: TournamentEventConfig,
  markDirty = true
): TournamentEventConfig {
  const normalized = normalizeTournamentEventConfig(config);
  try {
    localStorage.setItem(EVENT_CONFIG_KEY, JSON.stringify(normalized));
  } catch {
    // 無視
  }
  if (markDirty) {
    markEventConfigDirty();
  }
  return normalized;
}

export function mergeIncomingEventConfig(
  incoming?: Partial<TournamentEventConfig> | null
): TournamentEventConfig {
  const local = loadTournamentEventConfig();
  if (!incoming || !incoming.classDisciplines) {
    return local;
  }
  const normalizedIncoming = normalizeTournamentEventConfig(incoming);
  if (!local.updatedAt || (normalizedIncoming.updatedAt || '') >= local.updatedAt) {
    return saveTournamentEventConfig(normalizedIncoming, false);
  }
  return local;
}

/** 出走順（ゼッケン番号）昇順 → 未設定は五十音・名前順で選手を並べる */
export function sortPlayers(list: PlayerProfile[]): PlayerProfile[] {
  return [...list].sort((a, b) => {
    const aOrder =
      typeof a.startOrder === 'number' && Number.isFinite(a.startOrder) && a.startOrder > 0
        ? a.startOrder
        : Number.POSITIVE_INFINITY;
    const bOrder =
      typeof b.startOrder === 'number' && Number.isFinite(b.startOrder) && b.startOrder > 0
        ? b.startOrder
        : Number.POSITIVE_INFINITY;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return a.name.localeCompare(b.name, 'ja');
  });
}

/** 選手マスタ（データベース）の読み書き */
export function loadPlayers(includeDeleted = false): PlayerProfile[] {
  try {
    const raw = localStorage.getItem(PLAYERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlayerProfile[];
    if (!Array.isArray(parsed)) return [];
    const list = includeDeleted ? parsed : parsed.filter((p) => !p.deleted);
    return sortPlayers(list);
  } catch {
    return [];
  }
}

export function savePlayers(players: PlayerProfile[]): void {
  localStorage.setItem(PLAYERS_KEY, JSON.stringify(players));
}

/** 大会出場中かどうか（未設定は後方互換のため出場扱い=true） */
export function isPlayerParticipating(player: PlayerProfile): boolean {
  return player.participating !== false;
}

export function upsertPlayer(player: PlayerProfile): PlayerProfile[] {
  const cleanName = player.name.trim();
  const normalized = cleanName.toLowerCase();
  const all = loadPlayers(true);
  // ID一致または同名の既存登録があれば上書き（削除済みからの復活も対応）
  const idx = all.findIndex(
    (p) => p.id === player.id || (!p.deleted && p.name.trim().toLowerCase() === normalized)
  );
  const startOrderVal =
    typeof player.startOrder === 'number' && Number.isFinite(player.startOrder) && player.startOrder > 0
      ? Math.round(player.startOrder)
      : null;
  const participatingVal =
    player.participating !== undefined
      ? player.participating
      : idx >= 0
        ? all[idx].participating !== false
        : true;
  const nextItem: PlayerProfile = {
    ...player,
    name: cleanName,
    startOrder: startOrderVal,
    participating: participatingVal,
    deleted: false,
    updatedAt: player.updatedAt || new Date().toISOString(),
  };
  const next = [...all];
  if (idx >= 0) {
    next[idx] = { ...next[idx], ...nextItem, id: next[idx].id };
  } else {
    next.push(nextItem);
  }
  savePlayers(next);
  markPlayersDirty();
  return sortPlayers(next.filter((p) => !p.deleted));
}

/** 指定メンバーの出場/待機フラグを一括更新する（個別トグル・全員選択・全員解除兼用） */
export function setPlayersParticipation(updates: Record<string, boolean>): PlayerProfile[] {
  const all = loadPlayers(true);
  const now = new Date().toISOString();
  const next = all.map((p) => {
    if (p.deleted || !(p.id in updates)) return p;
    return {
      ...p,
      participating: Boolean(updates[p.id]),
      updatedAt: now,
    };
  });
  savePlayers(next);
  markPlayersDirty();
  return sortPlayers(next.filter((p) => !p.deleted));
}

/** 現在出場中のメンバーに 1, 2, 3... のゼッケン番号（出走順）を一括採番する */
export function autoAssignParticipatingStartOrders(): PlayerProfile[] {
  const all = loadPlayers(true);
  const orderedActive = sortPlayers(all.filter((p) => !p.deleted));
  const now = new Date().toISOString();
  const orderMap = new Map<string, number>();
  let seq = 1;
  for (const p of orderedActive) {
    if (isPlayerParticipating(p)) {
      orderMap.set(p.id, seq++);
    }
  }
  const next = all.map((p) => {
    if (p.deleted || !orderMap.has(p.id)) return p;
    return {
      ...p,
      startOrder: orderMap.get(p.id)!,
      updatedAt: now,
    };
  });
  savePlayers(next);
  markPlayersDirty();
  return sortPlayers(next.filter((p) => !p.deleted));
}

export function deletePlayer(id: string): PlayerProfile[] {
  const all = loadPlayers(true);
  const next = all.map((p) =>
    p.id === id ? { ...p, deleted: true, updatedAt: new Date().toISOString() } : p
  );
  savePlayers(next);
  markPlayersDirty();
  return sortPlayers(next.filter((p) => !p.deleted));
}

/** 選手の出走順を1つ前(-1)または1つ後(+1)へ入れ替える（未採番があれば連番補完） */
export function swapPlayerStartOrder(
  activePlayers: PlayerProfile[],
  playerId: string,
  direction: -1 | 1
): PlayerProfile[] {
  const ordered = sortPlayers(activePlayers);
  const targetIdx = ordered.findIndex((p) => p.id === playerId);
  const swapIdx = targetIdx + direction;
  if (targetIdx < 0 || swapIdx < 0 || swapIdx >= ordered.length) {
    return ordered;
  }

  const now = new Date().toISOString();
  // 未採番があれば1から順に仮番号を振ってから入れ替える
  const numbered = ordered.map((p, i) => ({
    ...p,
    startOrder:
      typeof p.startOrder === 'number' && Number.isFinite(p.startOrder) && p.startOrder > 0
        ? p.startOrder
        : i + 1,
  }));

  const aOrder = numbered[targetIdx].startOrder!;
  const bOrder = numbered[swapIdx].startOrder!;
  // 万一同じ番号が重複していた場合はインデックス順で再採番してから入替
  const updatedPair =
    aOrder === bOrder
      ? numbered.map((p, i) => {
          if (i === targetIdx) return { ...p, startOrder: swapIdx + 1, updatedAt: now };
          if (i === swapIdx) return { ...p, startOrder: targetIdx + 1, updatedAt: now };
          return { ...p, startOrder: i + 1, updatedAt: now };
        })
      : numbered.map((p, i) => {
          if (i === targetIdx) return { ...p, startOrder: bOrder, updatedAt: now };
          if (i === swapIdx) return { ...p, startOrder: aOrder, updatedAt: now };
          return p;
        });

  const updatedMap = new Map(updatedPair.map((p) => [p.id, p]));
  const all = loadPlayers(true).map((p) => updatedMap.get(p.id) ?? p);
  savePlayers(all);
  markPlayersDirty();
  return sortPlayers(all.filter((p) => !p.deleted));
}

/** 既存のスコア履歴にある選手名で、選手マスタに未登録のものを自動補完 */
export function syncPlayersFromRecords(records: ScoreRecord[]): PlayerProfile[] {
  const all = loadPlayers(true);
  const existingNames = new Set(
    all.filter((p) => !p.deleted).map((p) => p.name.trim().toLowerCase())
  );
  let changed = false;
  const next = [...all];
  for (const r of records) {
    if (r.deleted) continue;
    const nm = r.playerName.trim();
    if (!nm) continue;
    const key = nm.toLowerCase();
    if (existingNames.has(key)) continue;
    existingNames.add(key);
    const groupVal =
      'group' in r.payload && (r.payload.group === 1 || r.payload.group === 2)
        ? r.payload.group
        : 1;
    next.push({
      id: generateRecordId(),
      name: nm,
      competitionClass: r.competitionClass || 'プロフェッショナル',
      chainsawGroup: groupVal,
      startOrder: null,
      participating: true,
      note: '',
      updatedAt: r.updatedAt || new Date().toISOString(),
    });
    changed = true;
  }
  if (changed) savePlayers(next);
  return sortPlayers(next.filter((p) => !p.deleted));
}

export function mergeIncomingPlayers(incoming: PlayerProfile[]): PlayerProfile[] {
  const all = loadPlayers(true);
  const map = new Map<string, PlayerProfile>();
  for (const p of all) map.set(p.id, p);

  for (const p of incoming) {
    if (!p || !p.id || !p.name) continue;
    const prev = map.get(p.id);
    if (prev) {
      if ((p.updatedAt || '') >= (prev.updatedAt || '')) {
        map.set(p.id, p);
      }
      continue;
    }

    // IDが一致しない未削除選手について、同名の未削除ローカル登録（仮ID等）があれば重複を防ぐ
    if (!p.deleted) {
      const normalized = p.name.trim().toLowerCase();
      let duplicateEntry: [string, PlayerProfile] | null = null;
      for (const entry of map.entries()) {
        const candidate = entry[1];
        if (!candidate.deleted && candidate.name.trim().toLowerCase() === normalized) {
          duplicateEntry = entry;
          break;
        }
      }
      if (duplicateEntry) {
        const [dupId, dupPlayer] = duplicateEntry;
        if ((p.updatedAt || '') >= (dupPlayer.updatedAt || '')) {
          map.delete(dupId);
          map.set(p.id, p);
        }
        continue;
      }
    }

    map.set(p.id, p);
  }

  const merged = Array.from(map.values());
  savePlayers(merged);
  return sortPlayers(merged.filter((p) => !p.deleted));
}

/** 同一「選手 × 日付 × 種目」の既存レコードを検索（最新updatedAtを返す） */
export function findSessionRecord(
  records: ScoreRecord[],
  playerName: string,
  date: string,
  discipline: DisciplineId
): ScoreRecord | null {
  const targetName = playerName.trim().toLowerCase();
  if (!targetName || !date) return null;
  let found: ScoreRecord | null = null;
  for (const r of records) {
    if (r.deleted) continue;
    if (
      r.discipline === discipline &&
      r.date === date &&
      r.playerName.trim().toLowerCase() === targetName
    ) {
      if (!found || r.updatedAt > found.updatedAt) found = r;
    }
  }
  return found;
}

/** 登録済みの選手名候補一覧を重複なしで取得 */
export function getKnownPlayerNames(records: ScoreRecord[]): string[] {
  const set = new Set<string>();
  for (const r of records) {
    if (!r.deleted && r.playerName.trim()) set.add(r.playerName.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
}

/** 種目の日本語名称を取得 */
export function getDisciplineName(id: DisciplineId): string {
  return DISCIPLINE_LIST.find((d) => d.id === id)?.name ?? id;
}

/** LINE・メール共有用の見やすい結果テキストを作成 */
export function formatSummaryForShare(
  playerName: string,
  date: string,
  eventName: string,
  competitionClass: string,
  summary: CombinedSummaryResult,
  enabledDisciplines?: DisciplineId[]
): string {
  const targetMetas =
    enabledDisciplines && enabledDisciplines.length > 0
      ? DISCIPLINE_LIST.filter((d) => enabledDisciplines.includes(d.id))
      : DISCIPLINE_LIST;
  const lines: string[] = [
    `【JLCスコア報告】`,
    `選手: ${playerName || '（未入力）'} (${competitionClass})`,
    `日付: ${date} / ${eventName || '練習'}`,
    `------------------`,
  ];

  for (const meta of targetMetas) {
    const item = summary.scoresByDiscipline[meta.id];
    if (!item.record) {
      lines.push(`${meta.shortName}: 未計測`);
    } else {
      const timeStr =
        item.record.summary.avgTimeSec !== null
          ? ` (${item.record.summary.avgTimeSec}秒)`
          : '';
      const penStr = item.penalty > 0 ? ` [減点-${item.penalty}]` : '';
      const linkStr = item.linkedZeroNote ? ' ※連動0点' : '';
      lines.push(`${meta.shortName}: ${item.effectiveScore}点${timeStr}${penStr}${linkStr}`);
    }
  }

  lines.push(`------------------`);
  lines.push(`総合得点: ${summary.totalScore}点 (総減点: -${summary.totalPenalty}点)`);
  if (summary.wlcTargetReached) {
    lines.push(`★ 1,200点ライン達成`);
  }
  return lines.join('\n');
}

/** CSVエクスポート（Excelで文字化けしないUTF-8 BOM付き） */
export function exportRecordsToCsv(records: ScoreRecord[]): string {
  const headers = [
    'ID',
    '日付',
    '大会・練習名',
    '選手名',
    'クラス',
    '種目',
    '方式/グループ',
    '平均タイム(秒)',
    '基礎+技術点',
    '総ペナルティ',
    '最終得点',
    '0点特例',
    '着脱0点連動フラグ',
    'メモ',
    '更新日時',
  ];

  const escapeCsv = (val: string | number | boolean | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const rows = records
    .filter((r) => !r.deleted)
    .map((r) =>
      [
        r.id,
        r.date,
        r.eventName,
        r.playerName,
        r.competitionClass,
        getDisciplineName(r.discipline),
        r.summary.modeLabel,
        r.summary.avgTimeSec ?? '',
        r.summary.earnedPoints,
        r.summary.totalPenaltyPoints,
        r.summary.finalScore,
        r.summary.disqualifiedZero ? '該当' : '',
        r.summary.triggersChainZeroLink ? '発生' : '',
        r.memo,
        r.updatedAt,
      ]
        .map(escapeCsv)
        .join(',')
    );

  return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
}

/** JSONバックアップ文字列生成（選手マスタも含む） */
export function exportRecordsToJson(records: ScoreRecord[], players?: PlayerProfile[]): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      records: records.filter((r) => !r.deleted),
      players: (players ?? loadPlayers()).filter((p) => !p.deleted),
    },
    null,
    2
  );
}

/** JSONバックアップからの復元・マージ（新しいupdatedAtを優先） */
export function mergeIncomingRecords(incoming: ScoreRecord[]): ScoreRecord[] {
  const localAll = loadAllRecords(true);
  const map = new Map<string, ScoreRecord>();
  for (const r of localAll) map.set(r.id, r);
  for (const r of incoming) {
    if (!r || !r.id || !r.discipline) continue;
    const prev = map.get(r.id);
    if (!prev || r.updatedAt >= prev.updatedAt) {
      map.set(r.id, r);
    }
  }
  const merged = Array.from(map.values()).sort((a, b) =>
    b.date !== a.date ? b.date.localeCompare(a.date) : b.updatedAt.localeCompare(a.updatedAt)
  );
  saveAllRecords(merged);
  return merged.filter((r) => !r.deleted);
}
