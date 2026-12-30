/**
 * দৈনিক আর্থিক প্রতিবেদন (Daily Financial Report) - Google Apps Script Backend
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this entire code into Code.gs
 * 3. Click Deploy -> New deployment -> Web app
 * 4. Execute as: Me | Who has access: Anyone
 * 5. Copy the Web App URL and paste it in the website's Settings
 */

const SHEET_NAME = 'Daily_Financial_Report';

const HEADERS = [
  'ID',
  'Timestamp',
  'তারিখ (Date)',
  'ধরন (Type)',
  'কাস্টমার / পার্টি (Party)',
  'মাধ্যম (Channel)',
  'পরিমাণ (Amount)'
];

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#0f766e');
    headerRange.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'list';

    if (action === 'ping') {
      getOrCreateSheet();
      return jsonResponse({ status: 'ok', message: 'Connected to Google Sheet successfully.' });
    }

    const sheet = getOrCreateSheet();
    const lastRow = sheet.getLastRow();

    if (lastRow <= 1) {
      return jsonResponse({ status: 'success', data: [] });
    }

    const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    const records = values
      .filter(row => row[0] !== '' || row[4] !== '')
      .map(row => ({
        id: Number(row[0]) || Date.now(),
        timestamp: row[1] ? String(row[1]) : '',
        date: formatDateValue(row[2]),
        type: row[3] === 'expense' ? 'expense' : 'income',
        party: row[4] ? String(row[4]) : '',
        channel: row[5] ? String(row[5]) : 'Cash',
        amount: Number(row[6]) || 0
      }));

    return jsonResponse({ status: 'success', data: records });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = payload.action || 'add';
    const sheet = getOrCreateSheet();

    if (action === 'update') {
      const targetId = String(payload.id || '');
      const lastRow = sheet.getLastRow();
      if (lastRow > 1 && targetId) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === targetId) {
            const rowNum = i + 2;
            const date = payload.date || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
            const type = payload.type === 'expense' ? 'expense' : 'income';
            const party = String(payload.party || '');
            const channel = String(payload.channel || 'Cash');
            const amount = Number(payload.amount) || 0;
            sheet.getRange(rowNum, 3, 1, 5).setValues([[date, type, party, channel, amount]]);
            break;
          }
        }
      }
      return jsonResponse({ status: 'success', message: 'লেনদেনটি Google Sheet-এ আপডেট করা হয়েছে!' });
    }

    if (action === 'delete') {
      const targetId = String(payload.id || '');
      const lastRow = sheet.getLastRow();
      if (lastRow > 1 && targetId) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]) === targetId) {
            sheet.deleteRow(i + 2);
            break;
          }
        }
      }
      return jsonResponse({ status: 'success', message: 'লেনদেনটি Google Sheet থেকে মুছে ফেলা হয়েছে।' });
    }

    if (action === 'clear') {
      const targetDate = payload.date ? String(payload.date) : '';
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        if (!targetDate) {
          sheet.deleteRows(2, lastRow - 1);
        } else {
          const dates = sheet.getRange(2, 3, lastRow - 1, 1).getValues();
          for (let i = dates.length - 1; i >= 0; i--) {
            if (formatDateValue(dates[i][0]) === targetDate) {
              sheet.deleteRow(i + 2);
            }
          }
        }
      }
      return jsonResponse({ status: 'success', message: 'সকল লেনদেন Google Sheet থেকে মুছে ফেলা হয়েছে।' });
    }

    // Default: add
    const id = payload.id || Date.now();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    const date = payload.date || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const type = payload.type === 'expense' ? 'expense' : 'income';
    const party = String(payload.party || '');
    const channel = String(payload.channel || 'Cash');
    const amount = Number(payload.amount) || 0;

    sheet.appendRow([id, timestamp, date, type, party, channel, amount]);

    return jsonResponse({
      status: 'success',
      message: 'নতুন লেনদেন সফলভাবে Google Sheet-এ সংরক্ষণ করা হয়েছে!',
      entry: { id, timestamp, date, type, party, channel, amount }
    });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function formatDateValue(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val);
}
