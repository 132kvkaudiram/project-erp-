import {REPORT_CANVAS_SCALE,REPORT_JPEG_QUALITY} from './reportImageQuality.js';
import {drawGlassPanel} from './reportGlass.js';
import {getReportTheme} from '../config/themePalette.js';
/**
 * supplyImageGen.js
 * ─────────────────────────────────────────────────────────────
 * Generates a branded 9:16 JPEG image of the Daily Supply
 * Position using the Canvas 2D API (zero extra dependencies).
 *
 * Canvas size : 3240 px wide (drawn directly at 3x resolution)
 * Output      : Promise<Blob>   (JPEG, quality 0.99)
 * ─────────────────────────────────────────────────────────────
 */

import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';
import { fromDDMMYYYY, MONTHS_EN, WEEKDAYS } from './dateUtils.js';
import { minsToHHMM, normalizeBdType } from './supplyDb.js';
import { drawStationReportLogo, drawStationReportWatermark } from './reportLogo.js';

/* ── Palette ─────────────────────────────────────────────── */
function supplyColors(t){return {
  bgTop:         t.headerStops[0],
  bgBottom:      t.headerStops[1],
  accentLine:    t.accent,
  headerText:    '#ffffff',
  headerSub:     t.soft,
  cardBg:        '#ffffff',
  cardShadow:    'rgba(18,32,52,0.22)',   // rich floating shadow
  rowBg:         '#ffffff',
  rowAlt:        t.stripe,            // subtle themed stripe
  rowEvent:      t.brand[50],
  rowBorder:     t.brand[200],        // crisp defined row dividers
  rowEventBorder:t.brand[500],
  nameText:      t.ink,
  supplyFull:    t.id==='teal'?'#047857':t.section,
  supplyFault:   '#dc2626',            // red-600 — for < 24:00 hrs (tripping/fault)
  badgeBg:       t.soft,
  badgeBorder:   t.brand[500],
  badgeText:     t.brand[800],
  capBg:         t.brand[50],
  capText:       t.section,
  datePillBg:    t.brand[200],
  datePillText:  t.ink,
}};

/* ── Utilities ───────────────────────────────────────────── */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function clampText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + '\u2026').width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + '\u2026';
}

function prettyDate(ddmmyyyy) {
  const dt = fromDDMMYYYY(ddmmyyyy);
  if (!dt) return ddmmyyyy;
  return `${dt.getDate()} ${MONTHS_EN[dt.getMonth()]} ${dt.getFullYear()}  (${WEEKDAYS[dt.getDay()]})`;
}

function bdLabel(totalMins) {
  return minsToHHMM(totalMins) + ' hrs';
}

/* ── Main export ─────────────────────────────────────────── */
/**
 * @param {object} record  — supply day record  { date, feeders:{} }
 * @param {object} station — { nameEn, divisionEn }
 * @returns {Promise<Blob>} JPEG blob
 */
export async function generateSupplyImageBlob(record, station) {
  const t=getReportTheme(),C=supplyColors(t);
  const W = 1080;
  // We'll set the final H dynamically after computing content height.
  // Use a temp oversized canvas, then crop at the end.
  const HMAX = 1920;
  const canvas = document.createElement('canvas');
  canvas.width  = W * REPORT_CANVAS_SCALE;
  canvas.height = HMAX * REPORT_CANVAS_SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(REPORT_CANVAS_SCALE,REPORT_CANVAS_SCALE);

  /* 1 ── Background ────────────────────────────────────── */
  const pageGrad=ctx.createLinearGradient(0,0,0,HMAX);
  pageGrad.addColorStop(0,t.design.paper);
  pageGrad.addColorStop(0.5,'#ffffff');
  pageGrad.addColorStop(1,t.design.stripe);
  ctx.fillStyle=pageGrad;ctx.fillRect(0,0,W,HMAX);

  // Subtle decorative dot grid
  ctx.fillStyle = t.id==='teal'?'rgba(15,118,110,0.035)':'rgba(180,88,22,0.035)';
  for (let ry = 0; ry < HMAX; ry += 48) {
    for (let rx = 0; rx < W; rx += 48) {
      ctx.beginPath();
      ctx.arc(rx + 24, ry + 24, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 2 ── Header strip ─────────────────────────────────── */
  drawGlassPanel(ctx,20,18,W-40,188,t.design.header,{radius:22});

  // Top & header gold/brand accent bar
  ctx.fillStyle = C.accentLine;
  ctx.fillRect(0, 0, W, 8);

  let y = 78;
  ctx.textAlign = 'left';

  // Centre the mark against the complete three-line letterhead, including
  // the division line rather than just the organisation/station lines.
  await drawStationReportLogo(ctx, 44, 56, 126);
  const headerTextX = 210;
  const headerMaxWidth = W - headerTextX - 44;
  const headerText = (value, fontSize, bold = false) => {
    let size = fontSize;
    ctx.font = `${bold ? 'bold ' : ''}${size}px Arial`;
    while (ctx.measureText(value).width > headerMaxWidth && size > 16) {
      size--;
      ctx.font = `${bold ? 'bold ' : ''}${size}px Arial`;
    }
    ctx.fillText(value, headerTextX, y, headerMaxWidth);
  };

  // Org name
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  headerText('U.P. POWER TRANSMISSION CORPORATION LIMITED', 26, true);

  // All letterhead lines share the single glossy header panel.
  y += 56;
  ctx.fillStyle = t.design.title;
  headerText(station?.nameEn || '132/33 KV SUBSTATION KAURIRAM', 46, true);

  // Division
  y += 45;
  ctx.fillStyle = C.headerSub;
  headerText(station?.divisionEn || 'Transmission Division-II, Gorakhpur', 27);

  const PAD      = 44;
  const cardX    = PAD;
  const cardW    = W - PAD * 2;
  const ROW_H    = 102;
  const HDR_H    = 62;
  const mainFeeders = SUPPLY_FEEDERS.filter((f) => !f.isCapBank);
  const capFeeder   = SUPPLY_FEEDERS.find((f) => f.isCapBank);
  const totalRows   = mainFeeders.length + (capFeeder ? 1 : 0);
  const cardH       = HDR_H + totalRows * ROW_H + 24;
  const cardTop     = y + 114 + 72 + 58;
  const footY       = cardTop + cardH + 40;
  const finalH      = footY + 36 + 12 + 8;
  const watermarkTop = 212;
  // Outer decorative border frame around the report canvas
  ctx.save();
  roundRect(ctx, 12, 12, W - 24, finalH - 24, 26);
  ctx.strokeStyle = t.brand[300];
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // The same full-body bounds are reused when the opaque feeder-card
  // backgrounds are painted. This keeps a single continuous watermark.
  const paintBodyWatermark = () => drawStationReportWatermark(
    ctx, 0, watermarkTop, W, finalH - watermarkTop - 8, { opacity: 0.08 },
  );
  await paintBodyWatermark();

  /* 3 ── "SUPPLY POSITION" title ───────────────────────── */
  y += 114;
  ctx.textAlign = 'center';
  ctx.font = 'bold 90px Arial';
  ctx.fillStyle = t.design.table[0];
  ctx.fillText('SUPPLY POSITION', W / 2, y);

  // Double decorative underline with center diamond accent
  const tw = ctx.measureText('SUPPLY POSITION').width;
  const ulX = (W - tw) / 2;
  const ulGrad = ctx.createLinearGradient(ulX, 0, ulX + tw, 0);
  ulGrad.addColorStop(0, 'rgba(0,0,0,0)');
  ulGrad.addColorStop(0.15, C.accentLine);
  ulGrad.addColorStop(0.5, t.brand[600]);
  ulGrad.addColorStop(0.85, C.accentLine);
  ulGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.strokeStyle = ulGrad;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ulX, y + 18);
  ctx.lineTo(ulX + tw, y + 18);
  ctx.stroke();

  /* 4 ── Date badge (glass pill with drop-shadow) ── */
  y += 72;
  const dateStr = prettyDate(record.date);
  ctx.font = 'bold 34px Arial';
  const badgePad = 48;
  const badgeW = ctx.measureText(dateStr).width + badgePad * 2;
  const badgeH = 64;
  const badgeX = (W - badgeW) / 2;
  const badgeY = y - 45;

  drawGlassPanel(ctx,badgeX,badgeY,badgeW,badgeH,t.design.badge,{radius:badgeH/2});
  ctx.fillStyle='#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(dateStr, W / 2, y);

  /* 5 ── Feeder card ────────────────────────────────────── */
  y += 58;

  // Premium floating drop shadow
  ctx.shadowColor   = C.cardShadow;
  ctx.shadowBlur    = 34;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, cardX, y, cardW, cardH, 28);
  ctx.fillStyle = C.cardBg;
  ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  // Column header with glass treatment
  ctx.save();
  roundRect(ctx, cardX, y, cardW, cardH, 28);
  ctx.clip();
  drawGlassPanel(ctx,cardX,y,cardW,HDR_H,t.design.table,{radius:0,shadow:false});
  ctx.restore();

  // Paint the opaque stripes first, then the watermark, then all report
  // text. Drawing a watermark beneath each original row fill hid it.
  ctx.save();
  roundRect(ctx, cardX, y, cardW, cardH, 28);
  ctx.clip();
  mainFeeders.forEach((f, i) => {
    const fd = record.feeders?.[f.id] || {};
    const hasEvent = ['bdMinutes', 'ocMin', 'efMin', 'ocefMin', 'ufrMin', 'oc', 'ef', 'ocef', 'ufr']
      .some(key => (Number(fd[key]) || 0) > 0);
    ctx.fillStyle = hasEvent ? C.rowEvent : (i % 2 === 1 ? C.rowAlt : C.rowBg);
    ctx.fillRect(cardX, y + HDR_H + i * ROW_H, cardW, ROW_H);
  });
  if (capFeeder) {
    ctx.fillStyle = C.capBg;
    ctx.fillRect(cardX, y + HDR_H + mainFeeders.length * ROW_H, cardW, ROW_H);
  }
  // Exclude the dark table-heading band so its contrast is unchanged.
  ctx.beginPath();
  ctx.rect(cardX, y + HDR_H, cardW, cardH - HDR_H);
  ctx.clip();
  await paintBodyWatermark();
  ctx.restore();

  ctx.font = 'bold 28px Arial';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText('Feeder / Equipment', cardX + 34, y + HDR_H - 18);
  ctx.textAlign = 'right';
  ctx.fillText('Supply Hours', cardX + cardW - 34, y + HDR_H - 18);

  /* 6 ── Feeder rows ────────────────────────────────────── */
  const innerX  = cardX + 34;
  const innerW  = cardW - 68;
  const supplyX = cardX + cardW - 34;
  let rowY = y + HDR_H;

  // Clip to card corners so rows don't bleed out
  ctx.save();
  roundRect(ctx, cardX, y, cardW, cardH, 28);
  ctx.clip();

  mainFeeders.forEach((f) => {
    const fd     = record.feeders?.[f.id] || {};
    const supply = fd.supply || f.defaultHrs;
    const bd     = Number(fd.bdMinutes) || 0;
    const ocMin  = Number(fd.ocMin)  || 0;
    const efMin  = Number(fd.efMin)  || 0;
    const ocefMin= Number(fd.ocefMin)|| 0;
    const oc     = Number(fd.oc)     || 0;
    const ef     = Number(fd.ef)     || 0;
    const ocef   = Number(fd.ocef)   || 0;
    const ufrMin = Number(fd.ufrMin) || 0; // ★ T80
    const totalDowntime = ocMin + efMin + ocefMin + ufrMin + bd;
    const totalTrips    = oc + ef + ocef + (Number(fd.ufr) || 0); // ★ T80
    const hasEvent = totalDowntime > 0 || totalTrips > 0;

    // Left event accent bar
    if (hasEvent) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cardX, rowY, 9, ROW_H);
    } else {
      ctx.fillStyle = t.brand[400];
      ctx.fillRect(cardX, rowY, 5, ROW_H);
    }

    // Row divider
    ctx.strokeStyle = C.rowBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cardX, rowY);
    ctx.lineTo(cardX + cardW, rowY);
    ctx.stroke();

    // Feeder name
    ctx.fillStyle = C.nameText;
    ctx.font = 'bold 38px Arial';
    ctx.textAlign = 'left';
    const nameMaxW = hasEvent ? innerW * 0.50 : innerW * 0.62;
    ctx.fillText(clampText(ctx, f.name, nameMaxW), innerX, rowY + 42);

    // Event badge
    if (hasEvent) {
      const loc = (fd.location || fd.bdLocation || fd.tripLocation || 'dist') === 'trans' ? 'Trans END' : 'Dist END';
      const parts = [];

      // Tripping parts (hybrid count + duration)
      for (const [minF, cntF, label] of [
        ['ocMin', 'oc', 'O/C'],
        ['efMin', 'ef', 'E/F'],
        ['ocefMin', 'ocef', 'OC+EF'],
        ['ufrMin', 'ufr', 'UFR'], // ★ T80
      ]) {
        const mins  = Number(fd[minF]) || 0;
        const count = Number(fd[cntF]) || 0;
        if (count > 0 && mins > 0) {
          parts.push(`${count}×${minsToHHMM(mins)} hr ${label}`);
        } else if (count > 0) {
          parts.push(`${count} ${label} trip`);
        } else if (mins > 0) {
          parts.push(`${minsToHHMM(mins)} hr ${label}`);
        }
      }
      // Major downtime
      if (bd > 0) {
        const rawType = normalizeBdType(fd.bdType);
        const typeLabel = rawType === 'bdsd' ? 'B/D+S/D' : rawType === 'roasting' ? 'Rostering' : 'S/D';
        parts.push(`${bdLabel(bd)} ${typeLabel}`);
      }
      const remarkStr = String(fd.remark || '').trim();
      const remarkHasEnd = remarkStr
        && (/(?:dist|transco|trans)\s*end/i.test(remarkStr) || /\(\s*T\s*\)/i.test(remarkStr));
      if (!remarkHasEnd) parts.push(loc);
      if (remarkStr) parts.push(remarkStr);

      const evStr = parts.join(' · ');
      ctx.font = 'bold 22px Arial';
      const bW  = Math.min(ctx.measureText(evStr).width + 30, innerW - 14);
      const bH  = 36;
      const bX  = innerX;
      const bY  = rowY + 54;

      roundRect(ctx, bX, bY, bW, bH, bH / 2);
      ctx.fillStyle = C.badgeBg;
      ctx.fill();
      ctx.strokeStyle = C.badgeBorder;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = C.badgeText;
      ctx.textAlign = 'left';
      ctx.fillText(clampText(ctx, evStr, bW - 28), bX + 15, bY + 25);
    }

    // Supply hours — conditional typography
    ctx.textAlign = 'right';
    const isMax = supply === '24:00';
    if (isMax) {
      ctx.fillStyle = C.supplyFull;
      ctx.font = 'bold 46px Arial';
    } else {
      ctx.fillStyle = C.supplyFault;
      ctx.font = '900 48px Arial';
    }
    ctx.fillText(supply + ' hrs', supplyX, rowY + 62);

    rowY += ROW_H;
  });

  /* 7 ── Capacitor Bank row ─────────────────────────────── */
  if (capFeeder) {
    const fd     = record.feeders?.[capFeeder.id] || {};
    const supply = fd.supply || capFeeder.defaultHrs;

    ctx.fillStyle = t.brand[600];
    ctx.fillRect(cardX, rowY, 7, ROW_H);

    ctx.strokeStyle = t.brand[300];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX, rowY);
    ctx.lineTo(cardX + cardW, rowY);
    ctx.stroke();

    ctx.fillStyle = t.section;
    ctx.font = 'bold 32px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('\uD83D\uDD0B  Capacitor Bank', innerX, rowY + 40);
    ctx.font = 'bold 22px Arial';
    ctx.fillStyle = t.neutral[600];
    ctx.fillText('Run Hours', innerX, rowY + 74);

    // Capacitor: 00:00 = off (full), anything else = ran (highlight)
    const capIsOff = supply === '00:00';
    if (capIsOff) {
      ctx.fillStyle = C.supplyFull;
      ctx.font = 'bold 46px Arial';
    } else {
      ctx.fillStyle = C.supplyFault;
      ctx.font = '900 48px Arial';
    }
    ctx.textAlign = 'right';
    ctx.fillText(supply + ' hrs', supplyX, rowY + 62);
    rowY += ROW_H;
  }

  ctx.restore(); // end card clip

  // Crisp outer card border
  ctx.save();
  roundRect(ctx, cardX, y, cardW, cardH, 28);
  ctx.strokeStyle = t.brand[300];
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  /* 8 ── Footer (compact — cropped right below last text) ─ */
  const now   = new Date();
  const tStr  = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const dStr  = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  ctx.textAlign = 'center';
  ctx.font = 'bold 24px Arial';
  ctx.fillStyle = t.muted;
  ctx.fillText(`Generated ${tStr}  \u00b7  ${dStr}`, W / 2, footY);

  ctx.font = 'bold 22px Arial';
  ctx.fillStyle = t.section;
  ctx.fillText('Developed by Sandeep Kumar (ERP: 17400793)', W / 2, footY + 36);

  // Bottom accent bar — drawn at the dynamic bottom
  ctx.fillStyle = C.accentLine;
  ctx.fillRect(0, finalH - 8, W, 8);

  /* 9 ── Crop & Export ─────────────────────────────────── */
  const out = document.createElement('canvas');
  out.width  = W * REPORT_CANVAS_SCALE;
  out.height = finalH * REPORT_CANVAS_SCALE;
  const octx = out.getContext('2d');
  octx.drawImage(canvas, 0, 0, out.width, out.height, 0, 0, out.width, out.height);

  return new Promise((resolve, reject) => {
    out.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas.toBlob failed'))),
      'image/jpeg',
      REPORT_JPEG_QUALITY,
    );
  });
}
