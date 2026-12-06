#!/usr/bin/env node
/* Quick API test — does GetRelationalDataA still work with the saved
   (xcode + cookies) session even though the cookie-session heartbeat
   reports expired? If yes, we can keep querying without a new OTP. */
import { readFile } from 'node:fs/promises';
import { buildAuthHeaders } from '../src/lib/appsavyPush.js';
import { appsavyRequest } from '../src/lib/appsavyHttp.js';

const SESS_FILE = new URL('./.live_session.json', import.meta.url);

const session = JSON.parse(await readFile(SESS_FILE, 'utf8'));
console.log('token:', String(session.token).slice(0, 12) + '…');

const xml =
  '<?xml version="1.0"?><Request VERSION="2" LANGUAGE_ID="1" LOCATION="">' +
  '<Company Company_Id="64" /><Project Project_Id="324" />' +
  '<User User_Id="132_KV_KAURIRAM" />' +
  `<IUVLogin IUVLogin_Id="${session.mobileNo}" />` +
  '<ROLE ROLE_ID="1940" /><Event Control_Id="151609" />' +
  '<Child Control_Id="151607" Report="HTML" AC_ID="210470">' +
  '<Parent Control_Id="151609" Value="79" Data_Form_Id="" XValue="79" YValue="" ZValue=""/>' +
  '</Child></Request>';

const headers = await buildAuthHeaders(session, '13923');
const r = await appsavyRequest('POST', 'https://1912.uppcl.org/api/AppsavyServices/GetRelationalDataA', {
  headers,
  body: JSON.stringify({ inputxml: Buffer.from(xml, 'utf8').toString('base64'), DocVersion: 1 }),
  timeoutMs: 30000,
});
console.log('HTTP', r.status, 'ok=', r.ok);
console.log('body:', String(r.text).slice(0, 500));
