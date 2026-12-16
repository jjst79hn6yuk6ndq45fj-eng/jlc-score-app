import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_DISCIPLINE_IDS,
  ChainFittingInput,
  CombinedCutsInput,
  CompetitionClass,
  DISCIPLINE_LIST,
  DisciplineId,
  FellingInput,
  LimbingInput,
  PlayerProfile,
  PrecisionBuckingInput,
  ScoreRecord,
  SyncState,
  TeamSyncConfig,
  TournamentEventConfig,
} from './types/jlc';
import {
  calculateDisciplineScore,
  createInitialPayload,
} from './scoring/calculate';
import {
  autoAssignParticipatingStartOrders,
  deleteLocalRecord,
  deletePlayer,
  findSessionRecord,
  generateRecordId,
  getDisciplineName,
  getEnabledDisciplinesForClass,
  getTodayIsoDate,
  isPlayerParticipating,
  loadAllRecords,
  loadEditModeEnabled,
  loadGuideDismissed,
  loadLastProfile,
  loadPendingSyncIds,
  loadSyncConfig,
  loadTournamentEventConfig,
  saveEditModeEnabled,
  saveGuideDismissed,
  saveLastProfile,
  saveSyncConfig,
  saveTournamentEventConfig,
  setPlayersParticipation,
  swapPlayerStartOrder,
  syncPlayersFromRecords,
  upsertLocalRecord,
  upsertPlayer,
} from './storage/repository';
import {
  cleanSyncParamFromUrl,
  parseInviteUrlParams,
  syncWithGas,
} from './sync/gasSync';
import {
  APP_VARIANT,
  APP_VERSION,
  IS_PRACTICE,
  IS_TOURNAMENT,
  RULE_EDITION,
  VARIANT_META,
} from './config/appVariant';
import { ScoreHeaderBar } from './components/ScoreHeaderBar';
import { FloatingScoreBar } from './components/FloatingScoreBar';
import { StopwatchModal } from './components/StopwatchModal';
import { PlayerQuickModal } from './components/PlayerQuickModal';
import { EntrySelectModal } from './components/EntrySelectModal';
import { ClassDisciplinesModal } from './components/ClassDisciplinesModal';
import { ScoreDetailModal } from './components/ScoreDetailModal';
import { TournamentBoardView } from './components/TournamentBoardView';
import { FellingForm } from './components/forms/FellingForm';
import { ChainFittingForm } from './components/forms/ChainFittingForm';
import { CombinedCutsForm } from './components/forms/CombinedCutsForm';
import { PrecisionBuckingForm } from './components/forms/PrecisionBuckingForm';
import { LimbingForm } from './components/forms/LimbingForm';
import { SummaryView } from './components/SummaryView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';

type MainTab = 'board' | 'input' | 'summary' | 'history' | 'settings';

/** 選手のよく使うグループを初期payloadへ反映 */
function buildFreshPayload(
  discipline: DisciplineId,
  player?: PlayerProfile
): ScoreRecord['payload'] {
  const base = createInitialPayload(discipline);
  if (
    player &&
    (discipline === 'chainFitting' ||
      discipline === 'combinedCuts' ||
      discipline === 'precisionBucking')
  ) {
    return { ...base, group: player.chainsawGroup } as ChainFittingInput;
  }
  return base;
}

/** 変更検知用の正規化スナップショット文字列 */
function serializeDraftState(
  payload: ScoreRecord['payload'],
  memo: string,
  eventName: string,
  competitionClass: CompetitionClass
): string {
  return JSON.stringify({
    payload,
    memo: memo.trim(),
    eventName: eventName.trim() || (IS_TOURNAMENT ? 'NTC大会' : '練習'),
    competitionClass,
  });
}

export const App: React.FC = () => {
  const initialProfile = useMemo(() => loadLastProfile(), []);
  const initialRecords = useMemo(() => loadAllRecords(), []);
  const initialPlayers = useMemo(() => syncPlayersFromRecords(initialRecords), [initialRecords]);
  const initialDate = useMemo(() => getTodayIsoDate(), []);

  const initialPlayerName = useMemo(() => {
    if (
      initialProfile.playerName &&
      initialPlayers.some((p) => p.name === initialProfile.playerName)
    ) {
      return initialProfile.playerName;
    }
    return initialPlayers[0]?.name ?? '';
  }, [initialProfile.playerName, initialPlayers]);

  const defaultEventName =
    IS_TOURNAMENT && initialProfile.eventName === '練習'
      ? 'NTC大会'
      : initialProfile.eventName;

  const initialSessionRec = useMemo(
    () => findSessionRecord(initialRecords, initialPlayerName, initialDate, 'felling'),
    [initialRecords, initialPlayerName, initialDate]
  );

  // 大会用はライブボード、練習用は採点画面を初期表示
  const [activeTab, setActiveTab] = useState<MainTab>(IS_TOURNAMENT ? 'board' : 'input');
  const [activeDiscipline, setActiveDiscipline] = useState<DisciplineId>('felling');

  // アプリ全体の入力 ON / OFF（初回は必ず false=OFF、以降は前回状態を引き継ぐ）
  const [editMode, setEditMode] = useState<boolean>(() => loadEditModeEnabled());

  // 選手マスタ・記録・競技設定・同期状態
  const [records, setRecords] = useState<ScoreRecord[]>(initialRecords);
  const [players, setPlayers] = useState<PlayerProfile[]>(initialPlayers);
  const [eventConfig, setEventConfig] = useState<TournamentEventConfig>(() =>
    loadTournamentEventConfig()
  );
  const [syncConfig, setSyncConfig] = useState<TeamSyncConfig>(() => loadSyncConfig());
  const [syncState, setSyncState] = useState<SyncState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle'
  );
  const [pendingCount, setPendingCount] = useState<number>(() => loadPendingSyncIds().length);

  // 大会用かつ閲覧専用権限なら一切の編集・送信を禁止
  const isViewerOnly = IS_TOURNAMENT && syncConfig.role === 'viewer';
  const effectiveEditMode = isViewerOnly ? false : editMode;

  // 現在選択中の選手・日付・フォーム入力
  const [playerName, setPlayerName] = useState<string>(initialPlayerName);
  const [date, setDate] = useState<string>(initialDate);
  const [eventName, setEventName] = useState<string>(
    initialSessionRec?.eventName ?? defaultEventName
  );
  const [competitionClass, setCompetitionClass] = useState<CompetitionClass>(
    initialSessionRec?.competitionClass ??
      initialPlayers.find((p) => p.name === initialPlayerName)?.competitionClass ??
      initialProfile.competitionClass
  );
  const [memo, setMemo] = useState<string>(initialSessionRec?.memo ?? '');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(
    initialSessionRec?.id ?? null
  );
  const [currentPayload, setCurrentPayload] = useState<ScoreRecord['payload']>(() => {
    if (initialSessionRec) return initialSessionRec.payload;
    return buildFreshPayload(
      'felling',
      initialPlayers.find((p) => p.name === initialPlayerName)
    );
  });
  const [baselineSnapshot, setBaselineSnapshot] = useState<string>(() => {
    const pld = initialSessionRec
      ? initialSessionRec.payload
      : buildFreshPayload(
          'felling',
          initialPlayers.find((p) => p.name === initialPlayerName)
        );
    return serializeDraftState(
      pld,
      initialSessionRec?.memo ?? '',
      initialSessionRec?.eventName ?? defaultEventName,
      initialSessionRec?.competitionClass ??
        initialPlayers.find((p) => p.name === initialPlayerName)?.competitionClass ??
        initialProfile.competitionClass
    );
  });

  // UIモーダル・通知・Undo・次選手送り状態
  const [toast, setToast] = useState<string>('');
  const [undoPreviousRecord, setUndoPreviousRecord] = useState<ScoreRecord | null>(null);
  const [nextPlayerAfterSave, setNextPlayerAfterSave] = useState<string | null>(null);
  const [stopwatchOpen, setStopwatchOpen] = useState<boolean>(false);
  const [playerModalOpen, setPlayerModalOpen] = useState<boolean>(false);
  const [entryModalOpen, setEntryModalOpen] = useState<boolean>(false);
  const [disciplinesModalOpen, setDisciplinesModalOpen] = useState<boolean>(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerProfile | null>(null);
  const [detailRecord, setDetailRecord] = useState<ScoreRecord | null>(null);
  const [guideDismissed, setGuideDismissed] = useState<boolean>(() => loadGuideDismissed());

  const syncingRef = useRef(false);
  const resyncQueuedRef = useRef(false);

  // ルート要素へバリアント属性を適用（テーマカラー切替用）
  useEffect(() => {
    document.documentElement.dataset.variant = APP_VARIANT;
  }, []);

  const showToast = useCallback(
    (
      msg: string,
      undoTarget: ScoreRecord | null = null,
      nextPlayer: string | null = null
    ) => {
      setToast(msg);
      setUndoPreviousRecord(undoTarget);
      setNextPlayerAfterSave(nextPlayer);
      setTimeout(() => {
        setToast((prev) => (prev === msg ? '' : prev));
        if (!undoTarget) setUndoPreviousRecord(null);
        if (!nextPlayer) setNextPlayerAfterSave(null);
      }, undoTarget || nextPlayer ? 7000 : 3200);
    },
    []
  );

  const toggleEditMode = (nextVal?: boolean) => {
    if (isViewerOnly) {
      showToast('閲覧専用リンクのため入力はできません');
      return;
    }
    const target = nextVal !== undefined ? nextVal : !editMode;
    setEditMode(target);
    saveEditModeEnabled(target);
    showToast(target ? '入力ONにしました（編集・保存が可能）' : '入力OFFにしました（誤入力ロック中）');
  };

  /** 練習用：初回3ステップガイドの非表示・再表示 */
  const handleDismissGuide = () => {
    saveGuideDismissed(true);
    setGuideDismissed(true);
  };

  const handleReopenGuide = () => {
    saveGuideDismissed(false);
    setGuideDismissed(false);
    setActiveTab('input');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAboutSection = () => {
    setActiveTab('settings');
    window.setTimeout(() => {
      document.getElementById('app-about-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  /** GAS同期（練習用では一切実行しない。通信中の変更はキューへ積んで自動再同期） */
  const runSync = useCallback(
    async (cfg: TeamSyncConfig, silent = false, showResultToast = false) => {
      if (IS_PRACTICE || !cfg.gasUrl.trim()) return;
      if (syncingRef.current) {
        resyncQueuedRef.current = true;
        return;
      }
      if (!navigator.onLine) {
        setSyncState('offline');
        if (showResultToast) {
          showToast('オフラインのため同期できません（端末内に保存済み）');
        }
        return;
      }
      syncingRef.current = true;
      if (!silent) setSyncState('syncing');
      try {
        const res = await syncWithGas(cfg, false);
        if (res.ok && res.records) {
          setRecords(res.records);
          const syncedPlayers = syncPlayersFromRecords(res.records);
          const nextPlayers =
            res.players && res.players.length > 0 ? res.players : syncedPlayers;
          setPlayers(nextPlayers);
          // 選手が未選択のまま名簿が入ってきた場合は、先頭の出場選手を自動選択
          const firstActive =
            nextPlayers.find((p) => isPlayerParticipating(p))?.name ??
            nextPlayers[0]?.name ??
            '';
          if (firstActive) {
            setPlayerName((prev) => prev || firstActive);
          }
          if (res.eventConfig) {
            setEventConfig(res.eventConfig);
          }
          setPendingCount(loadPendingSyncIds().length);
          setSyncState('synced');
          setSyncConfig(loadSyncConfig());
          if (showResultToast || res.legacyGasWarning) {
            showToast(res.message);
          }
        } else {
          setSyncState('error');
          if (showResultToast) {
            showToast(res.message);
          }
        }
      } finally {
        syncingRef.current = false;
        if (resyncQueuedRef.current) {
          resyncQueuedRef.current = false;
          window.setTimeout(() => {
            void runSync(loadSyncConfig(), true, false);
          }, 150);
        }
      }
    },
    [showToast]
  );

  // 初回起動時（大会用のみ）：招待リンク(?sync=...)の自動取込とオンライン同期
  useEffect(() => {
    if (IS_PRACTICE) {
      // 練習用アプリには共有リンクを取り込まない
      cleanSyncParamFromUrl();
      return;
    }

    const invited = parseInviteUrlParams();
    let activeCfg = loadSyncConfig();
    if (invited && invited.gasUrl) {
      activeCfg = {
        ...activeCfg,
        gasUrl: invited.gasUrl,
        passcode: invited.passcode ?? '',
        editorPasscode: invited.role === 'viewer' ? '' : invited.editorPasscode ?? '',
        role: invited.role ?? 'viewer',
        teamName: invited.teamName ?? activeCfg.teamName,
        autoSync: true,
        autoRefreshSec: invited.autoRefreshSec ?? activeCfg.autoRefreshSec ?? 30,
      };
      saveSyncConfig(activeCfg);
      setSyncConfig(activeCfg);
      if (activeCfg.role === 'viewer') {
        setActiveTab('board');
      }
      cleanSyncParamFromUrl();
      const roleMsg =
        activeCfg.role === 'viewer' ? '【閲覧専用】で' : '【記録係（入力可）】で';
      showToast(
        activeCfg.teamName
          ? `チーム「${activeCfg.teamName}」の共有設定を${roleMsg}読み込みました`
          : `大会共有設定を${roleMsg}読み込みました`
      );
    }

    if (activeCfg.gasUrl && activeCfg.autoSync && navigator.onLine) {
      void runSync(activeCfg);
    }

    const handleOnline = () => {
      setSyncState('idle');
      const cfg = loadSyncConfig();
      if (cfg.gasUrl && cfg.autoSync) {
        void runSync(cfg);
      }
    };
    const handleOffline = () => setSyncState('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [runSync, showToast]);

  // 大会用：定期自動更新タイマー（画面表示中・オンライン時のみ裏で最新化）
  useEffect(() => {
    if (!IS_TOURNAMENT || !syncConfig.gasUrl.trim()) return;
    const refreshSec =
      typeof syncConfig.autoRefreshSec === 'number' ? syncConfig.autoRefreshSec : 30;
    if (refreshSec <= 0) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void runSync(loadSyncConfig(), true);
      }
    }, refreshSec * 1000);

    return () => window.clearInterval(timer);
  }, [syncConfig.gasUrl, syncConfig.autoRefreshSec, runSync]);

  const enabledDisciplinesForInput = useMemo(
    () =>
      IS_TOURNAMENT
        ? getEnabledDisciplinesForClass(eventConfig, competitionClass)
        : ALL_DISCIPLINE_IDS,
    [eventConfig, competitionClass]
  );

  const visibleDisciplineTabs = useMemo(
    () => DISCIPLINE_LIST.filter((d) => enabledDisciplinesForInput.includes(d.id)),
    [enabledDisciplinesForInput]
  );

  // クラスの競技設定変更等で現在の種目が対象外になったら先頭種目へ自動調整
  useEffect(() => {
    if (!IS_TOURNAMENT) return;
    if (!enabledDisciplinesForInput.includes(activeDiscipline)) {
      const nextDisc = enabledDisciplinesForInput[0] ?? 'felling';
      setActiveDiscipline(nextDisc);
      loadSessionIntoForm(playerName, date, nextDisc);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabledDisciplinesForInput, activeDiscipline]);

  const currentResult = useMemo(
    () => calculateDisciplineScore(activeDiscipline, currentPayload),
    [activeDiscipline, currentPayload]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!effectiveEditMode) return false;
    const nowSnap = serializeDraftState(currentPayload, memo, eventName, competitionClass);
    return nowSnap !== baselineSnapshot;
  }, [effectiveEditMode, currentPayload, memo, eventName, competitionClass, baselineSnapshot]);

  const existingRecord = useMemo(
    () => (editingRecordId ? records.find((r) => r.id === editingRecordId) ?? null : null),
    [editingRecordId, records]
  );

  /** 指定された（選手名 × 日付 × 種目）の既存データをフォームへ自動呼び出しする */
  const loadSessionIntoForm = (
    nextPlayer: string,
    nextDate: string,
    nextDiscipline: DisciplineId,
    recordList = records,
    playerList = players
  ) => {
    const found = findSessionRecord(recordList, nextPlayer, nextDate, nextDiscipline);
    const prof = playerList.find((p) => p.name === nextPlayer);
    if (found) {
      setCurrentPayload(found.payload);
      setMemo(found.memo);
      setEventName(found.eventName);
      setCompetitionClass(found.competitionClass);
      setEditingRecordId(found.id);
      setBaselineSnapshot(
        serializeDraftState(found.payload, found.memo, found.eventName, found.competitionClass)
      );
    } else {
      const fresh = buildFreshPayload(nextDiscipline, prof);
      const nextCls = prof?.competitionClass ?? competitionClass;
      setCurrentPayload(fresh);
      setMemo('');
      setCompetitionClass(nextCls);
      setEditingRecordId(null);
      setBaselineSnapshot(serializeDraftState(fresh, '', eventName, nextCls));
    }
  };

  /** 未保存の変更があるときだけ確認を出し、選手／日付／種目を切り替える */
  const confirmIfUnsaved = (): boolean => {
    if (!hasUnsavedChanges) return true;
    return window.confirm('保存していない変更があります。破棄して切り替えますか？');
  };

  const handleSwitchPlayer = (nextName: string) => {
    if (nextName === playerName) return;
    if (!confirmIfUnsaved()) return;
    setPlayerName(nextName);
    loadSessionIntoForm(nextName, date, activeDiscipline);
  };

  const handleSwitchDate = (nextDate: string) => {
    if (nextDate === date) return;
    if (!confirmIfUnsaved()) return;
    setDate(nextDate);
    loadSessionIntoForm(playerName, nextDate, activeDiscipline);
  };

  const handleSwitchDiscipline = (nextDisc: DisciplineId) => {
    if (nextDisc === activeDiscipline) return;
    if (!confirmIfUnsaved()) return;
    setActiveDiscipline(nextDisc);
    loadSessionIntoForm(playerName, date, nextDisc);
  };

  const getModeLabel = (disc: DisciplineId, payload: ScoreRecord['payload']): string => {
    if (disc === 'felling') return '簡易方式';
    if (disc === 'chainFitting' || disc === 'combinedCuts' || disc === 'precisionBucking') {
      return `グループ${(payload as ChainFittingInput).group}`;
    }
    return 'クラス分けなし';
  };

  /** 現在の種目を保存（同日・同選手・同種目があれば重複させず上書き更新） */
  const handleSaveRecord = () => {
    if (isViewerOnly) {
      showToast('閲覧専用リンクのため保存できません');
      return;
    }
    if (!effectiveEditMode) {
      showToast('入力OFFのため保存できません');
      return;
    }
    const cleanName = playerName.trim();
    if (!cleanName) {
      showToast('選手を選択または登録してから保存してください');
      return;
    }

    // うっかり未入力の軽い確認（棄権・3分超過時は除外）
    const isExemptNoTime =
      (activeDiscipline === 'chainFitting' &&
        (currentPayload as ChainFittingInput).incompleteOrOver3Min) ||
      (activeDiscipline === 'limbing' && !(currentPayload as LimbingInput).finished);
    if (
      !isExemptNoTime &&
      currentPayload.time1 === null &&
      currentPayload.time2 === null &&
      !window.confirm('タイムが未入力です。このまま保存しますか？')
    ) {
      return;
    }
    if (
      activeDiscipline === 'felling' &&
      (currentPayload as FellingInput).deviationCm === null &&
      !window.confirm('伐倒方向のずれ（cm）が未入力です。このまま保存しますか？')
    ) {
      return;
    }

    const now = new Date().toISOString();
    // 万一 editingRecordId が空でも、同日×同選手×同種目があれば名寄せして重複保存を防ぐ
    const matched =
      (editingRecordId ? records.find((r) => r.id === editingRecordId) : null) ??
      findSessionRecord(records, cleanName, date, activeDiscipline);

    const record: ScoreRecord = {
      id: matched?.id ?? generateRecordId(),
      playerName: cleanName,
      date,
      eventName: eventName.trim() || (IS_TOURNAMENT ? 'NTC大会' : '練習'),
      competitionClass,
      discipline: activeDiscipline,
      payload: currentPayload,
      summary: {
        finalScore: currentResult.finalScore,
        earnedPoints: currentResult.earnedPoints,
        totalPenaltyPoints: currentResult.totalPenaltyPoints,
        avgTimeSec:
          currentResult.tieBreak.avgTimeSec !== null
            ? Math.round(currentResult.tieBreak.avgTimeSec * 10) / 10
            : null,
        disqualifiedZero: currentResult.disqualifiedZero,
        triggersChainZeroLink: currentResult.triggersChainZeroLink,
        modeLabel: getModeLabel(activeDiscipline, currentPayload),
      },
      memo: memo.trim(),
      createdAt: matched?.createdAt ?? now,
      updatedAt: now,
    };

    const nextList = upsertLocalRecord(record);
    setRecords(nextList);
    setPendingCount(loadPendingSyncIds().length);
    setEditingRecordId(record.id);
    setBaselineSnapshot(
      serializeDraftState(record.payload, record.memo, record.eventName, record.competitionClass)
    );

    saveLastProfile({
      playerName: cleanName,
      competitionClass,
      eventName: record.eventName,
      chainsawGroup:
        'group' in currentPayload ? (currentPayload as ChainFittingInput).group : 1,
    });

    // 次の選手（この種目が対象かつまだ未入力の人を優先、いなければ対象内の次の順）を案内
    let nextCandidate: string | null = null;
    const eligibleScoringPlayers = IS_TOURNAMENT
      ? scoringPlayers.filter((p) =>
          getEnabledDisciplinesForClass(eventConfig, p.competitionClass).includes(
            activeDiscipline
          )
        )
      : scoringPlayers;
    if (eligibleScoringPlayers.length >= 2) {
      const curIdx = eligibleScoringPlayers.findIndex((p) => p.name === cleanName);
      const start = curIdx >= 0 ? curIdx : -1;
      for (let offset = 1; offset < eligibleScoringPlayers.length; offset++) {
        const cand = eligibleScoringPlayers[(start + offset) % eligibleScoringPlayers.length];
        if (!findSessionRecord(nextList, cand.name, date, activeDiscipline)) {
          nextCandidate = cand.name;
          break;
        }
      }
      if (!nextCandidate && curIdx >= 0) {
        nextCandidate =
          eligibleScoringPlayers[(curIdx + 1) % eligibleScoringPlayers.length].name;
      }
    }

    if (matched) {
      showToast(
        `${cleanName}（${getDisciplineName(activeDiscipline)}）を ${record.summary.finalScore}点 で上書き保存しました`,
        matched,
        nextCandidate
      );
    } else {
      showToast(
        `${cleanName}（${getDisciplineName(activeDiscipline)}）を ${record.summary.finalScore}点 で保存しました`,
        null,
        nextCandidate
      );
    }

    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  /** 上書き直前のデータへ1タップで戻す */
  const handleUndoSave = () => {
    if (!undoPreviousRecord || isViewerOnly) return;
    const restored: ScoreRecord = {
      ...undoPreviousRecord,
      updatedAt: new Date().toISOString(),
    };
    const nextList = upsertLocalRecord(restored);
    setRecords(nextList);
    setPendingCount(loadPendingSyncIds().length);
    loadSessionIntoForm(restored.playerName, restored.date, restored.discipline, nextList);
    setUndoPreviousRecord(null);
    showToast('上書き前のデータに戻しました');
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleResetCurrentForm = () => {
    if (!effectiveEditMode) return;
    const prof = players.find((p) => p.name === playerName);
    setCurrentPayload(buildFreshPayload(activeDiscipline, prof));
    setMemo('');
    showToast('入力欄をクリアしました（保存ボタンを押すまで記録は書き換わりません）');
  };

  const handleEditRecord = (rec: ScoreRecord) => {
    if (isViewerOnly) {
      setDetailRecord(rec);
      return;
    }
    setPlayerName(rec.playerName);
    setDate(rec.date);
    setActiveDiscipline(rec.discipline);
    setCurrentPayload(rec.payload);
    setMemo(rec.memo);
    setEventName(rec.eventName);
    setCompetitionClass(rec.competitionClass);
    setEditingRecordId(rec.id);
    setBaselineSnapshot(
      serializeDraftState(rec.payload, rec.memo, rec.eventName, rec.competitionClass)
    );
    setActiveTab('input');
  };

  const handleDuplicateRecord = (rec: ScoreRecord) => {
    if (isViewerOnly) return;
    const today = getTodayIsoDate();
    setPlayerName(rec.playerName);
    setDate(today);
    setActiveDiscipline(rec.discipline);
    setCurrentPayload(rec.payload);
    setMemo(rec.memo);
    setEventName(rec.eventName);
    setCompetitionClass(rec.competitionClass);
    const existingToday = findSessionRecord(records, rec.playerName, today, rec.discipline);
    setEditingRecordId(existingToday?.id ?? null);
    setBaselineSnapshot(''); // 未保存として保存ボタンを押せる状態にする
    setActiveTab('input');
    showToast('今日の日付へ複製しました（「保存」で確定します）');
  };

  const handleDeleteRecord = (id: string) => {
    if (isViewerOnly || !effectiveEditMode) {
      showToast('入力OFFまたは閲覧専用のため削除できません');
      return;
    }
    const nextList = deleteLocalRecord(id);
    setRecords(nextList);
    setPendingCount(loadPendingSyncIds().length);
    if (editingRecordId === id) {
      loadSessionIntoForm(playerName, date, activeDiscipline, nextList);
    }
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleSavePlayer = (profile: PlayerProfile) => {
    if (isViewerOnly) return;
    const nextPlayers = upsertPlayer(profile);
    setPlayers(nextPlayers);
    setPlayerName(profile.name);
    loadSessionIntoForm(profile.name, date, activeDiscipline, records, nextPlayers);
    showToast(`選手「${profile.name}」を登録しました`);
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleDeletePlayer = (id: string) => {
    if (isViewerOnly || !effectiveEditMode) {
      showToast('入力OFFまたは閲覧専用のため削除できません');
      return;
    }
    const nextPlayers = deletePlayer(id);
    setPlayers(nextPlayers);
    if (players.find((p) => p.id === id)?.name === playerName) {
      const fallback = nextPlayers[0]?.name ?? '';
      setPlayerName(fallback);
      loadSessionIntoForm(fallback, date, activeDiscipline, records, nextPlayers);
    }
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleMovePlayerOrder = (
    id: string,
    direction: -1 | 1,
    onlyParticipating = false
  ) => {
    if (isViewerOnly) return;
    const pool = onlyParticipating
      ? players.filter((p) => isPlayerParticipating(p))
      : players;
    const nextPlayers = swapPlayerStartOrder(pool, id, direction);
    setPlayers(nextPlayers);
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  /** 採点画面のプルダウンに出す選手一覧（大会用は出場中＋選択日記録あり選手のみ） */
  const scoringPlayers = useMemo(() => {
    if (IS_PRACTICE) return players;
    const recordedNamesOnDate = new Set(
      records
        .filter((r) => !r.deleted && r.date === date)
        .map((r) => r.playerName.trim().toLowerCase())
    );
    return players.filter(
      (p) =>
        isPlayerParticipating(p) ||
        recordedNamesOnDate.has(p.name.trim().toLowerCase())
    );
  }, [players, records, date]);

  const handleSetParticipationMap = (updates: Record<string, boolean>) => {
    if (isViewerOnly) return;
    const nextPlayers = setPlayersParticipation(updates);
    setPlayers(nextPlayers);

    if (IS_TOURNAMENT && !hasUnsavedChanges) {
      const recordedNamesOnDate = new Set(
        records
          .filter((r) => !r.deleted && r.date === date)
          .map((r) => r.playerName.trim().toLowerCase())
      );
      const nextScoring = nextPlayers.filter(
        (p) =>
          isPlayerParticipating(p) ||
          recordedNamesOnDate.has(p.name.trim().toLowerCase())
      );
      if (playerName && !nextScoring.some((p) => p.name === playerName)) {
        const fallback = nextScoring[0]?.name ?? '';
        setPlayerName(fallback);
        loadSessionIntoForm(fallback, date, activeDiscipline, records, nextPlayers);
      } else if (!playerName && nextScoring[0]) {
        setPlayerName(nextScoring[0].name);
        loadSessionIntoForm(nextScoring[0].name, date, activeDiscipline, records, nextPlayers);
      }
    }

    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleAutoAssignStartOrders = () => {
    if (isViewerOnly) return;
    const nextPlayers = autoAssignParticipatingStartOrders();
    setPlayers(nextPlayers);
    showToast('出場中のメンバーに #1〜 の出走順を振りました');
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleSaveEventConfig = (next: TournamentEventConfig) => {
    if (isViewerOnly) return;
    const saved = saveTournamentEventConfig(next, true);
    setEventConfig(saved);
    showToast('クラス別の実施競技を更新しました');
    if (IS_TOURNAMENT && syncConfig.gasUrl && syncConfig.autoSync && navigator.onLine) {
      void runSync(syncConfig);
    }
  };

  const handleJumpToDiscipline = (
    disc: DisciplineId,
    pName: string,
    dStr: string,
    existing?: ScoreRecord
  ) => {
    if (isViewerOnly) {
      if (existing) setDetailRecord(existing);
      return;
    }
    if (existing) {
      handleEditRecord(existing);
    } else {
      const targetPlayer = pName || playerName;
      const targetDate = dStr || date;
      setPlayerName(targetPlayer);
      setDate(targetDate);
      setActiveDiscipline(disc);
      loadSessionIntoForm(targetPlayer, targetDate, disc);
      setActiveTab('input');
    }
  };

  const syncBadgeLabel = () => {
    if (!syncConfig.gasUrl) return '未連携';
    if (syncState === 'syncing') return '同期中...';
    if (syncState === 'offline') return `オフライン${pendingCount > 0 ? `(${pendingCount})` : ''}`;
    if (syncState === 'error') return '同期エラー';
    if (pendingCount > 0) return `未同期 ${pendingCount}件`;
    return '☁ 同期済み';
  };

  const detailStartOrder = detailRecord
    ? players.find(
        (p) => p.name.trim().toLowerCase() === detailRecord.playerName.trim().toLowerCase()
      )?.startOrder ?? null
    : null;

  const headerDisplayTitle =
    IS_TOURNAMENT && syncConfig.teamName.trim()
      ? syncConfig.teamName.trim()
      : VARIANT_META.appTitle;

  return (
    <div className="app-shell">
      {/* 上部固定エリア（ヘッダー＋メインメニュータブ：右下のNetlifyバッジと重ならない配置） */}
      <div className="sticky-top-bar no-print">
        <header className="top-header">
          <div className="top-header-row">
            <h1 className="app-title">
              <span>{VARIANT_META.headerIcon}</span>
              <span>{headerDisplayTitle}</span>
              <span className="app-badge">{VARIANT_META.badgeLabel}</span>
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {isViewerOnly ? (
                <span className="role-chip viewer">👁 閲覧専用</span>
              ) : (
                <button
                  type="button"
                  className={`edit-toggle-btn ${effectiveEditMode ? 'on' : 'off'}`}
                  onClick={() => toggleEditMode()}
                  aria-pressed={effectiveEditMode}
                  title="誤入力防止のための入力ON/OFF切替"
                >
                  {effectiveEditMode ? '✏️ 入力ON' : '🔒 入力OFF'}
                </button>
              )}
              {IS_TOURNAMENT && (
                <button
                  type="button"
                  className={`sync-pill ${syncState}`}
                  onClick={() => {
                    if (syncConfig.gasUrl) void runSync(syncConfig, false, true);
                    else setActiveTab('settings');
                  }}
                >
                  {syncBadgeLabel()}
                </button>
              )}
            </div>
          </div>
          {IS_TOURNAMENT ? (
            <div className="top-header-sub">
              {isViewerOnly
                ? '閲覧専用モード（リアルタイム速報表示）'
                : syncConfig.teamName
                  ? `記録係モード ／ ${syncConfig.teamName}`
                  : 'NTC大会共有アプリ（記録係モード）'}
            </div>
          ) : (
            <div className="top-header-sub">
              非公式・個人練習ツール ／ 端末内保存専用（外部送信なし）
            </div>
          )}
        </header>

        {/* 上部メインナビゲーション（練習用4タブ / 大会入力係5タブ / 大会閲覧専用4タブ） */}
        <nav
          className={`top-nav ${IS_TOURNAMENT && !isViewerOnly ? 'nav-5' : ''}`}
          aria-label="メインメニュー"
        >
          {IS_TOURNAMENT && (
            <button
              type="button"
              className={`nav-btn ${activeTab === 'board' ? 'active' : ''}`}
              onClick={() => setActiveTab('board')}
            >
              <span className="nav-icon">📊</span>
              <span>ライブ</span>
            </button>
          )}
          {!isViewerOnly && (
            <button
              type="button"
              className={`nav-btn ${activeTab === 'input' ? 'active' : ''}`}
              onClick={() => setActiveTab('input')}
            >
              <span className="nav-icon">🧮</span>
              <span>採点</span>
            </button>
          )}
          <button
            type="button"
            className={`nav-btn ${activeTab === 'summary' ? 'active' : ''}`}
            onClick={() => setActiveTab('summary')}
          >
            <span className="nav-icon">🏆</span>
            <span>{isViewerOnly ? '個人総合' : '総合'}</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <span className="nav-icon">{IS_PRACTICE ? '📊' : '📚'}</span>
            <span>{IS_PRACTICE ? '分析・履歴' : '履歴'}</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span className="nav-icon">{IS_PRACTICE ? '⚙️' : '☁'}</span>
            <span>{IS_PRACTICE ? '選手・設定' : isViewerOnly ? '接続・設定' : '共有・設定'}</span>
          </button>
        </nav>
      </div>

      {/* トースト通知（上書き時の「元に戻す」付き） */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 114,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 55,
            width: '92%',
            maxWidth: 460,
          }}
        >
          <div className="alert alert-success" style={{ boxShadow: 'var(--shadow-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ flex: 1, minWidth: 160 }}>{toast}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {nextPlayerAfterSave && (
                  <button
                    type="button"
                    className="btn btn-forest btn-sm"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={() => {
                      const target = nextPlayerAfterSave;
                      setToast('');
                      setNextPlayerAfterSave(null);
                      setUndoPreviousRecord(null);
                      handleSwitchPlayer(target);
                    }}
                  >
                    ▶ 次: {nextPlayerAfterSave}へ
                  </button>
                )}
                {undoPreviousRecord && !isViewerOnly && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ background: '#ffffff', whiteSpace: 'nowrap' }}
                    onClick={handleUndoSave}
                  >
                    元に戻す
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* メイン領域 */}
      <main className="main-content">
        {IS_TOURNAMENT && activeTab === 'board' && (
          <TournamentBoardView
            records={records}
            players={players}
            eventConfig={eventConfig}
            defaultDate={date}
            todayDate={initialDate}
            totalRegisteredPlayers={players.length}
            syncConfig={syncConfig}
            syncState={syncState}
            isViewerOnly={isViewerOnly}
            onManualSync={() => void runSync(syncConfig, false, true)}
            onToggleAutoRefresh={(sec) => {
              const next = { ...syncConfig, autoRefreshSec: sec };
              saveSyncConfig(next);
              setSyncConfig(next);
              showToast(
                sec > 0 ? `自動更新を ${sec}秒ごとに設定しました` : '自動更新をOFFにしました'
              );
            }}
            onJumpToDiscipline={handleJumpToDiscipline}
            onInspectRecord={(rec) => setDetailRecord(rec)}
            onOpenSettings={() => setActiveTab('settings')}
            onOpenEntrySelect={() => setEntryModalOpen(true)}
            onOpenDisciplinesConfig={() => setDisciplinesModalOpen(true)}
          />
        )}

        {activeTab === 'input' && !isViewerOnly && (
          <>
            {IS_PRACTICE && !guideDismissed && (
              <section className="card welcome-guide-card" aria-label="はじめての方へ">
                <div className="welcome-guide-head">
                  <strong>👋 はじめての方へ（かんたん3ステップ）</strong>
                  <span className="chip">非公式・練習用</span>
                </div>
                <ol className="welcome-step-list">
                  <li>
                    <span className="welcome-step-num">1</span>
                    <span>
                      <strong>選手を登録</strong>：下の「＋ 選手登録」から自分の名前を登録（複数人でもOK）
                    </span>
                  </li>
                  <li>
                    <span className="welcome-step-num">2</span>
                    <span>
                      <strong>入力ONにして採点</strong>：右上の「🔒 入力OFF」をタップして「✏️ 入力ON」に切り替え、数値を入力して保存
                    </span>
                  </li>
                  <li>
                    <span className="welcome-step-num">3</span>
                    <span>
                      <strong>ホーム画面に追加</strong>：ブラウザメニューから「ホーム画面に追加」すると、電波の届かない山でもオフラインで使えます
                    </span>
                  </li>
                </ol>
                <p className="welcome-guide-note">
                  ※ 入力データは端末内のみに保存され、外部へ送信されません（JLC非公式ツール）。
                </p>
                <div className="welcome-guide-actions">
                  {players.length === 0 && (
                    <button
                      type="button"
                      className="btn btn-forest btn-sm"
                      onClick={() => {
                        setEditingPlayer(null);
                        setPlayerModalOpen(true);
                      }}
                    >
                      ＋ 最初の選手を登録
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={handleDismissGuide}
                  >
                    閉じる（今後は非表示）
                  </button>
                </div>
              </section>
            )}

            <ScoreHeaderBar
              players={scoringPlayers}
              records={records}
              activeDiscipline={activeDiscipline}
              playerName={playerName}
              date={date}
              eventName={eventName}
              competitionClass={competitionClass}
              editMode={effectiveEditMode}
              readOnly={isViewerOnly}
              totalRegisteredCount={players.length}
              editingRecordId={editingRecordId}
              hasUnsavedChanges={hasUnsavedChanges}
              onSelectPlayer={handleSwitchPlayer}
              onOpenNewPlayer={() => {
                setEditingPlayer(null);
                setPlayerModalOpen(true);
              }}
              onOpenEntrySelect={() => setEntryModalOpen(true)}
              onChangeDate={handleSwitchDate}
              onChangeEventName={setEventName}
              onChangeClass={setCompetitionClass}
            />

            {/* 実施競技切替タブ（閲覧中でも自由切替可） */}
            <div
              className="discipline-tabs"
              role="tablist"
              aria-label="競技種目選択"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, visibleDisciplineTabs.length)}, minmax(0, 1fr))`,
              }}
            >
              {visibleDisciplineTabs.map((d) => {
                const done = Boolean(findSessionRecord(records, playerName, date, d.id));
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="tab"
                    aria-selected={activeDiscipline === d.id}
                    className={`discipline-tab ${activeDiscipline === d.id ? 'active' : ''}`}
                    onClick={() => handleSwitchDiscipline(d.id)}
                  >
                    <span>
                      {done ? '✓ ' : ''}
                      {d.shortName}
                    </span>
                    <span className="discipline-tab-sub">{d.maxHint}</span>
                  </button>
                );
              })}
            </div>

            {/* 入力フォーム本体（入力はロックしつつ、アコーディオンや図解の閲覧確認は可能） */}
            {activeDiscipline === 'felling' && (
              <FellingForm
                value={currentPayload as FellingInput}
                result={currentResult}
                disabled={!effectiveEditMode}
                onChange={setCurrentPayload}
                onOpenStopwatch={() => effectiveEditMode && setStopwatchOpen(true)}
              />
            )}
            {activeDiscipline === 'chainFitting' && (
              <ChainFittingForm
                value={currentPayload as ChainFittingInput}
                result={currentResult}
                disabled={!effectiveEditMode}
                onChange={setCurrentPayload}
                onOpenStopwatch={() => effectiveEditMode && setStopwatchOpen(true)}
              />
            )}
            {activeDiscipline === 'combinedCuts' && (
              <CombinedCutsForm
                value={currentPayload as CombinedCutsInput}
                result={currentResult}
                disabled={!effectiveEditMode}
                onChange={setCurrentPayload}
                onOpenStopwatch={() => effectiveEditMode && setStopwatchOpen(true)}
              />
            )}
            {activeDiscipline === 'precisionBucking' && (
              <PrecisionBuckingForm
                value={currentPayload as PrecisionBuckingInput}
                result={currentResult}
                disabled={!effectiveEditMode}
                onChange={setCurrentPayload}
                onOpenStopwatch={() => effectiveEditMode && setStopwatchOpen(true)}
              />
            )}
            {activeDiscipline === 'limbing' && (
              <LimbingForm
                value={currentPayload as LimbingInput}
                result={currentResult}
                disabled={!effectiveEditMode}
                onChange={setCurrentPayload}
                onOpenStopwatch={() => effectiveEditMode && setStopwatchOpen(true)}
              />
            )}

            {/* メモ欄 */}
            <fieldset className="locked-fieldset" disabled={!effectiveEditMode}>
              <div className="card">
                <label className="field">
                  <span className="field-label">振り返りメモ（チェンソー機種・改善点など）</span>
                  <textarea
                    className="textarea"
                    rows={2}
                    placeholder="例: 受け口が浅めだった／ソーチェン張りOK"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                  />
                </label>
              </div>
            </fieldset>
          </>
        )}

        {activeTab === 'summary' && (
          <SummaryView
            records={records}
            players={players}
            eventConfig={IS_TOURNAMENT ? eventConfig : undefined}
            defaultPlayerName={playerName}
            defaultDate={date}
            todayDate={initialDate}
            readOnly={isViewerOnly}
            onJumpToDiscipline={handleJumpToDiscipline}
            onInspectRecord={(rec) => setDetailRecord(rec)}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            records={records}
            editMode={effectiveEditMode}
            readOnly={isViewerOnly}
            onEdit={handleEditRecord}
            onInspect={(rec) => setDetailRecord(rec)}
            onDuplicate={handleDuplicateRecord}
            onDelete={handleDeleteRecord}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            records={records}
            players={players}
            editMode={effectiveEditMode}
            isViewerOnly={isViewerOnly}
            pendingSyncCount={pendingCount}
            syncConfig={syncConfig}
            eventConfig={IS_TOURNAMENT ? eventConfig : undefined}
            onUpdateSyncConfig={(cfg) => {
              saveSyncConfig(cfg);
              setSyncConfig(cfg);
            }}
            onRecordsReplaced={(merged) => {
              setRecords(merged);
              const syncedPlayers = syncPlayersFromRecords(merged);
              setPlayers(syncedPlayers);
              setPendingCount(loadPendingSyncIds().length);
            }}
            onPlayersReplaced={(nextPlayers) => setPlayers(nextPlayers)}
            onEventConfigReplaced={setEventConfig}
            onOpenNewPlayer={() => {
              setEditingPlayer(null);
              setPlayerModalOpen(true);
            }}
            onOpenEntrySelect={() => setEntryModalOpen(true)}
            onOpenDisciplinesConfig={
              IS_TOURNAMENT ? () => setDisciplinesModalOpen(true) : undefined
            }
            onEditPlayer={(pl) => {
              setEditingPlayer(pl);
              setPlayerModalOpen(true);
            }}
            onDeletePlayer={handleDeletePlayer}
            onMovePlayerOrder={handleMovePlayerOrder}
            onTogglePlayerParticipating={(id, next) =>
              handleSetParticipationMap({ [id]: next })
            }
            onReopenGuide={IS_PRACTICE ? handleReopenGuide : undefined}
          />
        )}

        {/* アプリ下部の控えめな非公式・プライバシー表記フッター */}
        <footer className="app-footer no-print">
          <div>
            {IS_PRACTICE
              ? `JLC非公式・個人練習ツール（${RULE_EDITION}・v${APP_VERSION}）／ データは端末内のみ保存（外部送信なし）`
              : `JLC非公式・大会運営補助ツール（${RULE_EDITION}・v${APP_VERSION}）`}
          </div>
          <button
            type="button"
            className="app-footer-link"
            onClick={handleOpenAboutSection}
          >
            免責・プライバシーを確認
          </button>
        </footer>
      </main>

      {/* 採点タブのみリアルタイム得点バーを表示（閲覧専用では非表示） */}
      {activeTab === 'input' && !isViewerOnly && (
        <FloatingScoreBar
          disciplineName={getDisciplineName(activeDiscipline)}
          result={currentResult}
          editMode={effectiveEditMode}
          isEditing={Boolean(editingRecordId)}
          previousScore={existingRecord?.summary.finalScore ?? null}
          hasUnsavedChanges={hasUnsavedChanges}
          hasPlayerSelected={Boolean(playerName.trim())}
          onEnableEdit={() => toggleEditMode(true)}
          onSave={handleSaveRecord}
          onResetForm={handleResetCurrentForm}
        />
      )}

      {/* 内蔵ストップウォッチ */}
      <StopwatchModal
        open={stopwatchOpen && !isViewerOnly}
        discipline={activeDiscipline}
        onClose={() => setStopwatchOpen(false)}
        onApplyTime1={(sec) =>
          effectiveEditMode && setCurrentPayload({ ...currentPayload, time1: sec })
        }
        onApplyTime2={(sec) =>
          effectiveEditMode && setCurrentPayload({ ...currentPayload, time2: sec })
        }
      />

      {/* 選手登録・編集モーダル */}
      <PlayerQuickModal
        open={playerModalOpen && !isViewerOnly}
        initialPlayer={editingPlayer}
        onClose={() => setPlayerModalOpen(false)}
        onSave={handleSavePlayer}
      />

      {/* 出場メンバー選択モーダル（大会用） */}
      {IS_TOURNAMENT && (
        <EntrySelectModal
          open={entryModalOpen && !isViewerOnly}
          players={players}
          onClose={() => setEntryModalOpen(false)}
          onSetParticipationMap={handleSetParticipationMap}
          onMovePlayerOrder={(id, dir) => handleMovePlayerOrder(id, dir, true)}
          onAutoAssignStartOrders={handleAutoAssignStartOrders}
          onOpenNewPlayer={() => {
            setEditingPlayer(null);
            setPlayerModalOpen(true);
          }}
        />
      )}

      {/* クラス別 実施競技設定モーダル（大会用） */}
      {IS_TOURNAMENT && (
        <ClassDisciplinesModal
          open={disciplinesModalOpen && !isViewerOnly}
          config={eventConfig}
          onClose={() => setDisciplinesModalOpen(false)}
          onSave={handleSaveEventConfig}
        />
      )}

      {/* 記録詳細モーダル（閲覧専用＆大会ボード用） */}
      <ScoreDetailModal
        record={detailRecord}
        startOrder={detailStartOrder}
        canEdit={!isViewerOnly}
        onClose={() => setDetailRecord(null)}
        onEditInInput={(rec) => handleEditRecord(rec)}
      />
    </div>
  );
};
