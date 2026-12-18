/**
 * RTI QuickLog - Google Apps Script Web App 後端（B 方案：Google Sheets + Drive 私有共筆）
 *
 * 安全設計原則：
 * 1. 所有請求必須攜帶有效的 Google ID Token，由後端呼叫 Google tokeninfo 端點驗證。
 * 2. 每個個案皆驗證請求者 Email 是否位於該個案的 collaborators 白名單中，否則回傳 403。
 * 3. 照片讀取時同時驗證「照片確實屬於該個案」，防止以他案 fileId 越權讀取。
 * 4. Drive 照片僅存於專用資料夾，維持 PRIVATE 權限，不產生公開連結。
 * 5. 所有寫入動作皆以 LockService 排隊，避免多位老師同時同步造成資料重複或覆蓋。
 * 6. 嚴格禁止寫入學生真實姓名與身分證字號欄位。
 */

var SHEET_CASES = 'Cases';
var SHEET_LOGS = 'Logs';
var SHEET_PHOTOS = 'Photos';
var DRIVE_FOLDER_NAME = 'RTI_QuickLog_Private_Photos';

// 模式 A（開發者製作一鍵複製範本時填寫一次即可；若留空則改讀指令碼屬性 GOOGLE_CLIENT_ID）
var DEFAULT_GOOGLE_CLIENT_ID = '';

var LOG_HEADERS = [
  'logId', 'caseId', 'authorEmail', 'authorRole', 'occurredAt', 'contextTag',
  'category', 'behaviorTagIdsJson', 'strategyTagIdsJson', 'response',
  'durationMinutes', 'note', 'photoFileIdsJson', 'updatedAt', 'deletedAt'
];

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var idToken = body.idToken || '';
    var action = body.action || '';

    var user = verifyGoogleIdToken_(idToken);
    if (!user) {
      return jsonResponse_(401, { ok: false, error: 'Google 登入已過期或驗證失敗，請重新登入。' });
    }

    var ss = getOrInitSpreadsheet_();

    switch (action) {
      case 'ping':
        return jsonResponse_(200, { ok: true, email: user.email });
      case 'listCases':
        return handleListCases_(ss, user.email);
      case 'upsertCase':
        return withLock_(function () { return handleUpsertCase_(ss, user.email, body.caseData); });
      case 'syncLogs':
        return withLock_(function () {
          return handleSyncLogs_(ss, user.email, body.caseId, body.logs || []);
        });
      case 'uploadPhoto':
        return withLock_(function () {
          return handleUploadPhoto_(ss, user.email, body.caseId, body.fileName, body.mimeType, body.dataBase64);
        });
      case 'getPhoto':
        return handleGetPhoto_(ss, user.email, body.caseId, body.driveFileId);
      default:
        return jsonResponse_(400, { ok: false, error: '未知的 API 動作：' + action });
    }
  } catch (err) {
    return jsonResponse_(500, { ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return jsonResponse_(200, {
    ok: true,
    service: 'RTI Quick GAS Backend',
    message: '請透過前端應用以 POST 方式攜帶 Google ID Token 呼叫此端點。',
  });
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return jsonResponse_(503, { ok: false, error: '雲端正忙碌（其他老師正在同步），請稍後再試。' });
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(status, payload) {
  payload.status = status;
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifyGoogleIdToken_(idToken) {
  if (!idToken) return null;
  var cache = CacheService.getScriptCache();
  var cacheKey = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)
  ).slice(0, 40);
  var cached = cache.get(cacheKey);
  if (cached) return JSON.parse(cached);

  var resp = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true }
  );
  if (resp.getResponseCode() !== 200) return null;

  var info = JSON.parse(resp.getContentText());
  if (!info || !info.email || String(info.email_verified) !== 'true') return null;

  var expectedClientId =
    PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID') ||
    DEFAULT_GOOGLE_CLIENT_ID;
  if (expectedClientId && info.aud !== expectedClientId) return null;

  var user = { email: String(info.email).trim().toLowerCase(), name: info.name || '' };
  cache.put(cacheKey, JSON.stringify(user), 300);
  return user;
}

function getOrInitSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var sheetId = props.getProperty('SPREADSHEET_ID');
  var ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    ss = SpreadsheetApp.create('RTI_QuickLog_Database');
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }

  if (!ss.getSheetByName(SHEET_CASES)) {
    var cs = ss.insertSheet(SHEET_CASES);
    cs.appendRow(['caseId', 'codeName', 'gradeLevel', 'templateId', 'collaboratorsJson', 'createdAt', 'updatedAt']);
  }
  var ls = ss.getSheetByName(SHEET_LOGS);
  if (!ls) {
    ls = ss.insertSheet(SHEET_LOGS);
    ls.appendRow(LOG_HEADERS);
  } else if (ls.getLastColumn() < LOG_HEADERS.length) {
    // 舊版資料表升級：補上 deletedAt 欄
    ls.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
  }
  if (!ss.getSheetByName(SHEET_PHOTOS)) {
    var ps = ss.insertSheet(SHEET_PHOTOS);
    ps.appendRow(['driveFileId', 'caseId', 'uploaderEmail', 'createdAt']);
  }
  return ss;
}

function readAllCases_(ss) {
  var sheet = ss.getSheetByName(SHEET_CASES);
  var rows = sheet.getDataRange().getValues();
  var list = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0]) continue;
    list.push({
      rowIndex: i + 1,
      caseId: String(r[0]),
      codeName: String(r[1]),
      gradeLevel: Number(r[2]) || 1,
      templateId: String(r[3] || 'general'),
      collaborators: JSON.parse(r[4] || '[]').map(function (e) { return String(e).toLowerCase(); }),
      createdAt: String(r[5] || ''),
      updatedAt: String(r[6] || ''),
    });
  }
  return list;
}

function findCase_(ss, caseId) {
  var all = readAllCases_(ss);
  for (var i = 0; i < all.length; i++) {
    if (all[i].caseId === caseId) return all[i];
  }
  return null;
}

function publicCase_(c) {
  return {
    caseId: c.caseId,
    codeName: c.codeName,
    gradeLevel: c.gradeLevel,
    templateId: c.templateId,
    collaborators: c.collaborators,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function isAuthorizedForCase_(caseObj, email) {
  if (!caseObj) return false;
  return caseObj.collaborators.indexOf(email.toLowerCase()) !== -1;
}

function handleListCases_(ss, email) {
  var allowed = readAllCases_(ss)
    .filter(function (c) { return isAuthorizedForCase_(c, email); })
    .map(publicCase_);
  return jsonResponse_(200, { ok: true, cases: allowed });
}

function handleUpsertCase_(ss, email, caseData) {
  if (!caseData || !caseData.caseId || !caseData.codeName) {
    return jsonResponse_(400, { ok: false, error: '缺少必要個案欄位（caseId / codeName）' });
  }

  var existing = findCase_(ss, caseData.caseId);
  if (existing && !isAuthorizedForCase_(existing, email)) {
    return jsonResponse_(403, { ok: false, error: '沒有權限：您的帳號不在此個案的共筆名單中。' });
  }

  // 雲端版本較新 → 不覆蓋，回傳雲端版本給前端更新
  if (existing && existing.updatedAt && caseData.updatedAt && existing.updatedAt > caseData.updatedAt) {
    return jsonResponse_(200, { ok: true, conflict: true, caseData: publicCase_(existing) });
  }

  var collabs = (caseData.collaborators || []).map(function (e) { return String(e).trim().toLowerCase(); });
  if (collabs.indexOf(email) === -1) collabs.push(email);

  var nowIso = new Date().toISOString();
  var updatedAt = caseData.updatedAt || nowIso;
  var rowValues = [
    caseData.caseId,
    String(caseData.codeName).slice(0, 30),
    Number(caseData.gradeLevel) || 1,
    String(caseData.templateId || 'general'),
    JSON.stringify(collabs),
    caseData.createdAt || nowIso,
    updatedAt,
  ];

  var sheet = ss.getSheetByName(SHEET_CASES);
  if (existing) {
    sheet.getRange(existing.rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }

  return jsonResponse_(200, {
    ok: true,
    caseData: {
      caseId: caseData.caseId,
      codeName: rowValues[1],
      gradeLevel: rowValues[2],
      templateId: rowValues[3],
      collaborators: collabs,
      createdAt: rowValues[5],
      updatedAt: updatedAt,
    },
  });
}

function rowToLog_(row) {
  return {
    logId: String(row[0]),
    caseId: String(row[1]),
    authorEmail: String(row[2]),
    authorRole: String(row[3]),
    occurredAt: String(row[4]),
    contextTag: String(row[5]),
    category: String(row[6]),
    behaviorTagIds: JSON.parse(row[7] || '[]'),
    strategyTagIds: JSON.parse(row[8] || '[]'),
    response: String(row[9]),
    durationMinutes: Number(row[10]) || 30,
    note: String(row[11] || ''),
    photoFileIds: JSON.parse(row[12] || '[]'),
    syncStatus: 'synced',
    updatedAt: String(row[13] || ''),
    deletedAt: String(row[14] || '') || undefined,
  };
}

function handleSyncLogs_(ss, email, caseId, incomingLogs) {
  var targetCase = findCase_(ss, caseId);
  if (!targetCase || !isAuthorizedForCase_(targetCase, email)) {
    return jsonResponse_(403, { ok: false, error: '沒有權限：您無法存取或寫入此個案的紀錄。' });
  }

  var sheet = ss.getSheetByName(SHEET_LOGS);
  var rows = sheet.getDataRange().getValues();
  var existingById = {};
  for (var r = 1; r < rows.length; r++) {
    if (rows[r][0]) existingById[String(rows[r][0])] = { rowIndex: r + 1, updatedAt: String(rows[r][13] || '') };
  }

  var nowIso = new Date().toISOString();
  var newRows = [];
  for (var j = 0; j < incomingLogs.length; j++) {
    var log = incomingLogs[j];
    if (!log || !log.logId || log.caseId !== caseId) continue;
    var incomingUpdatedAt = log.updatedAt || nowIso;
    var rowData = [
      log.logId,
      caseId,
      log.authorEmail || email,
      log.authorRole || 'homeroom',
      log.occurredAt || nowIso,
      log.contextTag || '',
      log.category || 'academic',
      JSON.stringify(log.behaviorTagIds || []),
      JSON.stringify(log.strategyTagIds || []),
      log.response || 'brief',
      Number(log.durationMinutes) || 30,
      String(log.note || '').slice(0, 200),
      JSON.stringify(log.photoFileIds || []),
      incomingUpdatedAt,
      log.deletedAt || '',
    ];
    var existing = existingById[log.logId];
    if (existing) {
      // 只接受較新的版本，避免舊裝置覆蓋他人修改
      if (!existing.updatedAt || incomingUpdatedAt >= existing.updatedAt) {
        sheet.getRange(existing.rowIndex, 1, 1, rowData.length).setValues([rowData]);
      }
    } else {
      newRows.push(rowData);
    }
  }
  if (newRows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, LOG_HEADERS.length).setValues(newRows);
  }

  var updatedRows = sheet.getDataRange().getValues();
  var serverLogs = [];
  for (var k = 1; k < updatedRows.length; k++) {
    if (String(updatedRows[k][1]) !== caseId) continue;
    serverLogs.push(rowToLog_(updatedRows[k]));
  }

  return jsonResponse_(200, { ok: true, logs: serverLogs, syncedAt: nowIso });
}

function getOrCreatePrivateFolder_() {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty('DRIVE_FOLDER_ID');
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (e) {
      // fallback to recreate
    }
  }
  var folder = DriveApp.createFolder(DRIVE_FOLDER_NAME);
  folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  props.setProperty('DRIVE_FOLDER_ID', folder.getId());
  return folder;
}

function handleUploadPhoto_(ss, email, caseId, fileName, mimeType, dataBase64) {
  var targetCase = findCase_(ss, caseId);
  if (!targetCase || !isAuthorizedForCase_(targetCase, email)) {
    return jsonResponse_(403, { ok: false, error: '沒有權限：無法上傳照片至此個案。' });
  }

  var bytes = Utilities.base64Decode(dataBase64 || '');
  if (bytes.length > 5 * 1024 * 1024) {
    return jsonResponse_(413, { ok: false, error: '照片過大（超過 5MB）' });
  }
  var safeName = (caseId + '_' + (fileName || 'photo.jpg')).replace(/[^a-zA-Z0-9._-]/g, '_');
  var blob = Utilities.newBlob(bytes, mimeType || 'image/jpeg', safeName);
  var file = getOrCreatePrivateFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  // 記錄照片歸屬，供讀取時驗證
  ss.getSheetByName(SHEET_PHOTOS).appendRow([file.getId(), caseId, email, new Date().toISOString()]);

  return jsonResponse_(200, { ok: true, driveFileId: file.getId() });
}

function photoBelongsToCase_(ss, driveFileId, caseId) {
  var rows = ss.getSheetByName(SHEET_PHOTOS).getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === driveFileId) return String(rows[i][1]) === caseId;
  }
  return false;
}

function handleGetPhoto_(ss, email, caseId, driveFileId) {
  var targetCase = findCase_(ss, caseId);
  if (!targetCase || !isAuthorizedForCase_(targetCase, email)) {
    return jsonResponse_(403, { ok: false, error: '沒有權限：無法讀取此個案的照片。' });
  }
  if (!driveFileId || !photoBelongsToCase_(ss, String(driveFileId), caseId)) {
    return jsonResponse_(403, { ok: false, error: '沒有權限：此照片不屬於該個案。' });
  }

  var file = DriveApp.getFileById(driveFileId);
  var blob = file.getBlob();
  return jsonResponse_(200, {
    ok: true,
    mimeType: blob.getContentType(),
    fileName: file.getName(),
    dataBase64: Utilities.base64Encode(blob.getBytes()),
  });
}
