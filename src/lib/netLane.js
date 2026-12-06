/* ============================================================
   netLane.js — ★ T93 (10-Oct-2026, owner directive):
   "आप एप में ही कुछ सुधार करे जिससे AI एजेंट्स मोबाइल के नेट का
    मैक्सिमम utilize कर सकें"
   ------------------------------------------------------------
   जड़ (10-Oct 16:26 की 0/4 फटी scan, status-bar 98.3 KB/s):
   एक photo-scan में 4 भाग × (2 main + 2 cross) full-image calls
   + 12 कॉलम-strips = 20+ uploads एक ही धीमी link पर साथ-साथ
   चढ़ते थे — हर upload को 4-5 KB/s ही मिलता था, इसलिए हर
   प्रयास की समय-सीमाएँ (120s प्रयास / 240s पठन / 180s+150s
   स्कैन) upload में ही फट जाती थीं और पूरा दिन 0 cells पर
   उतरता था। तेज़ नेट पर यह भीड़ कभी दिखती ही नहीं (सब जल्दी
   पूरा), पर धीमी link पर parallel TCP streams आपस में लड़ती
   हैं — जो bytes जाते हैं वो बर्बाद होते हैं।

   इलाज — नेट-जागरूक UPLOAD LANES (upload लेन):
   scan शुरू होते ही navigator.connection से नेट की स्थिति
   पढ़ी जाती है (collectNetInfo — T89 से scan-log में यही
   snapshot दर्ज होता है) और उसके हिसाब से एक लेन-योजना बनती
   है — धीमे नेट पर uploads एक कतार में, एक साथ सिर्फ़ N
   (2-3) चलती हैं, इसलिए हर AI-call को पूरी उपलब्ध bandwidth
   मिलती है और वह अपनी समय-सीमा के भीतर पूरा होता है। तेज़
   नेट पर lanes unlimited — व्यवहार पहले जैसा ही (सब parallel,
   race जैसी रफ़्तार)। लेन सारे भागों में SHARED होती है —
   एक ही photo-scan में कुल concurrent uploads कभी योजना से
   ऊपर नहीं जाते।

   योजनाएँ:
     fast     (≥ ~1 Mbps / 3g+)  : lanes ∞, strips 12-एक-लहर,
                                  cross-wait 40s, स्कैन 180s
                                  — T92 व्यवहार जस-का-तस
     slow     (2g / < 1 Mbps)    : lanes 3, strips 4-4 की लहर,
                                  cross-wait 120s, स्कैन 300s
     crawling (slow-2g / ≤0.15
               Mbps / rtt ≥ 2.5s): lanes 2, strips 2-2 की लहर,
                                  cross-wait 150s, स्कैन 420s
   नेट की जानकारी न मिले → fast (पुराना व्यवहार — कभी बिगड़ा
   नहीं, सिर्फ़ सुधरा)। धीमे नेट पर स्कैन-सीमा बढ़ती है पर
   T89 का अनुग्रह-सिद्धांत वैसा ही — अनंत hang असंभव।
   ============================================================ */

/** navigator.connection के snapshot से नेट-वर्ग — 'fast' |
 *  'slow' | 'crawling'। null/ख़ाली → 'fast' (पुराना व्यवहार)।
 *  downlink Mbps का अनुमान है, rtt मिलीसेकंड (T89 की तरह)। */
export function netClass(netInfo) {
  const n = netInfo && typeof netInfo === 'object' ? netInfo : null;
  if (!n) return 'fast';
  const down = Number(n.downlink);
  const rtt = Number(n.rtt);
  const et = typeof n.effectiveType === 'string' ? n.effectiveType : '';
  /* बहुत धीमा — हर byte महँगा (T89 की 14.9 KB/s वाली रात इसी
     में आती; 10-Oct की 98.3 KB/s वाली दोपहर slow में) */
  if (et === 'slow-2g') return 'crawling';
  if (Number.isFinite(down) && down > 0 && down <= 0.15) return 'crawling';
  if (Number.isFinite(rtt) && rtt >= 2500) return 'crawling';
  /* धीमा */
  if (et === '2g') return 'slow';
  if (Number.isFinite(down) && down > 0 && down < 1.0) return 'slow';
  if (Number.isFinite(rtt) && rtt >= 700 && rtt < 2500) return 'slow';
  /* बाक़ी सब — 3g/4g, अच्छा downlink, या कोई जानकारी ही नहीं */
  return 'fast';
}

/** तीन लेन-योजनाएँ — fast का हर नंबर T92/T88 वाला है (जो
 *  तेज़ नेटवर्क पर साबित चल चुका है)। */
export const NET_PLANS = {
  fast: {
    mode: 'fast', lanes: Infinity, stripBatch: 12,
    crossWaitMs: 40000,   /* = ERP_CROSS_WAIT_MS (T92) */
    scanDeadlineMs: 180000, /* = ERP_SCAN_DEADLINE_MS (T88) */
    label: 'तेज़',
  },
  slow: {
    mode: 'slow', lanes: 3, stripBatch: 4,
    crossWaitMs: 120000,
    scanDeadlineMs: 300000, /* 5 मिनट — 3-लेन कतार को साँस */
    label: 'धीमा',
  },
  crawling: {
    mode: 'crawling', lanes: 2, stripBatch: 2,
    crossWaitMs: 150000,
    scanDeadlineMs: 420000, /* 7 मिनट — धीमी link, पर पढ़ाई पूरी */
    label: 'बहुत धीमा',
  },
};

/** नेट-snapshot → पूरी लेन-योजना (क्लास + संख्याएँ + हिंदी
 *  लेबल)। opts-level override: दूसरी संख्याएँ पास की जा
 *  सकती हैं (tests/debug)।
 *  ★ T95 (10-Oct शाम की वीडियो-शिकायत): तीसरा इनपुट aiJam —
 *  जब नाड़ी-जाँच (probeGeminiHealth) ने AI servers की भीड़
 *  पकड़ी हो। तब नेट चाहे कितना भी तेज़ हो, योजना धैर्य वाली
 *  हो जाती है: lanes ≤2 (जाम पड़े server पर 8-तरफ़ा टकराव
 *  नहीं), scan-सीमा ≥8 मिनट (TIER81 की असली latency 60–146s
 *  थी — भीड़ में और लंबी; 180s की तेज़-नेट सीमा जाम के दिन
 *  सब कुछ बीच में काट देती थी)। */
export function netPlan(netInfo, overrides, aiJam) {
  const mode = netClass(netInfo);
  const base = NET_PLANS[mode] || NET_PLANS.fast;
  const o = overrides && typeof overrides === 'object' ? overrides : {};
  const plan = {
    mode,
    lanes: Number.isFinite(Number(o.lanes)) && o.lanes > 0 ? o.lanes : base.lanes,
    stripBatch: Number.isFinite(Number(o.stripBatch)) && o.stripBatch > 0 ? o.stripBatch : base.stripBatch,
    crossWaitMs: Number(o.crossWaitMs) > 0 ? Number(o.crossWaitMs) : base.crossWaitMs,
    scanDeadlineMs: Number(o.scanDeadlineMs) > 0 ? Number(o.scanDeadlineMs) : base.scanDeadlineMs,
    label: base.label,
  };
  if (aiJam === true) {
    plan.aiJam = true;
    plan.netModeWas = mode; /* ईमानदार रिपोर्ट के लिए — नेट तेज़ था, सर्वर जाम था */
    const jamLanes = Number.isFinite(Number(o.lanes)) && o.lanes > 0 ? o.lanes : 2;
    plan.lanes = Math.min(plan.lanes, jamLanes);
    plan.stripBatch = Math.min(plan.stripBatch, 4);
    plan.crossWaitMs = Math.max(plan.crossWaitMs, 120000);
    plan.scanDeadlineMs = Math.max(plan.scanDeadlineMs, 480000); /* 8 मिनट — धैर्य */
    plan.label = 'AI servers पर भीड़';
  }
  return plan;
}

/** ★ T95: जाम के दिन का बैज — नेट ठीक है, सर्वर व्यस्त हैं।
 *  (पुराना संदेश फ़ोन के नेट को दोषी बताता था; मालिक ने
 *  speed-test से 136 Mbps साबित कर दिया था।) */
export function aiJamBadge(plan) {
  const p = plan && plan.mode ? plan : netPlan(null);
  return p.aiJam === true
    ? '🟠 AI servers पर भीड़ — धीरे-धीरे पढ़ेंगे (आपका नेट ठीक है)'
    : '';
}

/** ओवरले/रिपोर्ट के लिए हिंदी badge — तेज़ पर ख़ाली (पहले जैसा
 *  साादा UI), धीमे पर "क्रम-वार" की सूचना। */
export function netBadge(plan) {
  const p = plan && plan.mode ? plan : netPlan(null);
  if (p.mode === 'slow') return '🟡 धीमा नेट — AI क्रम-वार (3 लेन)';
  if (p.mode === 'crawling') return '🟠 बहुत धीमा नेट — AI एक-एक करके (2 लेन)';
  return '';
}

/** UPLOAD LANES — एक छोटा semaphore। limit ≤ 0 या Infinity →
 *  pass-through (तेज़ नेट का पुराना सब-parallel व्यवहार)।
 *  run(fn) कतार में लगाता है; fn को तभी चलाता है जब कोई लेन
 *  ख़ाली हो — यानी असली network-attempt और उसकी समय-सीमा तभी
 *  शुरू होती है जब उसे पूरा bandwidth मिलने वाला हो (कतार में
 *  इंतज़ार deadline को नहीं जलाता)। */
export function makeUploadLanes(limit) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n <= 0) {
    /* unlimited — पहले जैसा */
    return {
      run: (fn) => fn(),
      get active() { return 0; },
      get waiting() { return 0; },
      limit: Infinity,
    };
  }
  let active = 0;
  const queue = [];
  const pump = () => {
    while (queue.length > 0 && active < n) {
      const job = queue.shift();
      active++;
      Promise.resolve()
        .then(job.fn)
        .then(
          (v) => { job.res(v); },
          (e) => { job.rej(e); }
        )
        .finally(() => { active -= 1; pump(); });
    }
  };
  return {
    run(fn) {
      return new Promise((res, rej) => {
        queue.push({ fn, res, rej });
        pump();
      });
    },
    get active() { return active; },
    get waiting() { return queue.length; },
    limit: n,
  };
}
