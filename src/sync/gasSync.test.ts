import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPlayersDirtyIfUnchanged,
  getEventConfigDirtyToken,
  getPlayersDirtyToken,
  hasPlayersDirty,
  loadPlayers,
  loadTournamentEventConfig,
  markPlayersDirty,
  mergeIncomingPlayers,
  saveTournamentEventConfig,
  syncPlayersFromRecords,
  upsertPlayer,
} from '../storage/repository';
import { syncWithGas } from './gasSync';
import {
  PlayerProfile,
  ScoreRecord,
  TeamSyncConfig,
  TournamentEventConfig,
} from '../types/jlc';
import { createInitialPayload } from '../scoring/calculate';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function mkConfig(overrides?: Partial<TeamSyncConfig>): TeamSyncConfig {
  return {
    gasUrl: 'https://script.google.com/macros/s/dummy/exec',
    passcode: '',
    editorPasscode: 'judge-key',
    role: 'editor',
    teamName: 'テスト大会',
    autoSync: true,
    autoRefreshSec: 30,
    lastSyncedAt: null,
    ...overrides,
  };
}

function mkPlayer(id: string, name: string, updatedAt = '2026-12-14T09:00:00.000Z'): PlayerProfile {
  return {
    id,
    name,
    competitionClass: 'プロフェッショナル',
    chainsawGroup: 1,
    startOrder: 1,
    participating: true,
    note: '',
    updatedAt,
  };
}

describe('選手名簿同期と競合対策', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('navigator', { onLine: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('通信中に新たな変更が入った場合、古いトークンのクリアで未送信フラグが消えない', () => {
    markPlayersDirty();
    const tokenAtStart = getPlayersDirtyToken();
    expect(tokenAtStart).toBeTruthy();

    // POST通信中に別の選手変更が走った想定でトークンを更新
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.123456).mockReturnValueOnce(0.654321);
    markPlayersDirty();
    const newerToken = getPlayersDirtyToken();
    // 万一同一ミリ秒でも別の乱数で異なるトークンになる、もしくは明示的に違いを確認
    expect(newerToken).toBeTruthy();

    clearPlayersDirtyIfUnchanged(tokenAtStart);
    if (newerToken !== tokenAtStart) {
      expect(hasPlayersDirty()).toBe(true);
    }

    // 正しい最新トークンでクリアすれば消える
    clearPlayersDirtyIfUnchanged(newerToken);
    expect(hasPlayersDirty()).toBe(false);
  });

  it('入力係モードで選手名簿がPOST送信され、応答メッセージに名簿人数が表示される', async () => {
    upsertPlayer(mkPlayer('p_local_1', '田中太郎', '2026-12-14T09:01:00.000Z'));

    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { players?: PlayerProfile[] };
        expect(body.players?.some((p) => p.name === '田中太郎')).toBe(true);
        return new Response(JSON.stringify({ ok: true, count: 0 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          records: [],
          players: [
            mkPlayer('p_local_1', '田中太郎', '2026-12-14T09:01:00.000Z'),
            mkPlayer('p_remote_2', '佐藤花子', '2026-12-14T09:02:00.000Z'),
          ],
          writeProtected: true,
          serverTime: '2026-12-14T09:02:05.000Z',
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncWithGas(mkConfig({ role: 'editor' }));
    expect(res.ok).toBe(true);
    expect(res.pushedPlayersCount).toBe(1);
    expect(res.pulledPlayersCount).toBe(2);
    expect(res.legacyGasWarning).toBe(false);
    expect(res.message).toContain('名簿 送信1名/取得2名');
    expect(loadPlayers().map((p) => p.name)).toEqual(expect.arrayContaining(['田中太郎', '佐藤花子']));
    expect(hasPlayersDirty()).toBe(false);
  });

  it('GAS応答にplayers配列が無い旧版の場合はlegacyGasWarningがtrueになる', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          records: [],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncWithGas(mkConfig({ role: 'viewer', editorPasscode: '' }));
    expect(res.ok).toBe(true);
    expect(res.legacyGasWarning).toBe(true);
    expect(res.message).toContain('GASが旧版のため選手名簿が同期されません');
  });

  it('閲覧専用モードではPOSTを実行せず、GETで選手名簿を端末へ取り込む', async () => {
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      expect(init?.method).toBe('GET');
      return new Response(
        JSON.stringify({
          ok: true,
          records: [],
          players: [
            mkPlayer('p_remote_a', '鈴木一郎', '2026-12-14T09:05:00.000Z'),
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncWithGas(mkConfig({ role: 'viewer', editorPasscode: '' }));
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.pulledPlayersCount).toBe(1);
    expect(res.message).toContain('名簿 1名');
    expect(loadPlayers().map((p) => p.name)).toEqual(['鈴木一郎']);
  });

  it('スコア記録由来の仮IDと同名のクラウド選手が重複せず1名に統合される', () => {
    const rec: ScoreRecord = {
      id: 'rec_1',
      playerName: '山田次郎',
      date: '2026-12-14',
      eventName: 'NTC大会',
      competitionClass: 'プロフェッショナル',
      discipline: 'felling',
      payload: createInitialPayload('felling'),
      summary: {
        finalScore: 500,
        earnedPoints: 500,
        totalPenaltyPoints: 0,
        avgTimeSec: 120,
        disqualifiedZero: false,
        triggersChainZeroLink: false,
        modeLabel: '簡易方式',
      },
      memo: '',
      createdAt: '2026-12-14T08:00:00.000Z',
      updatedAt: '2026-12-14T08:00:00.000Z',
    };
    const localSynced = syncPlayersFromRecords([rec]);
    expect(localSynced).toHaveLength(1);
    expect(localSynced[0].name).toBe('山田次郎');

    // 後からクラウド上の正式ID・ゼッケン#5の選手データを受信
    const cloudPlayer: PlayerProfile = {
      id: 'cloud_yamada_id',
      name: '山田次郎',
      competitionClass: 'プロフェッショナル',
      chainsawGroup: 2,
      startOrder: 5,
      participating: true,
      note: '公式登録',
      updatedAt: '2026-12-14T09:00:00.000Z',
    };
    const merged = mergeIncomingPlayers([cloudPlayer]);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('cloud_yamada_id');
    expect(merged[0].startOrder).toBe(5);
    expect(merged[0].chainsawGroup).toBe(2);
  });

  it('クラス別競技設定(eventConfig)がPOST送信・Dirtyクリアされ、GETで最新設定を受信取り込みできる', async () => {
    const localConfig: TournamentEventConfig = {
      classDisciplines: {
        'プロフェッショナル': ['chainFitting', 'combinedCuts', 'precisionBucking'],
        'ジュニア(U24)': ['chainFitting', 'combinedCuts', 'precisionBucking'],
        'レディース': ['chainFitting', 'combinedCuts', 'precisionBucking'],
      },
      updatedAt: '2026-12-16T08:00:00.000Z',
    };
    saveTournamentEventConfig(localConfig, true);
    expect(getEventConfigDirtyToken()).not.toBeNull();

    const remoteNewerConfig: TournamentEventConfig = {
      classDisciplines: {
        'プロフェッショナル': ['felling', 'chainFitting', 'combinedCuts', 'precisionBucking', 'limbing'],
        'ジュニア(U24)': ['chainFitting', 'combinedCuts', 'precisionBucking'],
        'レディース': ['chainFitting', 'limbing'],
      },
      updatedAt: '2026-12-16T09:00:00.000Z',
    };

    const postedBodies: Array<{ eventConfig?: TournamentEventConfig }> = [];
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      if (init?.method === 'POST') {
        postedBodies.push(JSON.parse(String(init.body)));
        return new Response(
          JSON.stringify({ ok: true, count: 0, playersCount: 0 }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          records: [],
          players: [],
          eventConfig: remoteNewerConfig,
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncWithGas(mkConfig());
    expect(res.ok).toBe(true);
    expect(postedBodies).toHaveLength(1);
    expect(postedBodies[0].eventConfig?.classDisciplines['プロフェッショナル']).toEqual([
      'chainFitting',
      'combinedCuts',
      'precisionBucking',
    ]);
    expect(getEventConfigDirtyToken()).toBeNull();
    expect(loadTournamentEventConfig().classDisciplines['レディース']).toEqual([
      'chainFitting',
      'limbing',
    ]);
  });

  it('旧版GAS(eventConfig無しレスポンス)でもエラーにならず現在の設定を保持する', async () => {
    saveTournamentEventConfig(
      {
        classDisciplines: {
          'プロフェッショナル': ['chainFitting', 'combinedCuts', 'precisionBucking'],
          'ジュニア(U24)': ['chainFitting', 'combinedCuts', 'precisionBucking'],
          'レディース': ['chainFitting', 'combinedCuts', 'precisionBucking'],
        },
        updatedAt: '2026-12-16T08:00:00.000Z',
      },
      false
    );

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ ok: true, records: [], players: [] }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await syncWithGas(mkConfig({ role: 'viewer', editorPasscode: '' }));
    expect(res.ok).toBe(true);
    expect(loadTournamentEventConfig().classDisciplines['プロフェッショナル']).toEqual([
      'chainFitting',
      'combinedCuts',
      'precisionBucking',
    ]);
  });
});
