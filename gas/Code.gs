/**
 * JLC得点計算アプリ（NTC大会ライブ用）Google Apps Script (GAS) バックエンド
 *
 * 【設置方法】
 * 1. Googleスプレッドシートを新規作成し、「拡張機能」→「Apps Script」を開く。
 * 2. このファイルの中身をすべて貼り付けて保存する。
 * 3. （推奨）書き込みロックをかける場合は下の EDITOR_PASSCODE に審判・記録係用の合言葉を設定する。
 *    （閲覧専用リンクしか持っていない人からの書き込みをサーバー側で完全にブロックできます）
 * 4. 右上「デプロイ」→「デプロイを管理」（初回は「新しいデプロイ」）→ 種類「ウェブアプリ」
 *    - 次のユーザーとして実行: 自分
 *    - アクセスできるユーザー: 全員
 * 5. 発行されたURLを大会アプリの設定画面に貼り付け、「閲覧専用リンク」「入力係用リンク」を共有する。
 */

var SHEET_NAME = 'JLCスコア記録';
var PLAYERS_SHEET_NAME = 'JLC選手名簿';
var CONFIG_SHEET_NAME = 'JLC大会設定';

// 閲覧用の合言葉（選手・観客も使うため空文字 '' でも可。設定時は閲覧リンクにも含まれます）
var VIEWER_PASSCODE = '';
// 入力係（審判・記録係）専用の書き込み合言葉（空文字 '' の場合は合言葉なしで書き込み可）
var EDITOR_PASSCODE = '';
// 旧版との互換用（旧版設定を引き継ぐ場合のみ使用）
var TEAM_PASSCODE = '';

var HEADERS = [
  'ID',
  '日付',
  '大会・練習名',
  '選手名',
  'クラス',
  '種目',
  '方式・グループ',
  '平均タイム(秒)',
  '基礎+技術点',
  'ペナルティ合計',
  '最終得点',
  'メモ',
  '削除フラグ',
  '更新日時',
  'JSONデータ',
];

var PLAYER_HEADERS = [
  'ID',
  '選手名',
  'クラス',
  'よく使うグループ',
  'メモ',
  '削除フラグ',
  '更新日時',
  'JSONデータ',
];

var CONFIG_HEADERS = ['キー', '更新日時', 'JSONデータ'];

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#143624').setFontColor('#ffffff');
  }
  return sheet;
}

function getOrCreatePlayersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(PLAYERS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PLAYERS_SHEET_NAME);
    sheet.getRange(1, 1, 1, PLAYER_HEADERS.length).setValues([PLAYER_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, PLAYER_HEADERS.length).setFontWeight('bold').setBackground('#1e4d34').setFontColor('#ffffff');
  }
  return sheet;
}

function getOrCreateConfigSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_SHEET_NAME);
    sheet.getRange(1, 1, 1, CONFIG_HEADERS.length).setValues([CONFIG_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, CONFIG_HEADERS.length).setFontWeight('bold').setBackground('#0f2447').setFontColor('#ffffff');
  }
  return sheet;
}

/** 読み込み権限チェック（閲覧用または入力係用の合言葉が一致すれば許可） */
function checkReadPasscode_(passcode, editorPasscode) {
  var readSecret = String(VIEWER_PASSCODE || TEAM_PASSCODE || '');
  var writeSecret = String(EDITOR_PASSCODE || '');
  if (!readSecret && !writeSecret) return true;
  if (!readSecret) return true;
  if (String(passcode || '') === readSecret) return true;
  if (writeSecret && String(editorPasscode || '') === writeSecret) return true;
  return false;
}

/** 書き込み権限チェック（閲覧専用は拒否、EDITOR_PASSCODE設定時は一致必須） */
function checkWritePasscode_(editorPasscode, legacyPasscode, role) {
  if (String(role || '') === 'viewer') {
    return false;
  }
  var writeSecret = String(EDITOR_PASSCODE || '');
  if (writeSecret) {
    return (
      String(editorPasscode || '') === writeSecret ||
      String(legacyPasscode || '') === writeSecret
    );
  }
  var legacySecret = String(TEAM_PASSCODE || '');
  if (legacySecret) {
    return (
      String(legacyPasscode || '') === legacySecret ||
      String(editorPasscode || '') === legacySecret
    );
  }
  return true;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** スプレッドシートがISO文字列をDate型へ自動変換しても正しく時刻比較するための変換 */
function toTimeMs_(val) {
  if (!val) return 0;
  if (Object.prototype.toString.call(val) === '[object Date]') {
    var t = val.getTime();
    return isNaN(t) ? 0 : t;
  }
  var parsed = Date.parse(String(val));
  return isNaN(parsed) ? 0 : parsed;
}

function disciplineJa_(id) {
  var map = {
    felling: '伐倒競技',
    chainFitting: 'ソーチェン着脱',
    combinedCuts: '丸太合わせ輪切り',
    precisionBucking: '接地丸太輪切り',
    limbing: '枝払い競技',
  };
  return map[id] || id;
}

/** GET: 記録一覧を取得 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!checkReadPasscode_(params.passcode, params.editorPasscode)) {
      return jsonResponse_({ ok: false, error: '閲覧用の合言葉が一致しません' });
    }
    var sheet = getOrCreateSheet_();
    var lastRow = sheet.getLastRow();
    var records = [];
    if (lastRow >= 2) {
      // 15列目（JSONデータ）から完全なレコードを復元
      var values = sheet.getRange(2, 15, lastRow - 1, 1).getValues();
      for (var i = 0; i < values.length; i++) {
        var rawJson = values[i][0];
        if (!rawJson) continue;
        try {
          records.push(JSON.parse(rawJson));
        } catch (parseErr) {
          // 破損行はスキップ
        }
      }
    }
    var playersSheet = getOrCreatePlayersSheet_();
    var pLastRow = playersSheet.getLastRow();
    var players = [];
    if (pLastRow >= 2) {
      var pRows = playersSheet.getRange(2, 1, pLastRow - 1, PLAYER_HEADERS.length).getValues();
      for (var p = 0; p < pRows.length; p++) {
        var row = pRows[p];
        var pJson = row[7];
        if (pJson) {
          try {
            players.push(JSON.parse(pJson));
            continue;
          } catch (parseErr2) {}
        }
        // 8列目(JSON)が空でも、2列目(選手名)が手入力されていればA〜G列から補完する
        var rawName = String(row[1] || '').trim();
        if (rawName) {
          var rawClass = String(row[2] || '').trim();
          var validClass =
            rawClass === 'プロフェッショナル' ||
            rawClass === 'ジュニア(U24)' ||
            rawClass === 'レディース'
              ? rawClass
              : 'プロフェッショナル';
          var updMs = toTimeMs_(row[6]);
          players.push({
            id: String(row[0] || '').trim() || ('sheet_row_' + (p + 2)),
            name: rawName,
            competitionClass: validClass,
            chainsawGroup: Number(row[3]) === 2 ? 2 : 1,
            startOrder: null,
            participating: true,
            note: String(row[4] || ''),
            deleted: String(row[5] || '').trim() === '削除',
            updatedAt: updMs > 0 ? new Date(updMs).toISOString() : new Date().toISOString(),
          });
        }
      }
    }
    var eventConfig = null;
    var cfgSheet = getOrCreateConfigSheet_();
    var cLastRow = cfgSheet.getLastRow();
    if (cLastRow >= 2) {
      var cRows = cfgSheet.getRange(2, 1, cLastRow - 1, CONFIG_HEADERS.length).getValues();
      for (var ci = 0; ci < cRows.length; ci++) {
        if (String(cRows[ci][0] || '').trim() === 'eventConfig' && cRows[ci][2]) {
          try {
            eventConfig = JSON.parse(cRows[ci][2]);
          } catch (parseErr3) {}
          break;
        }
      }
    }
    return jsonResponse_({
      ok: true,
      records: records,
      players: players,
      eventConfig: eventConfig,
      writeProtected: Boolean(EDITOR_PASSCODE),
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/** POST: レコード一括追加・更新 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    if (!checkWritePasscode_(body.editorPasscode, body.passcode, body.role)) {
      return jsonResponse_({
        ok: false,
        error: '書き込み権限がありません（閲覧専用リンクからは保存できません）',
      });
    }
    var incoming = body.records || [];
    if (!Array.isArray(incoming)) {
      return jsonResponse_({ ok: false, error: 'records配列が不正です' });
    }

    var sheet = getOrCreateSheet_();
    var lastRow = sheet.getLastRow();
    var idToRow = {};
    var existingUpdatedAt = {};

    if (lastRow >= 2) {
      var idValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      var updValues = sheet.getRange(2, 14, lastRow - 1, 1).getValues();
      for (var i = 0; i < idValues.length; i++) {
        var rid = String(idValues[i][0] || '');
        if (rid) {
          idToRow[rid] = i + 2;
          existingUpdatedAt[rid] = toTimeMs_(updValues[i][0]);
        }
      }
    }

    var appendRows = [];
    var updatedCount = 0;

    for (var j = 0; j < incoming.length; j++) {
      var rec = incoming[j];
      if (!rec || !rec.id) continue;
      // 既存データの方が新しければ上書きしない（Date型変換にも対応）
      if (existingUpdatedAt[rec.id] && existingUpdatedAt[rec.id] > toTimeMs_(rec.updatedAt)) {
        continue;
      }
      var sum = rec.summary || {};
      var rowData = [
        rec.id,
        rec.date || '',
        rec.eventName || '',
        rec.playerName || '',
        rec.competitionClass || '',
        disciplineJa_(rec.discipline),
        sum.modeLabel || '',
        sum.avgTimeSec !== null && sum.avgTimeSec !== undefined ? sum.avgTimeSec : '',
        sum.earnedPoints || 0,
        sum.totalPenaltyPoints || 0,
        sum.finalScore || 0,
        rec.memo || '',
        rec.deleted ? '削除' : '',
        rec.updatedAt || '',
        JSON.stringify(rec),
      ];

      var targetRow = idToRow[rec.id];
      if (targetRow) {
        sheet.getRange(targetRow, 1, 1, HEADERS.length).setValues([rowData]);
      } else {
        appendRows.push(rowData);
      }
      updatedCount++;
    }

    if (appendRows.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appendRows.length, HEADERS.length).setValues(appendRows);
    }

    // 選手マスタの同期（存在する場合）
    var incomingPlayers = body.players || [];
    if (Array.isArray(incomingPlayers) && incomingPlayers.length > 0) {
      var pSheet = getOrCreatePlayersSheet_();
      var pLast = pSheet.getLastRow();
      var pIdToRow = {};
      var pUpdMap = {};
      if (pLast >= 2) {
        var pIdVals = pSheet.getRange(2, 1, pLast - 1, 1).getValues();
        var pUpdVals = pSheet.getRange(2, 7, pLast - 1, 1).getValues();
        for (var pi = 0; pi < pIdVals.length; pi++) {
          var pid = String(pIdVals[pi][0] || '');
          if (pid) {
            pIdToRow[pid] = pi + 2;
            pUpdMap[pid] = toTimeMs_(pUpdVals[pi][0]);
          }
        }
      }
      var appendPlayers = [];
      for (var pj = 0; pj < incomingPlayers.length; pj++) {
        var pl = incomingPlayers[pj];
        if (!pl || !pl.id) continue;
        if (pUpdMap[pl.id] && pUpdMap[pl.id] > toTimeMs_(pl.updatedAt)) continue;
        var pRow = [
          pl.id,
          pl.name || '',
          pl.competitionClass || '',
          pl.chainsawGroup || 1,
          pl.note || '',
          pl.deleted ? '削除' : '',
          pl.updatedAt || '',
          JSON.stringify(pl),
        ];
        if (pIdToRow[pl.id]) {
          pSheet.getRange(pIdToRow[pl.id], 1, 1, PLAYER_HEADERS.length).setValues([pRow]);
        } else {
          appendPlayers.push(pRow);
        }
      }
      if (appendPlayers.length > 0) {
        pSheet.getRange(pSheet.getLastRow() + 1, 1, appendPlayers.length, PLAYER_HEADERS.length).setValues(appendPlayers);
      }
    }

    // クラス別実施競技設定の同期（存在する場合）
    var incomingConfig = body.eventConfig;
    if (incomingConfig && incomingConfig.classDisciplines) {
      var cfgSheet = getOrCreateConfigSheet_();
      var cLast = cfgSheet.getLastRow();
      var targetCfgRow = null;
      var existingCfgTime = 0;
      if (cLast >= 2) {
        var cfgRows = cfgSheet.getRange(2, 1, cLast - 1, CONFIG_HEADERS.length).getValues();
        for (var cIdx = 0; cIdx < cfgRows.length; cIdx++) {
          if (String(cfgRows[cIdx][0] || '').trim() === 'eventConfig') {
            targetCfgRow = cIdx + 2;
            existingCfgTime = toTimeMs_(cfgRows[cIdx][1]);
            break;
          }
        }
      }
      var incomingCfgTime = toTimeMs_(incomingConfig.updatedAt);
      if (!existingCfgTime || incomingCfgTime >= existingCfgTime) {
        var cfgRowData = [
          'eventConfig',
          incomingConfig.updatedAt || new Date().toISOString(),
          JSON.stringify(incomingConfig),
        ];
        if (targetCfgRow) {
          cfgSheet.getRange(targetCfgRow, 1, 1, CONFIG_HEADERS.length).setValues([cfgRowData]);
        } else {
          cfgSheet.getRange(cfgSheet.getLastRow() + 1, 1, 1, CONFIG_HEADERS.length).setValues([cfgRowData]);
        }
      }
    }

    return jsonResponse_({ ok: true, count: updatedCount });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
