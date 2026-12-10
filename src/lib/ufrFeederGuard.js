import { stationSupplyFeederId } from '../config/supplyFeeders.js';

export const UFR_FEEDERS = [
  ['bansgaon_tehsil', 'बांसगांव तहसील'],
  ['bansgaon_1st', 'बांसगांव ग्रामीण (I / Ist)'],
  ['unwal', 'उनवल'],
  ['gajpur', 'गजपुर'],
];

// A station expectation, never evidence that an unobserved trip happened.
// Group by trip START, since restoration times may differ between feeders.
export function ufrFeederWarnings(events, scanDate = '') {
  const groups = new Map();
  for (const event of events || []) {
    if (event?.isCapBank || String(event?.faultType || '').toLowerCase().replace(/[^a-z]/g, '') !== 'ufr') continue;
    const enteredTime = String(event.startTime || '').trim();
    const match = /^(\d{1,2}):(\d{2})$/.exec(enteredTime);
    const time = match && +match[1] < 24 && +match[2] < 60 ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
    const date = event.date || scanDate;
    const key = `${date}|${time || (enteredTime ? '?' : 'missing-time')}`;
    const group = groups.get(key) || { key, date, time, missingTime: !enteredTime, ids: new Set() };
    const id = stationSupplyFeederId(event.feederId) || stationSupplyFeederId(event.feederName);
    if (id) group.ids.add(id);
    groups.set(key, group);
  }
  return [...groups.values()].flatMap(group => {
    const missing = UFR_FEEDERS.filter(([id]) => !group.ids.has(id));
    if (group.missingTime) return [{ key: group.key, missing: missing.map(([id]) => id), message: 'UFR का trip समय खाली है। फोटो से जाँचकर शुरू होने का समय भरें।' }];
    if (!group.time) return [{ key: group.key, missing: missing.map(([id]) => id), message: 'UFR का trip समय अस्पष्ट है। चारों फीडरों और घटना का समय फोटो से जाँचें; दूसरी घटना से नाम नहीं मिलाए गए।' }];
    if (!missing.length) return [];
    return [{ key: group.key, missing: missing.map(([id]) => id), message: `UFR ${group.time}: ${missing.map(([, name]) => name).join(', ')} इस घटना में नहीं मिले। आम तौर पर चारों फीडर trip होते हैं—फोटो से जाँचकर छूटा event जोड़ें या वास्तविक अपवाद की पुष्टि करें।` }];
  });
}
