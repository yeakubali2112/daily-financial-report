const crypto = require('crypto');
const { isAuthenticatedRequest } = require('./auth');

const DEFAULT_SHEET_ID = '1SWdQ3BqW_bpmtDJQU-NPMLpcyvOvSJJHaHnz7VYj9jk';

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken(creds) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    })
  );

  const signInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signInput);
  const signature = signer
    .sign(creds.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const jwt = `${signInput}.${signature}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Failed to get Google access token');
  }
  return data.access_token;
}

async function getFirstSheetMeta(sheetId, token) {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=sheets.properties`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await res.json();
  if (!res.ok || !data.sheets || !data.sheets.length) {
    throw new Error(data.error?.message || 'Could not read spreadsheet metadata');
  }
  const props = data.sheets[0].properties;
  return { title: props.title, sheetIdNum: props.sheetId };
}

function sheetRange(sheetTitle, a1) {
  const escaped = sheetTitle.replace(/'/g, "''");
  return encodeURIComponent(`'${escaped}'!${a1}`);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) {
    return res.status(500).json({ error: 'GOOGLE_SERVICE_ACCOUNT_JSON is not configured on Vercel.' });
  }

  let creds;
  try {
    creds = JSON.parse(rawJson);
  } catch {
    return res.status(500).json({ error: 'GOOGLE_SERVICE_ACCOUNT_JSON is invalid JSON.' });
  }

  const sheetId = process.env.GOOGLE_SHEET_ID || DEFAULT_SHEET_ID;

  try {
    const token = await getAccessToken(creds);
    const { title, sheetIdNum } = await getFirstSheetMeta(sheetId, token);

    if (req.method === 'GET') {
      const range = sheetRange(title, 'A1:E');
      const getRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const getData = await getRes.json();
      if (!getRes.ok) {
        throw new Error(getData.error?.message || 'Failed to read sheet values');
      }

      const values = getData.values || [];
      if (values.length === 0) {
        return res.status(200).json({ rows: [] });
      }

      // Row 1 is headers; rows start at sheet row 2
      const rows = [];
      for (let i = 1; i < values.length; i++) {
        const r = values[i] || [];
        if (r.every(cell => cell === '' || cell === null || cell === undefined)) continue;
        rows.push({
          rowIndex: i + 1,
          date: r[0] !== undefined ? String(r[0]) : '',
          type: r[1] !== undefined ? String(r[1]) : '',
          party: r[2] !== undefined ? String(r[2]) : '',
          channel: r[3] !== undefined ? String(r[3]) : '',
          amount: r[4] !== undefined ? Number(r[4]) || 0 : 0
        });
      }

      return res.status(200).json({ rows });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const action = body.action || 'add';

      if (action === 'add') {
        const range = sheetRange(title, 'A:E');
        const rowValues = [
          String(body.date || ''),
          String(body.type || 'আয়'),
          String(body.party || ''),
          String(body.channel || ''),
          Number(body.amount) || 0
        ];
        const appendRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ values: [rowValues] })
          }
        );
        const appendData = await appendRes.json();
        if (!appendRes.ok) throw new Error(appendData.error?.message || 'Failed to append row');
        return res.status(200).json({ status: 'success' });
      }

      if (action === 'update') {
        const rowIndex = Number(body.rowIndex);
        if (!rowIndex || rowIndex < 2) {
          return res.status(400).json({ error: 'Invalid rowIndex' });
        }
        const range = sheetRange(title, `A${rowIndex}:E${rowIndex}`);
        const rowValues = [
          String(body.date || ''),
          String(body.type || 'আয়'),
          String(body.party || ''),
          String(body.channel || ''),
          Number(body.amount) || 0
        ];
        const putRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueInputOption=RAW`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ values: [rowValues] })
          }
        );
        const putData = await putRes.json();
        if (!putRes.ok) throw new Error(putData.error?.message || 'Failed to update row');
        return res.status(200).json({ status: 'success' });
      }

      if (action === 'delete') {
        const rowIndex = Number(body.rowIndex);
        if (!rowIndex || rowIndex < 2) {
          return res.status(400).json({ error: 'Invalid rowIndex' });
        }
        const delRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              requests: [
                {
                  deleteDimension: {
                    range: {
                      sheetId: sheetIdNum,
                      dimension: 'ROWS',
                      startIndex: rowIndex - 1,
                      endIndex: rowIndex
                    }
                  }
                }
              ]
            })
          }
        );
        const delData = await delRes.json();
        if (!delRes.ok) throw new Error(delData.error?.message || 'Failed to delete row');
        return res.status(200).json({ status: 'success' });
      }

      if (action === 'setOpening') {
        if (!process.env.CPANEL_PASSWORD) {
          return res.status(503).json({ error: 'CPANEL_PASSWORD is not configured on Vercel.' });
        }
        if (!isAuthenticatedRequest(req)) {
          return res.status(401).json({ error: 'Unauthorized: please login at /cpanel.' });
        }
        const amount = Number(body.amount) || 0;
        const range = sheetRange(title, 'A1:E');
        const getRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const getData = await getRes.json();
        const values = getData.values || [];
        let foundRow = -1;
        for (let i = 1; i < values.length; i++) {
          if (values[i] && values[i][3] === '__SYSTEM_OPENING__') {
            foundRow = i + 1;
            break;
          }
        }

        const rowValues = ['1970-01-01', 'জের', 'প্রারম্ভিক জের (System)', '__SYSTEM_OPENING__', amount];
        if (foundRow >= 2) {
          const putRange = sheetRange(title, `A${foundRow}:E${foundRow}`);
          const putRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${putRange}?valueInputOption=RAW`,
            {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: [rowValues] })
            }
          );
          const putData = await putRes.json();
          if (!putRes.ok) throw new Error(putData.error?.message || 'Failed to update opening balance');
        } else {
          const appRange = sheetRange(title, 'A:E');
          const appRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${appRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: [rowValues] })
            }
          );
          const appData = await appRes.json();
          if (!appRes.ok) throw new Error(appData.error?.message || 'Failed to save opening balance');
        }
        return res.status(200).json({ status: 'success' });
      }

      if (action === 'setChannels') {
        if (!process.env.CPANEL_PASSWORD) {
          return res.status(503).json({ error: 'CPANEL_PASSWORD is not configured on Vercel.' });
        }
        if (!isAuthenticatedRequest(req)) {
          return res.status(401).json({ error: 'Unauthorized: please login at /cpanel.' });
        }

        const rawList = Array.isArray(body.channels) ? body.channels : null;
        if (!rawList) {
          return res.status(400).json({ error: 'channels must be an array' });
        }

        const seen = new Set();
        const cleaned = [];
        for (const item of rawList) {
          const name = String(item || '').trim().slice(0, 80);
          if (!name) continue;
          const key = name.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          cleaned.push(name);
          if (cleaned.length >= 200) break;
        }

        if (cleaned.length === 0) {
          return res.status(400).json({ error: 'অন্তত একটি মাধ্যম (Channel) থাকতে হবে।' });
        }

        const range = sheetRange(title, 'A1:E');
        const getRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const getData = await getRes.json();
        const values = getData.values || [];
        let foundRow = -1;
        for (let i = 1; i < values.length; i++) {
          if (values[i] && values[i][3] === '__SYSTEM_CHANNELS__') {
            foundRow = i + 1;
            break;
          }
        }

        const rowValues = ['1970-01-01', 'চ্যানেল', JSON.stringify(cleaned), '__SYSTEM_CHANNELS__', 0];
        if (foundRow >= 2) {
          const putRange = sheetRange(title, `A${foundRow}:E${foundRow}`);
          const putRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${putRange}?valueInputOption=RAW`,
            {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: [rowValues] })
            }
          );
          const putData = await putRes.json();
          if (!putRes.ok) throw new Error(putData.error?.message || 'Failed to update channels');
        } else {
          const appRange = sheetRange(title, 'A:E');
          const appRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${appRange}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: [rowValues] })
            }
          );
          const appData = await appRes.json();
          if (!appRes.ok) throw new Error(appData.error?.message || 'Failed to save channels');
        }
        return res.status(200).json({ status: 'success', channels: cleaned });
      }

      return res.status(400).json({ error: 'Unknown action' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
};
