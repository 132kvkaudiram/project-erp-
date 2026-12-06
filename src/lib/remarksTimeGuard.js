import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';

const TRIP_TYPES = new Set(['oc', 'ef', 'ocef', 'ufr']);
const MIN_CONFIDENCE = 0.9;
const CANONICAL_FEEDERS = new Set(SUPPLY_FEEDERS.map(feeder => feeder.id));

function timeOfDay(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2]);
  if (minute > 59 || hour > 24 || (hour === 24 && minute !== 0)) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function feederScope(value) {
  return (Array.isArray(value) ? value : value == null ? [] : [value])
    .map(id => String(id).trim().toLowerCase()).filter(Boolean);
}

function literalRow(row) {
  const value = Array.isArray(row)
    ? { time: row[0], action: row[1], confidence: row[2], feederId: row[3], faultType: row[4], quote: row[5] }
    : row;
  if (!value || typeof value !== 'object') return null;
  const time = timeOfDay(value.time ?? value.timestamp);
  const confidence = Number(value.confidence);
  if (!time) return null;
  return {
    time,
    action: String(value.action ?? '').trim().toLowerCase(),
    confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : 0,
    feeders: feederScope(value.feederIds ?? value.feederId),
    faultType: String(value.faultType ?? '').trim().toLowerCase(),
    quote: String(value.quote ?? '').trim(),
  };
}

function withoutPreviousEvidence(event) {
  const {
    timeEvidenceVerified, timeEvidenceMissing, timeEvidenceConflict,
    timeEvidenceReason, suggestedEndTime, ...rest
  } = event;
  return rest;
}

/**
 * Cross-check normalized events against an independent literal timeline from the
 * same photograph. Rows retain photo order, including any midnight crossing.
 * Supported rows: [time, action, confidence, optionalFeederId] or objects with
 * time/action/confidence and optional feederId/feederIds. Unscoped rows apply to
 * every event; mixed-feeder photographs should supply canonical feeder scopes.
 * This only adds review metadata. It never replaces times or durations.
 */
export function validateRemarksTimes(events, timeRows) {
  const rows = (Array.isArray(timeRows) ? timeRows : []).map(literalRow).filter(Boolean);
  const warnings = [];
  const checked = (Array.isArray(events) ? events : []).map(event => {
    if (!event || typeof event !== 'object') return event;
    const type = String(event.faultType ?? '').toLowerCase();
    const isCap = !!event.isCapBank || type === 'cap';
    const feeder = String(event.feederId ?? '').trim().toLowerCase();
    const relevant = rows.filter(row => !row.feeders.length || row.feeders.includes(feeder));
    // Capacitor checks are optional when the literal pass has no ON/OFF rows.
    if (!TRIP_TYPES.has(type) && !(isCap && relevant.some(row => row.action === 'cap_on' || row.action === 'cap_off'))) return event;

    const result = withoutPreviousEvidence(event);
    const start = timeOfDay(event.startTime), end = timeOfDay(event.endTime);
    const startAction = isCap ? 'cap_on' : 'trip';
    const endAction = isCap ? 'cap_off' : 'restore';
    const label = `${event.feederName || event.feederId || 'फीडर'} ${event.startTime || 'समय अस्पष्ट'}`;
    const missing = reason => {
      const message = `${label}: ${reason}`;
      warnings.push(message);
      return { ...result, lowConfidence: true, timeEvidenceMissing: true, timeEvidenceReason: message };
    };
    if (!start || !end) return missing('फोटो से दोनों समय की स्पष्ट पुष्टि चाहिए।');
    // Station convention approved by the operator: the first capacitor OFF
    // means it was already running at 00:00. Never apply this to feeder trips.
    if(isCap&&event.carryInFromMidnight&&start==='00:00'){
      const first=relevant.find(r=>r.action==='cap_on'||r.action==='cap_off');
      return first?.action==='cap_off'&&first.time===end&&first.confidence>=MIN_CONFIDENCE
        ?{...result,timeEvidenceVerified:true,timeEvidenceRule:'station-first-cap-off-midnight'}
        :missing('पहली स्पष्ट capacitor OFF entry से 00:00 वाला नियम मिलाएँ।');
    }

    const starts = relevant.reduce((indices, row, index) => {
      if (row.time === start && row.action === startAction) indices.push(index);
      return indices;
    }, []);
    if (starts.length !== 1) return missing(starts.length ? 'एक ही शुरुआत के कई समय साक्ष्य हैं; फोटो जाँचें।' : 'शुरुआत का स्पष्ट समय साक्ष्य नहीं मिला।');
    const startIndex = starts[0];
    if (relevant[startIndex].confidence < MIN_CONFIDENCE) return missing('शुरुआत के समय की OCR स्पष्टता पर्याप्त नहीं है।');

    let restoration = null;
    for (let index = startIndex + 1; index < relevant.length; index += 1) {
      const row = relevant[index];
      // An uncertain intervening trip still blocks pairing with a later return.
      if (row.action === startAction) break;
      if (row.action === endAction) { restoration = row; break; }
    }
    if (!restoration) return missing('अगली ट्रिप से पहले वापसी का समय साक्ष्य नहीं मिला।');
    if (restoration.confidence < MIN_CONFIDENCE) return missing('अगली वापसी का समय अस्पष्ट है; बाद का समय नहीं लगाया गया।');
    if (restoration.time !== end) {
      const message = `${label}: फोटो में अगली ${isCap ? 'OFF' : 'वापसी'} ${restoration.time} है, निकाला गया अंत ${event.endTime} है; फोटो जाँचें।`;
      warnings.push(message);
      return {
        ...result, lowConfidence: true, timeEvidenceConflict: true,
        timeEvidenceReason: message, suggestedEndTime: restoration.time,
      };
    }
    // This verifies agreement between two OCR outputs, not reading accuracy.
    return { ...result, timeEvidenceVerified: true };
  });
  return { events: checked, warnings };
}

/**
 * Reconstruct only explicit high-confidence trip/return and capacitor ON/OFF
 * pairs from one photograph's ordered literal timeline. Never invent an end at
 * midnight. `complete` must be true before using these events to replace a
 * cloud interpretation; incomplete events are returned only for review.
 */
export function tripsFromRemarksTimeline(timeRows) {
  const events = [], warnings = [], pending = new Map();
  let complete = Array.isArray(timeRows) && timeRows.length > 0;
  let startsSeen = 0;
  let capacitorSeen=false;
  const warn = message => { complete = false; warnings.push(message); };
  const blockPending = kind => {
    for (const [key, value] of pending) if (!kind || key.startsWith(`${kind}|`)) pending.set(key, { ...value, blocked: true });
  };
  for (const raw of Array.isArray(timeRows) ? timeRows : []) {
    const rawIds=feederScope(Array.isArray(raw)?raw[3]:(raw?.feederIds??raw?.feederId));
    const rawTime=String(Array.isArray(raw)?raw[0]??'':raw?.time??'');
    const rawQuote=String(Array.isArray(raw)?raw[5]??'':raw?.quote??'').slice(0,220);
    // Explicit shutdown lifecycles are handled by the station S/D rules,
    // not by ordinary trip pairing (SD returned does not require an OC trip).
    if(/\bs\s*\/?\s*d\b.{0,18}\b(?:taken|return(?:ed)?)\b|shutdown.{0,18}\b(?:taken|return(?:ed)?)\b/i.test(rawQuote))continue;
    const scope=`${rawIds.length?rawIds.join(', '):'उपकरण का नाम स्पष्ट नहीं'}${rawTime?' · '+rawTime:''}${rawQuote?' · “'+rawQuote+'”':''}`;
    const rawAction = String(Array.isArray(raw) ? raw[1] ?? '' : raw?.action ?? '').trim().toLowerCase();
    const firstCapacitor=!capacitorSeen&&['cap_on','cap_off'].includes(rawAction);
    if(['cap_on','cap_off'].includes(rawAction))capacitorSeen=true;
    if (rawAction === 'other') continue;
    if (!['trip', 'restore', 'cap_on', 'cap_off'].includes(rawAction)) {
      warn(`${scope}: समय सूची में अस्पष्ट क्रिया है; मूल टिप्पणी जाँचें।`);
      blockPending();
      continue;
    }
    const row = literalRow(raw);
    if (!row) {
      warn(`${scope}: समय अपठनीय है; अधूरी जोड़ी नहीं बनाई गई।`);
      blockPending(rawAction.startsWith('cap_') ? 'cap' : 'trip');
      continue;
    }
    const isCap = row.action === 'cap_on' || row.action === 'cap_off';
    const startAction = isCap ? 'cap_on' : 'trip';
    const isStart = row.action === startAction;
    if (isStart) startsSeen += 1;
    const ids = [...new Set(row.feeders)];
    const validIds = ids.filter(id => CANONICAL_FEEDERS.has(id) && (isCap ? id === 'cap_bank' : id !== 'cap_bank'));
    if (!ids.length || validIds.length !== ids.length) {
      warn(`${scope}: उपकरण की पहचान पूरी नहीं हुई; मूल टिप्पणी से नाम जाँचें।`);
      blockPending(isCap ? 'cap' : 'trip');
    }
    const rowValid = row.confidence >= MIN_CONFIDENCE && (!isStart||isCap||!['bd','bdsd','sd','roasting','cap'].includes(row.faultType));
    if (row.confidence < MIN_CONFIDENCE) warn(`${scope}: समय या क्रिया पर्याप्त स्पष्ट नहीं है।`);
    if (isStart && !isCap && !TRIP_TYPES.has(row.faultType)) warn(`${scope}: O/C, E/F, O/C+E/F या UFR की स्पष्ट trip class चाहिए।`);

    for (const feederId of validIds) {
      const key = `${isCap ? 'cap' : 'trip'}|${feederId}`;
      const previous = pending.get(key);
      if (isStart) {
        if (previous) {
          warn(`${feederId}: ${previous.row?.time || 'अस्पष्ट शुरुआत'} के बाद वापसी से पहले ${row.time} पर फिर ${isCap ? 'ON' : 'trip'} मिला; दोनों की जोड़ी रोक दी गई।`);
          pending.set(key, { row, blocked: true });
        } else pending.set(key, { row, blocked: !rowValid });
        continue;
      }
      if (!previous) {
        if(isCap&&firstCapacitor&&row.action==='cap_off'&&rowValid){
          startsSeen++;
          events.push({feederId,faultType:'cap',isCapBank:true,startTime:'00:00',endTime:row.time,runMins:Number(row.time.slice(0,2))*60+Number(row.time.slice(3)),durationMins:null,carryInFromMidnight:true,startAssumedMidnight:true,remark:row.quote,timeEvidenceQuotes:[row.quote]});
        }else warn(`${feederId} ${row.time}: वापसी से पहले स्पष्ट ${isCap ? 'ON' : 'trip'} नहीं मिला।`);
        continue;
      }
      if (!rowValid) {
        // A later clear return cannot replace this immediate unclear return.
        pending.set(key, { ...previous, blocked: true });
        continue;
      }
      pending.delete(key);
      if (previous.blocked) {
        warn(`${feederId} ${row.time}: शुरुआत या बीच की क्रिया अस्पष्ट होने से जोड़ी नहीं बनाई गई।`);
        continue;
      }
      const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
      let duration = minutes(row.time) - minutes(previous.row.time);
      if (duration < 0) duration += 1440; // Both endpoints are literal; only their difference is calculated.
      const quotes = [previous.row.quote, row.quote];
      events.push({
        feederId, faultType: isCap ? 'cap' : TRIP_TYPES.has(previous.row.faultType)?previous.row.faultType:'unknown',
        requiresFaultChoice: !isCap&&!TRIP_TYPES.has(previous.row.faultType),
        startTime: previous.row.time, endTime: row.time,
        durationMins: isCap ? null : duration, runMins: isCap ? duration : null,
        isCapBank: isCap, remark: quotes.filter(Boolean).join(' → '),
        timeEvidenceQuotes: quotes,
      });
    }
  }
  for (const [key, value] of pending) {
    warn(`${key.split('|')[1]} ${value.row?.time || ''}: स्पष्ट वापसी/OFF नहीं मिला; 24:00 का अनुमान नहीं लगाया गया।`);
    if(!value.blocked&&key.startsWith('trip|')&&!TRIP_TYPES.has(value.row.faultType))events.push({feederId:key.split('|')[1],faultType:'unknown',requiresFaultChoice:true,startTime:value.row.time,endTime:null,durationMins:null,isCapBank:false,remark:value.row.quote});
  }
  if (!startsSeen || !events.length) complete = false;
  return { events, warnings, complete };
}

function eventInterval(event) {
  const start = timeOfDay(event?.startTime), end = timeOfDay(event?.endTime);
  if (!start || !end) return null;
  const toMinutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const first = toMinutes(start);
  let last = toMinutes(end);
  if (last < first) last += 1440;
  return [first, last];
}

/**
 * Keep the existing shutdown/breakdown interpretation authoritative. A trip
 * reconstructed from literal rows must not count again inside that same feeder's
 * complex outage. Complex events are inspected only, never changed or merged.
 */
export function excludeTripsInsideComplex(timelineEvents, complexEvents) {
  const complexTypes = new Set(['bd', 'bdsd', 'sd', 'roasting']);
  const complex = (Array.isArray(complexEvents) ? complexEvents : []).filter(event =>
    event && !event.isCapBank && complexTypes.has(String(event.faultType ?? '').toLowerCase()));
  const warnings = [];
  const events = (Array.isArray(timelineEvents) ? timelineEvents : []).filter(event => {
    if (!event || event.isCapBank || !TRIP_TYPES.has(String(event.faultType ?? '').toLowerCase())) return true;
    const feeder = String(event.feederId ?? '').trim().toLowerCase();
    const sameFeeder = complex.filter(other => String(other.feederId ?? '').trim().toLowerCase() === feeder);
    if (!sameFeeder.length) return true;
    const trip = eventInterval(event);
    if (!trip) {
      warnings.push(`${feeder}: trip का समय अस्पष्ट है; मौजूदा S/D/B/D से दोहरी गणना रोकने हेतु समीक्षा में रखा गया।`);
      return false;
    }
    for (const other of sameFeeder) {
      const outage = eventInterval(other);
      if (!outage) {
        warnings.push(`${feeder}: मौजूदा ${other.faultType} का पूरा समय नहीं है; नई trip को अलग जोड़ने से पहले जाँचें।`);
        return false;
      }
      // Compare copies of the same clock interval on adjacent days. This covers
      // both an outage crossing midnight and a trip written just after midnight.
      for (const shift of [-1440, 0, 1440]) {
        const begin = outage[0] + shift, finish = outage[1] + shift;
        const pointInside = trip[0] === trip[1] && trip[0] >= begin && trip[0] < finish;
        const overlaps = pointInside || Math.max(trip[0], begin) < Math.min(trip[1], finish);
        if (!overlaps) continue;
        const contained = trip[0] >= begin && trip[1] <= finish;
        warnings.push(contained
          ? `${feeder} ${event.startTime}–${event.endTime}: यह trip मौजूदा ${other.faultType} ${other.startTime}–${other.endTime} के अंदर है; दोबारा नहीं जोड़ी गई।`
          : `${feeder} ${event.startTime}–${event.endTime}: trip और मौजूदा ${other.faultType} ${other.startTime}–${other.endTime} आंशिक रूप से मिलते हैं; मूल टिप्पणी की समीक्षा चाहिए।`);
        return false;
      }
    }
    return true;
  });
  return { events, warnings };
}
