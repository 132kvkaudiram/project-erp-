import {reportShareError} from './reportShareErrors.js';
import {drawPdfText,splitPdfText,pdfTextWidth} from './pdfUnicodeText.js';
import {monthlyReportPeriod} from './dateUtils.js';
import {drawPdfGlass} from './reportGlass.js';
import {getReportTheme,rgb} from '../config/themePalette.js';
/* ============================================================
   PDF EXPORT — A4 landscape, decorated, client-side.
   ------------------------------------------------------------
   Generates a polished, decorated PDF that matches the on-screen
   print layout (teal header band, amber date badge, color-coded
   KPI cards, zebra-striped table, signature boxes, page border,
   watermark). Uses jsPDF.

   Delivery:
     - Android (Capacitor) → writes PDF to cache, shares via Share
       sheet (user can save to Files / Drive / WhatsApp).
     - Web → triggers a browser download.

   Usage:
     import { exportDailyPdf, exportMonthlyPdf } from '../lib/pdf.js';
     await exportDailyPdf({ rec, feeders, station });
   ============================================================ */

import { jsPDF } from 'jspdf';
import { computeDay, computeMonthRange, fmt, fmtPct, fmtReading } from './calc.js';
import { SECTION_ORDER } from '../config/feeders.js';
import { prettyDate, monthLabel, monthLabelHi } from './dateUtils.js';
import { getStationReportIconDataUrl, getStationReportWatermarkDataUrl } from './reportLogo.js';
// NEW (27-Aug-2026): JPG export — lazy-loaded only when "Export JPG" is tapped.
// Vite code-splits this so pdfjs-dist (~2.5MB) is NOT in the main bundle.
const exportDocAsJpgPromise = import('./pdfToJpg.js').then((m) => m.exportDocAsJpg);

// English short forms (jsPDF's built-in Helvetica only covers Latin-1;
// Devanagari would render as garbage, so the PDF uses English labels).
const DIR_SHORT_EN = {
  import: 'Imp',
  export: 'Exp',
  reference: 'Ref',
};

// Page geometry — A4 landscape
const PAGE_W = 297;
const PAGE_H = 210;
const M = 6; // margin mm (tighter to maximise content area)
const CW = PAGE_W - M * 2; // usable content width

// Shared warm palette; legacy names preserve report layout compatibility.
function pdfColors(){
 const {brand:goldBrown,neutral:silver,ink,design}=getReportTheme(),saffron=goldBrown;
 return {
 teal900:rgb(design.header[0]),teal800:rgb(design.table[1]),teal700:rgb(goldBrown[600]),
 teal50:rgb(design.stripe),teal100:rgb(goldBrown[100]),
 orange600:rgb(saffron[600]),yellow500:rgb(goldBrown[700]),violet600:rgb(silver[600]),
 gold600:rgb(saffron[700]),gold500:rgb(saffron[300]),gold50:rgb(saffron[50]),
 importInk:[45,112,65],exportInk:[172,68,38],importSoft:[220,242,225],exportSoft:[255,229,216],emerald700:[4,120,87],crimson700:[185,28,28],white:[255,255,255],black:rgb(ink),
 slate500:rgb(silver[500]),slate300:rgb(silver[300]),slate100:rgb(silver[100]),slate50:rgb(silver[50]),
 amber700:rgb(saffron[600]),amber500:rgb(goldBrown[700]),amber50:rgb(saffron[50]),
 rose700:[185,28,28],maroon900:rgb(goldBrown[600]),maroon800:rgb(goldBrown[800]),maroon700:rgb(goldBrown[600]),
 };
}
// Builders below draw synchronously. Resolve on demand, not at module import,
// so switching a theme also updates already-loaded PDF/JPG export code.
const palettes=new Map();
const COLOR=new Proxy({}, {get(_target,key){const id=getReportTheme().id;if(!palettes.has(id))palettes.set(id,pdfColors());return palettes.get(id)[key]}});

/* ------------------------------------------------------------ */
/* Helper: native share vs web download                          */
/* ------------------------------------------------------------ */
const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.();

async function deliverPdf(doc, filename) {
  if (isNativeAndroid()) {
    try {
      const base64Data = doc.output('datauristring').split(',')[1];
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      const uriResult = await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      });
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: filename.replace('.pdf', ''),
        dialogTitle: 'PDF Export करें / Share करें',
        files: [uriResult.uri],
      });
      return { ok: true, method: 'share' };
    } catch (e) {
      throw reportShareError(e);
    }
  }
  doc.save(filename);
  return { ok: true, method: 'download' };
}

/* ------------------------------------------------------------ */
/* Drawing primitives                                            */
/* ------------------------------------------------------------ */
function fill(doc, [r, g, b]) { doc.setFillColor(r, g, b); }
function stroke(doc, [r, g, b]) { doc.setDrawColor(r, g, b); }
function text(doc, [r, g, b]) { doc.setTextColor(r, g, b); }

function roundedRect(doc, x, y, w, h, r) {
  // jsPDF's roundedRect signature: (x, y, w, h, rx, ry, style)
  try {
    doc.roundedRect(x, y, w, h, r, r, 'F');
  } catch {
    doc.rect(x, y, w, h, 'F');
  }
}

/* ------------------------------------------------------------ */
/* Page border shared by daily and monthly reports              */
/* ------------------------------------------------------------ */
function drawPageChrome(doc, stationName) {
  // Outer thin border
  stroke(doc, COLOR.teal700);
  doc.setLineWidth(0.4);
  doc.rect(M - 2, M - 2, CW + 4, PAGE_H - 2 * (M - 2));
}

/* ------------------------------------------------------------ */
/* Header — teal band with station name + amber date badge       */
/* ------------------------------------------------------------ */
// Keep the original station text; Unicode shaping is handled by drawPdfText.
function latinOnly(s) { return String(s || '').replace(/\s+/g,' ').trim(); }

function drawHeader(doc, { title, subtitle, rightTitle, rightSubtitle, rightSubtitle2, branding }) {
  // Teal header band — 18mm tall (was 22mm)
  const bandH = 18;
  drawPdfGlass(doc,M-2,M-2,CW+4,bandH,getReportTheme().design.header,{radius:2,shadow:true});

  // Amber accent stripe at the very top of the band
  fill(doc, COLOR.amber500);
  doc.rect(M - 2, M - 2, CW + 4, 1.0, 'F');

  // Daily letterhead: the icon is centred against the complete three-line
  // organization/station/division block, with clear space before the date.
  const brandedDaily = !!branding?.icon;
  const stationX = brandedDaily ? M + 19 : M + 1;
  const stationMaxWidth = brandedDaily ? CW - 89 : CW * 0.6;
  if (brandedDaily) {
    drawPdfGlass(doc,M+1,M-.5,14,14,getReportTheme().design.plate,{radius:1.4,shadow:true});
    const iconSize = doc.getImageProperties(branding.icon);
    const iconScale = 12 / Math.max(iconSize.width, iconSize.height);
    const iconW = iconSize.width * iconScale;
    const iconH = iconSize.height * iconScale;
    doc.addImage(branding.icon, 'PNG', M + 1 + (14 - iconW) / 2, M - .5 + (14 - iconH) / 2, iconW, iconH, 'daily-header-icon', 'FAST');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    text(doc, COLOR.teal100);
    drawPdfText(doc,'UTTAR PRADESH POWER TRANSMISSION CORPORATION LTD.', stationX, M + 2, { maxWidth: stationMaxWidth });
  }

  // Left: station name (title) — white, bold, large
  doc.setFont('helvetica', 'bold');
  let stationFontSize = brandedDaily ? 11.5 : 12;
  const stationTitle = latinOnly(title) || '132/33 KV Substation Kauriram';
  doc.setFontSize(stationFontSize);
  if (brandedDaily) {
    while (pdfTextWidth(doc,stationTitle) > stationMaxWidth && stationFontSize > 6.25) {
      stationFontSize -= 0.25;
      doc.setFontSize(stationFontSize);
    }
  }
  text(doc, rgb(getReportTheme().design.title));
  drawPdfText(doc,stationTitle, stationX, M + (brandedDaily ? 7 : 5), { maxWidth: stationMaxWidth });

  // Left: subtitle (division) — teal-100, normal, smaller
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(brandedDaily ? 6.5 : 7);
    text(doc, COLOR.teal100);
    drawPdfText(doc,latinOnly(subtitle), stationX, M + (brandedDaily ? 11.5 : 9), { maxWidth: stationMaxWidth });
  }

  // Right: amber date badge
  const badgeW = 65;
  const badgeH = 12;
  const badgeX = PAGE_W - M - badgeW - 1;
  const badgeY = M;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  text(doc, COLOR.white);
  drawPdfText(doc,rightTitle || 'DAILY LOG', badgeX + badgeW / 2, badgeY + 3, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  text(doc, COLOR.white);
  drawPdfText(doc,latinOnly(rightSubtitle) || '', badgeX + badgeW / 2, badgeY + 7.5, { align: 'center' });

  if (rightSubtitle2) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    text(doc, COLOR.white);
    drawPdfText(doc,latinOnly(rightSubtitle2), badgeX + badgeW / 2, badgeY + 10.5, { align: 'center' });
  }

  // Developer credit bar — teal-700 below the header band (3mm)
  const devY = M + bandH;
  fill(doc, COLOR.teal700);
  doc.rect(M - 2, devY, CW + 4, 3.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  text(doc, COLOR.teal100);
  drawPdfText(doc,'Developed by Sandeep Kumar  ·  ERP Code: 17400793', PAGE_W / 2, devY + 2.3, { align: 'center' });

  return devY + 5.5;
}

/* ------------------------------------------------------------ */
/* KPI strip — color-coded rounded cards                         */
/* ------------------------------------------------------------ */
function drawKpiStrip(doc, y, boxes) {
  const gap = 1.5;
  const w = (CW - gap * (boxes.length - 1)) / boxes.length;
  const h = 11; // was 13 — compacter to fit single page

  boxes.forEach((b, i) => {
    const x = M + i * (w + gap);

    const d=getReportTheme().design;
    const colors=boxes.length===3?d.losses[i]:d.kpis[i%d.kpis.length];
    drawPdfGlass(doc,x,y,w,h,colors,{radius:1.2,shadow:true});

    // Label (small, light)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    text(doc, COLOR.white);
    drawPdfText(doc,b.label, x + 1.5, y + 3, { maxWidth: w - 3 });

    // Value (large, white, bold)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    text(doc, COLOR.white);
    drawPdfText(doc,b.value, x + 1.5, y + h - 2, { maxWidth: w - 3 });
  });

  return y + h + 2.5;
}

/* ------------------------------------------------------------ */
/* Table — zebra striping, teal section bars, transformer subtotal*/
/* ------------------------------------------------------------ */
function drawTable(doc, startY, computed, opts = {}) {
  const colW = opts.colW;
  const colTitles = opts.colTitles;
  const headerH = 6;
  const rowH = 4.2; // was 4.8 — compacter

  // Column header row — teal-800 background, white bold text
  drawPdfGlass(doc,M,startY,CW,headerH,getReportTheme().design.table,{radius:.7});
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  text(doc, COLOR.white);
  colTitles.forEach((t, i) => {
    const x = M + colW.slice(0, i).reduce((a, b) => a + b, 0);
    const align = i === 0 ? 'left' : (i >= 3 && i <= 8 ? 'right' : 'center');
    const tx = align === 'right' ? x + colW[i] - 1
             : align === 'center' ? x + colW[i] / 2
             : x + 1;
    drawPdfText(doc,t, tx, startY + 4.5, { align, maxWidth: colW[i] - 2 });
  });

  let y = startY + headerH;
  let zIndex = 0;

  SECTION_ORDER.forEach((section) => {
    const rows = computed.lines.filter((l) => l.section === section);
    if (!rows.length) return;

    // Page break check
    if (y + rowH * (rows.length + 1) > PAGE_H - 30) {
      doc.addPage();
      drawPageChrome(doc);
      y = opts.onNewPage ? opts.onNewPage(doc) : M + 4;
      drawPdfGlass(doc,M,y,CW,headerH,getReportTheme().design.table,{radius:.7});
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      text(doc, COLOR.white);
      colTitles.forEach((t, i) => {
        const x = M + colW.slice(0, i).reduce((a, b) => a + b, 0);
        const align = i === 0 ? 'left' : (i >= 3 && i <= 8 ? 'right' : 'center');
        const tx = align === 'right' ? x + colW[i] - 1
                 : align === 'center' ? x + colW[i] / 2
                 : x + 1;
        drawPdfText(doc,t, tx, y + 4.5, { align, maxWidth: colW[i] - 2 });
      });
      y += headerH;
    }

    // Section bar — teal-700 with white uppercase text
    drawPdfGlass(doc,M,y,CW,rowH-.4,getReportTheme().design.sections[SECTION_ORDER.indexOf(section)%4],{radius:0});
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    text(doc, COLOR.white);
    drawPdfText(doc,section.toUpperCase(), M + 1, y + 3);

    // On the CHECK / REFERENCE METERS section bar, show the full formula:
    //   Units Recv  –  Units Sent  =  Difference
    // All text at the same baseline + font size as the other numbers — no overflow.
    if (section === 'Check / Reference Meters') {
      const tRecv = computed.buckets?.bus132In || 0;
      const tSent = computed.buckets?.bus33Out || 0;
      const tDiff = tRecv - tSent;
      const colW = opts.colW;
      const recvX = M + colW.slice(0, 6).reduce((a, b) => a + b, 0);
      const recvW = colW[6];
      const sentX = M + colW.slice(0, 7).reduce((a, b) => a + b, 0);
      const sentW = colW[7];
      const subtX = M + colW.slice(0, 8).reduce((a, b) => a + b, 0);
      const subtW = colW[8];
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      text(doc, COLOR.white);
      const recvStr = fmt(tRecv);
      const sentStr = fmt(tSent);
      const recvEnd = recvX + recvW - 1;                     // right edge of the Recv number
      const sentEnd = sentX + sentW - 1;                     // right edge of the Sent number
      const sentStart = sentEnd - pdfTextWidth(doc,sentStr); // LEFT edge of the Sent number
      // FIX (05-Sep-2026, “minus Recv से चिपका हुआ”): the dash used to be
      // centred exactly on the Recv/Sent column SEAM — but the Recv number
      // is right-aligned TO that seam, so the dash sat immediately against
      // the Recv digits while a wide gap opened before the Sent number.
      // Now the dash is centred inside the VISIBLE GAP between the two
      // numbers' CONTENTS (Recv's last digit → Sent's first digit):
      //   725.000      –      719.375
      // Same measurement font as the drawn text, so the centring is exact
      // for any digit widths. Only if the gap is too narrow to hold the
      // dash does it fall back to the old seam position.
      const dashW = pdfTextWidth(doc,'\u2013');
      const gapStart = recvEnd;
      const gapEnd = sentStart;
      const dashX = (gapEnd - gapStart >= dashW + 3)
        ? (gapStart + gapEnd) / 2   // true middle between the two numbers
        : sentX;                    // fallback: old seam-centred position
      // Recv number right-aligned in its column (unchanged)
      drawPdfText(doc,recvStr, recvEnd, y + 3, { align: 'right' });
      // "–" centred BETWEEN THE NUMBERS — reads as: 725.000 – 719.375
      drawPdfText(doc,'\u2013', dashX, y + 3, { align: 'center' });
      // Sent number right-aligned in its column (unchanged)
      drawPdfText(doc,sentStr, sentEnd, y + 3, { align: 'right' });
      // "= 5.625" centred in T/F Subtotal column — same font, no overflow
      drawPdfText(doc,'= ' + fmt(tDiff), subtX + subtW / 2, y + 3, { align: 'center' });
    }


    // On the 33 KV Outgoing Feeders section bar, show "DIFF=<value>"
    // centered INSIDE the T/F Subtotal column, aligned below the TOTAL EXPORT value.
    if (section === '33 KV Outgoing Feeders') {
      const tfImport = computed.transformerSubtotal?.received || 0;
      const tfExport = computed.transformerSubtotal?.sent || 0;
      const diff = tfImport - tfExport;
      const diffStr = 'DIFF=' + fmt(diff);
      // T/F Subtotal column: starts at x = M + 230, width = CW - 230 = 55
      const tfColX = M + 230;
      const tfColW = CW - 230; // 55mm
      const valW = 28;
      const valH = rowH - 0.6;
      // Center the orange box inside the T/F Subtotal column
      const valX = tfColX + (tfColW - valW) / 2;
      const valY = y;
      // Orange fill background
      fill(doc, COLOR.orange600);
      doc.rect(valX, valY, valW, valH, 'F');
      // Bold white text centered
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      text(doc, COLOR.white);
      drawPdfText(doc,diffStr, valX + valW / 2, valY + 3, { align: 'center' });
    }

    y += rowH;

    const trCount = rows.filter(
      (l) => l.section === '132/33 KV Power Transformers' && !l.isReference
    ).length;
    let trSeen = 0;
    // Count reference rows for last-row detection
    const refCount = rows.filter((l) => l.isReference).length;
    let refSeen = 0;
    // Track the first transformer row's Y so we can draw the merged
    // subtotal cell ON TOP of everything else after the section finishes.
    // This is bulletproof against zebra stripes / row borders painting over it.
    let trFirstY = null;
    let trSubtotalData = null;
    // Index of the subtotal column = last column (cells.length === colW.length)
    const subtotalColIdx = colW.length - 1;

    rows.forEach((l) => {
      const isTransformer = l.section === '132/33 KV Power Transformers' && !l.isReference;
      let subtotalCell = null;

      if (isTransformer) {
        trSeen++;
        if (trSeen === 1) {
          // Capture state needed to re-draw the merged cell AFTER all rows.
          trFirstY = y;
          trSubtotalData = {
            importVal: fmt(computed.transformerSubtotal?.received),
            exportVal: fmt(computed.transformerSubtotal?.sent),
            rowSpan: trCount,
          };
          // Mark this cell as "deferred" so the inline renderer skips it.
          subtotalCell = { deferred: true };
        } else {
          subtotalCell = null; // covered by rowSpan
        }
      } else {
        subtotalCell = { dash: true };
      }

      // Zebra striping — even rows get teal-50 background.
      // IMPORTANT: only paint the FIRST (colW.length - 1) columns, NOT the
      // subtotal column. This prevents zebra from overpainting the deferred
      // merged cell on transformer rows.
      const rowBgW = colW.slice(0, subtotalColIdx).reduce((a, b) => a + b, 0);
      if (!l.isReference && zIndex % 2 === 1) {
        fill(doc, COLOR.teal50);
        doc.rect(M, y, rowBgW, rowH, 'F');
      }
      // Reference meter rows — all white background (totals moved to section bar)
      if (l.isReference) {
        refSeen++;
        fill(doc, COLOR.white);
        doc.rect(M, y, CW, rowH, 'F');
      }

      // Row border — also skip the subtotal column for transformer rows
      // (we'll draw the merged box border at the end).
      stroke(doc, COLOR.slate300);
      doc.setLineWidth(0.15);
      if (isTransformer) {
        doc.rect(M, y, rowBgW, rowH);
      } else {
        doc.rect(M, y, CW, rowH);
      }

      const cells = opts.cellText(l);
      cells.push(subtotalCell);

      cells.forEach((cell, i) => {
        const x = M + colW.slice(0, i).reduce((a, b) => a + b, 0);
        if (cell === null) return;
        // Skip deferred cells — they're drawn after the section finishes.
        if (cell && cell.deferred) return;

        if (cell && cell.dash) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          text(doc, COLOR.slate500);
          drawPdfText(doc,'—', x + colW[i] - 1.5, y + 3, { align: 'right' });
          return;
        }

        // Fixed import/export identity in both color themes.
        if(i===1&&(l.dir==='import'||l.dir==='export')){
          fill(doc,l.dir==='import'?COLOR.importSoft:COLOR.exportSoft);
          roundedRect(doc,x+1,y+.45,colW[i]-2,rowH-.9,1.1);
          text(doc,l.dir==='import'?COLOR.importInk:COLOR.exportInk);
          doc.setFont('helvetica','bold');doc.setFontSize(6.2);
          drawPdfText(doc,String(cell),x+colW[i]/2,y+3,{align:'center'});return;
        }
        // Plain cell — font depends on column type
        const isBold = (i === 0) || (i === 6) || (i === 7);
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(6.2);
        // Reference rows: grey text for MF/Diff columns
        // Only the LAST reference row shows totals in white bold (on teal bg)
        const isFirstRef = l.isReference && refSeen === 1;
        if (l.isReference && i < 6 && i !== 3 && i !== 4) {
          text(doc, COLOR.slate500);
        } else if (isFirstRef && (i === 6 || i === 7)) {
          text(doc, COLOR.white);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7);
        } else if (l.isReference && (i === 6 || i === 7)) {
          // Non-last reference rows — dashes in grey
          text(doc, COLOR.slate500);
        } else if (i === 6) {
          text(doc, COLOR.importInk);  // Units received: green
        } else if (i === 7) {
          text(doc, COLOR.exportInk); // Units sent: coral
        } else {
          text(doc, COLOR.black);
        }
        const align = i === 0 ? 'left' : (i >= 3 && i <= 8 ? 'right' : 'center');
        const tx = align === 'right' ? x + colW[i] - 1
                 : align === 'center' ? x + colW[i] / 2
                 : x + 1;
        const textStr = String(cell);
        const maxW = colW[i] - 2;
        if (i === 0 && textStr.length * 1.3 > maxW) {
          drawPdfText(doc,splitPdfText(doc,textStr, maxW), x + 1, y + 2.8, { maxWidth: maxW });
        } else {
          drawPdfText(doc,textStr, tx, y + 3, { align });
        }
      });

      y += rowH;
      if (!l.isReference) zIndex++;
    });

    // ── BULLETPROOF SUBTOTAL CELL ──────────────────────────────
    // Draw the merged T/F Subtotal cell ON TOP of all row backgrounds/borders
    // AFTER the section's rows are done. Nothing painted later can cover it
    // because we're past the row loop.
    if (trFirstY !== null && trSubtotalData) {
      const xSub = M + colW.slice(0, subtotalColIdx).reduce((a, b) => a + b, 0);
      const wSub = colW[subtotalColIdx];
      const boxH = trSubtotalData.rowSpan * rowH;

      // Fill teal-700 background
      drawPdfGlass(doc,xSub,trFirstY,wSub,boxH,getReportTheme().design.subtotal,{radius:.6});

      // Border
      stroke(doc, [223,157,57]);
      doc.setLineWidth(0.45);
      doc.rect(xSub, trFirstY, wSub, boxH);

      // Divider line between Import and Export halves
      stroke(doc, COLOR.teal100);
      doc.setLineWidth(0.2);
      doc.line(xSub + 1, trFirstY + boxH / 2, xSub + wSub - 1, trFirstY + boxH / 2);

      // Labels and values
      const cx = xSub + wSub / 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      text(doc, [196,245,205]);
      drawPdfText(doc,'TOTAL IMPORT', cx, trFirstY + 3, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      text(doc, COLOR.white);
      drawPdfText(doc,trSubtotalData.importVal, cx, trFirstY + 6.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      text(doc, [255,218,193]);
      drawPdfText(doc,'TOTAL EXPORT', cx, trFirstY + boxH / 2 + 3, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      text(doc, COLOR.white);
      drawPdfText(doc,trSubtotalData.exportVal, cx, trFirstY + boxH / 2 + 6.5, { align: 'center' });
    }
  });

  return y + 3;
}

/* ------------------------------------------------------------ */
/* Totals strip — 3 LOSS cards in user-requested order           */
/*   132 KV BUS LOSS → 33 KV BUS LOSS → STATION ALL-OVER LOSS   */
/* (Station Import = [A] and Station Export = [D] were moved    */
/*  UP to the top KPI strip per user request.)                  */
/* ------------------------------------------------------------ */
function drawTotals(doc, y, computed) {
  const boxes = [
    { label: '132 KV BUS LOSS', value: fmtPct(computed.losses?.bus132), tone: 'teal700' },
    { label: '33 KV BUS LOSS',  value: fmtPct(computed.losses?.bus33),  tone: 'amber700' },
    { label: 'STATION ALL-OVER LOSS', value: fmtPct(computed.losses?.station), tone: 'rose700' },
  ];
  return drawKpiStrip(doc, y, boxes);
}

/* ------------------------------------------------------------ */
/* Remarks box — amber tinted                                    */
/* ------------------------------------------------------------ */
function drawRemarks(doc, y, remarks) {
  if (!remarks) return y + 1;
  // Amber-tinted background
  doc.setFont('helvetica','normal');doc.setFontSize(6.5);
  const lines = splitPdfText(doc,String(remarks), CW - 17);
  const boxH = lines.length * 2.8 + 3;
  fill(doc, COLOR.amber50);
  stroke(doc, COLOR.amber500);
  doc.setLineWidth(0.2);
  doc.rect(M, y, CW, boxH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  text(doc, COLOR.amber700);
  drawPdfText(doc,'Remarks:', M + 1.5, y + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  text(doc, COLOR.black);
  drawPdfText(doc,lines.map(l => l.replace(/^Remarks:\s*/, '')), M + 12, y + 3);
  return y + boxH + 2;
}

/* ------------------------------------------------------------ */
/* ------------------------------------------------------------ */
/* Signature boxes — clean layout per user request               */
/* ------------------------------------------------------------
   3 rectangular boxes with a horizontal signature line.
   Below the line: Name (Designation)
   No "Signature of..." text, no "STAMP" text.
*/
function drawSignatures(doc, y, yOffset = 0, margin = M) {
  const finalY = y + yOffset;
  const gap = 5;
  const w = (doc.internal.pageSize.getWidth() - margin * 2 - gap * 2) / 3;
  const h = 18;

  // Outer boxes — 3 columns
  stroke(doc, COLOR.teal800);
  doc.setLineWidth(0.3);
  doc.rect(margin, finalY, w, h);
  doc.rect(margin + w + gap, finalY, w, h);
  doc.rect(margin + (w + gap) * 2, finalY, w, h);

  // Horizontal signature line in the upper-middle of each box
  // BUGFIX (27-Aug-2026, audit-1 #9 / audit-2 #8): COLOR.slate400 was never
  // defined in the palette; the `||` short-circuited to slate300 silently.
  stroke(doc, COLOR.slate300);
  doc.setLineWidth(0.2);
  for (let i = 0; i < 3; i++) {
    const xLeft = margin + i * (w + gap);
    doc.line(xLeft + 3, finalY + 9, xLeft + w - 3, finalY + 9);
  }

  // Name (Designation) text below the line
  const labels = [
    { name: 'Amrendra Yadav',    designation: 'Junior Engineer' },
    { name: 'Amit Chaudhary-AE', designation: 'Sub-Divisional Officer' },
    { name: 'Arvind Kumar',      designation: 'Executive Engineer' },
  ];

  labels.forEach((lb, i) => {
    const xLeft = margin + i * (w + gap);
    const cx = xLeft + w / 2;

    // Name (bold)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    text(doc, COLOR.teal900);
    drawPdfText(doc,lb.name, cx, finalY + 12.5, { align: 'center' });

    // (Designation) (normal, smaller)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    text(doc, COLOR.slate500);
    drawPdfText(doc,`(${lb.designation})`, cx, finalY + 15.5, { align: 'center' });
  });

  return finalY + h + 1;
}

/* ------------------------------------------------------------ */
/* Footer — REMOVED per user request                             */
/* (was not visible properly at the bottom of the page).         */
/* The "Developed by Sandeep Kumar" credit is already shown in   */
/* the teal header band, so no information is lost.              */
/* ------------------------------------------------------------ */
function drawFooter(doc, extra) {
  // intentionally empty — footer removed
}

/* ============================================================ */
/* Daily PDF                                                     */
/* ============================================================ */
/**
 * Build the Daily Energy Log as a jsPDF doc.
 * Refactored (27-Aug-2026): doc-building is separated from delivery
 * so that BOTH the PDF and the new JPG export can share the exact
 * same builder — guaranteeing the JPG looks identical to the PDF.
 */
export function buildDailyDoc({ rec, feeders, station, branding }) {
  const c = computeDay(rec, feeders);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica');

  drawPageChrome(doc);
  const header = {
    title: station?.nameEn || '132/33 KV Substation Kauriram',
    subtitle: [station?.placeEn, station?.divisionEn].filter(Boolean).join('  ·  ')
              || 'Transmission Division-II, Gorakhpur',
    rightTitle: 'DAILY ENERGY LOG',
    rightSubtitle: prettyDate(rec.date),
    branding,
  };
  let y = drawHeader(doc, header);
  const watermarkTop = y;

  y = drawKpiStrip(doc, y, [
    { label: 'STATION IMPORT = [A]', value: fmt(c.station?.importUnits) },
    { label: 'STATION EXPORT = [D]', value: fmt(c.station?.exportUnits) },
    { label: '[A] 132 KV IN',   value: fmt(c.buckets.bus132In) },
    { label: '[B] 132 KV OUT',  value: fmt(c.buckets.bus132Out) },
    { label: '[C] 33 KV IN',    value: fmt(c.buckets.bus33In) },
    { label: '[D] 33 KV OUT',   value: fmt(c.buckets.bus33Out) },
  ]);

  y = drawTable(doc, y, c, {
    colW: [60, 12, 12, 30, 30, 22, 32, 32, CW - 230],
    colTitles: [
      'Feeder / Equipment', 'Dir', 'MF', 'Previous', 'Current',
      'Diff', 'Units Recv', 'Units Sent', 'T/F Subtotal',
    ],
    onNewPage: branding ? currentDoc => drawHeader(currentDoc, header) : undefined,
    cellText: (l) => {
      if (l.isReference) {
        return [
          l.feederEn || l.feeder,
          DIR_SHORT_EN[l.dir],
          '—',
          fmtReading(l.prev),
          fmtReading(l.curr),
          '—',
          '—',
          '—',
        ];
      }
      return [
        l.feederEn || l.feeder,
        DIR_SHORT_EN[l.dir],
        l.mf,
        fmtReading(l.prev),
        fmtReading(l.curr),
        fmt(l.diff),
        fmt(l.unitsReceived),
        fmt(l.unitsSent),
      ];
    },
  });

  y = drawTotals(doc, y, c);
  y = drawRemarks(doc, y, rec.remarks);
  y = drawSignatures(doc, y, 3);
  drawFooter(doc, rec.savedAt ? `Last saved ${new Date(rec.savedAt).toLocaleString('en-IN')}` : null);

  // Paint transparent ink after the table so its white/zebra fills cannot
  // hide the mark. Low opacity keeps every meter value crisp and readable.
  if (branding?.watermark) {
    const lastPage = doc.internal.getCurrentPageInfo().pageNumber;
    for (let page = 1; page <= doc.internal.getNumberOfPages(); page++) {
      doc.setPage(page);
      drawDailyWatermark(doc, branding.watermark, watermarkTop);
    }
    doc.setPage(lastPage);
  }

  return doc;
}

function drawDailyWatermark(doc, image, top) {
  const pageWidth = doc.internal.pageSize.getWidth(), pageHeight = doc.internal.pageSize.getHeight();
  const margin = pageWidth < pageHeight ? 10 : M, areaW = pageWidth - margin * 2;
  const areaH = pageHeight - margin - top;
  const props = doc.getImageProperties(image);
  const ratio = props.width / props.height;
  const h = Math.min(areaH, areaW / ratio);
  const w = h * ratio;
  doc.saveGraphicsState();
  doc.setGState(new doc.GState({ opacity: 0.065 }));
  doc.addImage(image, 'PNG', margin + (areaW - w) / 2, top + (areaH - h) / 2, w, h, 'daily-page-watermark', 'FAST');
  doc.restoreGraphicsState();
}

/** Actual PDF/JPG export paths await the bundled artwork before building. */
export async function buildBrandedDailyDoc({ rec, feeders, station }) {
  if (typeof document !== "undefined") await document.fonts?.ready;
  const [icon, watermark] = await Promise.all([
    getStationReportIconDataUrl(),
    getStationReportWatermarkDataUrl(),
  ]);
  return buildDailyDoc({ rec, feeders, station, branding: { icon, watermark } });
}

export async function exportDailyPdf({ rec, feeders, station }) {
  const doc = await buildBrandedDailyDoc({ rec, feeders, station });
  return deliverPdf(doc, `Daily-Energy-Log-${rec.date}.pdf`);
}

/* ============================================================ */
/* Monthly PDF                                                   */
/* ============================================================ */
export function buildMonthlyDoc({ openRec, closeRec, openDate, closeDate, feeders, station, branding }) {
  const c = computeMonthRange(openRec, closeRec, feeders);
  const closeMy = monthlyReportPeriod(openDate, closeDate);
  const totalDays = new Date(closeMy.year, closeMy.month, 0).getDate();

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica');

  drawPageChrome(doc);
  let y = drawHeader(doc, {
    title: station?.nameEn || '132/33 KV Substation Kauriram',
    subtitle: [station?.placeEn, station?.divisionEn].filter(Boolean).join('  ·  ')
              || 'Transmission Division-II, Gorakhpur',
    branding,
    rightTitle: 'MONTHLY REPORT',
    rightSubtitle: `${monthLabel(closeMy.month, closeMy.year)}`,
    rightSubtitle2: `${totalDays} days  ·  ${openDate} to ${closeDate}`,
  });

  y = drawKpiStrip(doc, y, [
    { label: 'STATION IMPORT = [A]', value: fmt(c.station?.importUnits) },
    { label: 'STATION EXPORT = [D]', value: fmt(c.station?.exportUnits) },
    { label: '[A] 132 KV IN',   value: fmt(c.buckets.bus132In) },
    { label: '[B] 132 KV OUT',  value: fmt(c.buckets.bus132Out) },
    { label: '[C] 33 KV IN',    value: fmt(c.buckets.bus33In) },
    { label: '[D] 33 KV OUT',   value: fmt(c.buckets.bus33Out) },
  ]);

  y = drawTable(doc, y, c, {
    colW: [60, 12, 12, 30, 30, 22, 32, 32, CW - 230],
    colTitles: [
      'Feeder / Equipment', 'Dir', 'MF', 'Opening', 'Closing',
      'Diff', 'Units Recv', 'Units Sent', 'T/F Subtotal',
    ],
    cellText: (l) => {
      if (l.isReference) {
        return [
          l.feederEn || l.feeder,
          DIR_SHORT_EN[l.dir],
          '—',
          fmtReading(l.prev),
          fmtReading(l.curr),
          '—',
          '—',
          '—',
        ];
      }
      return [
        l.feederEn || l.feeder,
        DIR_SHORT_EN[l.dir],
        l.mf,
        fmtReading(l.prev),
        fmtReading(l.curr),
        fmt(l.diff),
        fmt(l.unitsReceived),
        fmt(l.unitsSent),
      ];
    },
  });

  y = drawTotals(doc, y, c);
  y = drawRemarks(
    doc,
    y,
    `Method: Monthly Difference = (Closing Previous Reading of ${closeDate}) - (Opening Current Reading of ${openDate}); Units = Difference × MF.`
  );
  y = drawSignatures(doc, y, 3);
  drawFooter(doc);

  return doc;
}

export async function buildBrandedMonthlyDoc(options){
  if (typeof document !== "undefined") await document.fonts?.ready;
  const [icon,watermark]=await Promise.all([getStationReportIconDataUrl(),getStationReportWatermarkDataUrl()]);
  const doc=buildMonthlyDoc({...options,branding:{icon,watermark}});
  if(watermark)for(let p=1;p<=doc.getNumberOfPages();p++){doc.setPage(p);drawDailyWatermark(doc,watermark,30)}
  return doc;
}

export async function exportMonthlyPdf({ openRec, closeRec, openDate, closeDate, feeders, station }) {
  const doc = await buildBrandedMonthlyDoc({ openRec, closeRec, openDate, closeDate, feeders, station });
  return deliverPdf(doc, `Monthly-Energy-Report-${monthlyReportPeriod(openDate,closeDate).fileMonth}.pdf`);
}

/* ============================================================ */
/* Tripping & Max Load PDF  (portrait A4)                        */
/* ============================================================ */
export function buildTrippingDoc({ record, feeders, station, monthLabelStr, branding }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica');

  const PW = 210, PH = 297;
  const PM = 10;        // margin
  const PCW = PW - PM * 2; // 190 mm usable width
  const rowH = 6.5;
  const headerH = 6;

  // ── Page border ──────────────────────────────────────────
  stroke(doc, COLOR.teal700);
  doc.setLineWidth(0.4);
  doc.rect(PM - 2, PM - 2, PCW + 4, 297 - 2 * (PM - 2));

  // ── Header band ──────────────────────────────────────────
  const bandH = 22;
  drawPdfGlass(doc,PM-2,PM-2,PCW+4,bandH,getReportTheme().design.header,{radius:2,shadow:true});

  // Amber accent stripe
  fill(doc, COLOR.amber500);
  doc.rect(PM - 2, PM - 2, PCW + 4, 1.0, 'F');

  if(branding?.icon){
    drawPdfGlass(doc,PM,PM,16,16,getReportTheme().design.plate,{radius:1.5,shadow:true});
    const iconSize=doc.getImageProperties(branding.icon),scale=14/Math.max(iconSize.width,iconSize.height);
    const iw=iconSize.width*scale,ih=iconSize.height*scale;
    doc.addImage(branding.icon,'PNG',PM+(16-iw)/2,PM+(16-ih)/2,iw,ih,'tripping-header-icon','FAST');
  }
  // Station name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  text(doc, COLOR.white);
  drawPdfText(doc,
    latinOnly(station?.nameEn || '132/33 KV SUBSTATION KAURIRAM'),
    PW / 2, PM + 5, { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  text(doc, COLOR.teal100);
  drawPdfText(doc,
    latinOnly(station?.divisionEn || 'Transmission Division-II, Gorakhpur'),
    PW / 2, PM + 10, { align: 'center' }
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  text(doc, COLOR.white);
  drawPdfText(doc,`Tripping & Max Load Report — ${monthLabelStr}`, PW / 2, PM + 16, { align: 'center' });

  // Dev credit bar
  const devY = PM + bandH;
  fill(doc, COLOR.teal700);
  doc.rect(PM - 2, devY, PCW + 4, 3.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  text(doc, COLOR.teal100);
  drawPdfText(doc,'Developed by Sandeep Kumar  ·  ERP Code: 17400793', PW / 2, devY + 2.3, { align: 'center' });

  let y = devY + 5.5;

  if (record.supplyCoverage) {
    const coverage = record.supplyCoverage;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    text(doc, COLOR.slate500);
    const missing = [...new Set([...(coverage.missingDates || []), ...(coverage.incompleteDates || [])])];
    const status = coverage.complete ? 'Full saved month' : coverage.closed ? 'PARTIAL source records' : 'Month in progress';
    const lines = splitPdfText(doc,`Supply Position: ${coverage.savedDays}/${coverage.totalDays} days saved. ${status}.${missing.length ? ' Missing/incomplete days: ' + missing.map(d => d.slice(0, 2)).join(', ') + '. Missing records are not zero trips.' : ''}${coverage.totalsSource==='saved-monthly-report'?' Saved monthly totals retained.':''} Max/min and max load use saved readings.`, PCW);
    drawPdfText(doc,lines, PM, y + 2);
    y += lines.length * 3 + 4;
  }

  // ─── Helper: draw a section bar ────────────────────────────
  if (record.erpCoverage) {
    const c = record.erpCoverage;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); text(doc, COLOR.slate500);
    const lines = splitPdfText(doc,`ERP reviewed history on this phone: ${c.savedHours}/${c.expectedHours} hours. ${c.complete?'Complete hourly coverage.':'PARTIAL/in-progress.'} Hourly readings may miss intermediate peaks. Manual/saved values retained.${c.estimatedHours?' Approved estimates in '+c.estimatedHours+' hours.':''}`, PCW);
    drawPdfText(doc,lines, PM, y + 2); y += lines.length * 3 + 4;
  }
  function ensureSpace(height) {
    if(y+height<=PH-PM-8)return false;
    doc.addPage();y=PM+5;
    doc.setFont('helvetica','bold');doc.setFontSize(8);text(doc,COLOR.teal800);
    drawPdfText(doc,`Tripping & Max Load — ${monthLabelStr} (continued)`,PM,y);y+=6;
    return true;
  }
  function sectionBar(label, title) {
    ensureSpace(headerH*2+rowH);

    drawPdfGlass(doc,PM,y,PCW,headerH,getReportTheme().design.table,{radius:.7});
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    text(doc, COLOR.white);
    drawPdfText(doc,`${label}.  ${title.toUpperCase()}`, PM + 2, y + 4.8);
    y += headerH;
  }

  // ─── Helper: draw a table ───────────────────────────────────
  function drawPTable(colW, headers, rows) {
    const drawTableHeader=()=>{
    fill(doc, COLOR.teal800);
    doc.rect(PM, y, PCW, headerH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    text(doc, COLOR.white);
    headers.forEach((h, i) => {
      const x = PM + colW.slice(0, i).reduce((a, b) => a + b, 0);
      const align = i === 0 ? 'left' : 'center';
      const tx = align === 'left' ? x + 2 : x + colW[i] / 2;
      drawPdfText(doc,h, tx, y + headerH - 1.8, { align });
    });
    y += headerH;
    };
    ensureSpace(headerH+rowH);drawTableHeader();

    // Data rows
    rows.forEach((row, ri) => {
      if(ensureSpace(rowH))drawTableHeader();
      fill(doc, ri % 2 === 1 ? COLOR.teal50 : COLOR.white);
      doc.rect(PM, y, PCW, rowH, 'F');
      stroke(doc, COLOR.slate300);
      doc.setLineWidth(0.15);
      doc.rect(PM, y, PCW, rowH);

      row.forEach((cell, ci) => {
        const x = PM + colW.slice(0, ci).reduce((a, b) => a + b, 0);
        const isLeft = ci === 0;
        const isBold = ci === colW.length - 1; // last col = total/value
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(7.2);
        if (isBold && !isLeft) {
          text(doc, COLOR.teal800);
        } else if (isLeft) {
          text(doc, COLOR.black);
        } else {
          text(doc, COLOR.slate500);
        }
        const align = isLeft ? 'left' : 'center';
        const tx = align === 'left' ? x + 2 : x + colW[ci] / 2;
        const cellStr = cell !== null && cell !== undefined && cell !== '' ? String(cell) : '—';
        drawPdfText(doc,cellStr, tx, y + rowH - 2, { align, maxWidth: colW[ci] - 3 });
      });
      y += rowH;
    });
    y += 3; // gap after table
  }

  // ═══════════════════════════════════════════════════════
  //  SECTION A — Feeder Tripping Report
  // ═══════════════════════════════════════════════════════
  sectionBar('A', 'Feeder Tripping Report');
  const colWA = [70, 24, 24, 24, 24, 24]; // 190 total
  const headersA = ['Feeder Name', 'O/C', 'E/F', 'O/C + E/F', 'UFR', 'TOTAL'];
  const rowsA = feeders.map((f) => {
    const t = record.tripping?.[f.id] || {};
    const total = (Number(t.oc) || 0) + (Number(t.ef) || 0) + (Number(t.ocef) || 0) + (Number(t.ufr) || 0);
    return [f.name, t.oc || '', t.ef || '', t.ocef || '', t.ufr || '', total || ''];
  });
  drawPTable(colWA, headersA, rowsA);

  // ═══════════════════════════════════════════════════════
  //  SECTION B — Feeder Max Load Report
  // ═══════════════════════════════════════════════════════
  sectionBar('B', 'Feeder Max Load Report');
  const colWB = [80, 36, 38, 36]; // 190 total
  const headersB = ['Feeder Name', 'MAX LOAD (A)', 'Date', 'Time'];
  const rowsB = feeders.map((f) => {
    const ml = record.maxLoad?.[f.id] || {};
    return [f.name, ml.load || '', ml.date || '', ml.time || ''];
  });
  drawPTable(colWB, headersB, rowsB);

  // ═══════════════════════════════════════════════════════
  //  SECTION C — Max/Min Voltage & Capacitor Run Hours
  // ═══════════════════════════════════════════════════════
  sectionBar('C', 'Max/Min Voltage & Capacitor Run Hours');
  const colWC = [80, 36, 38, 36]; // 190 total
  const headersC = ['Parameter', 'Value (kV)', 'Date', 'Time'];
  const voltageKeys = [
    { key: 'kv132_max', label: '132 KV — MAX Voltage' },
    { key: 'kv132_min', label: '132 KV — MIN Voltage' },
    { key: 'kv33_max',  label: '33 KV — MAX Voltage'  },
    { key: 'kv33_min',  label: '33 KV — MIN Voltage'  },
  ];
  const rowsC = voltageKeys.map(({ key, label }) => {
    const v = record.voltage?.[key] || {};
    return [label, v.value || '', v.date || '', v.time || ''];
  });
  // Capacitor Run Hours as last row (spans Value col)
  drawPTable(colWC, headersC, rowsC);

  // Capacitor run hours — separate highlighted row
  const capH = 8;
  ensureSpace(capH+30);
  fill(doc, COLOR.gold50);
  stroke(doc, COLOR.gold600);
  doc.setLineWidth(0.2);
  doc.rect(PM, y, PCW, capH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  text(doc, COLOR.gold600);
  drawPdfText(doc,'Capacitor Run Hours (total for month):', PM + 2, y + 5.5);
  text(doc, COLOR.teal900);
  drawPdfText(doc,record.capacitorRunHours || '—', PM + 90, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  text(doc, COLOR.slate500);
  drawPdfText(doc,'hrs  (HH:MM format)', PM + 110, y + 5.5);
  y += capH + 4;

  // ═══════════════════════════════════════════════════════
  // Daily records remain in the editor; exports show the monthly total once.
  //  Signatures
  // ═══════════════════════════════════════════════════════
  drawSignatures(doc, y, 0, PM);
  y += 20;

  // Generated timestamp
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  text(doc, COLOR.slate500);
  drawPdfText(doc,
    `Generated: ${new Date().toLocaleString('en-IN')}`,
    PW / 2, y + 4, { align: 'center' }
  );

  // BUGFIX (27-Aug-2026, audit-1 #6 / audit-2 #5): tripping records store
  // the month key under `record.key` (see src/lib/tripping.js emptyTrippingRecord),
  // NOT `record.monthKey`. Without this fix the PDF filename was always
  // "Tripping-MaxLoad-Report-report.pdf" because `record.monthKey` was undefined.
  return doc;
}

export async function buildBrandedTrippingDoc(options){
  const [icon,watermark]=await Promise.all([getStationReportIconDataUrl(),getStationReportWatermarkDataUrl()]);
  const doc=buildTrippingDoc({...options,branding:{icon}});
  if(watermark)for(let p=1;p<=doc.getNumberOfPages();p++){doc.setPage(p);drawDailyWatermark(doc,watermark,37)}
  return doc;
}

export async function exportTrippingPdf({ record, feeders, station, monthLabelStr }) {
  const doc = await buildBrandedTrippingDoc({ record, feeders, station, monthLabelStr });
  return deliverPdf(doc, `Tripping-MaxLoad-Report-${record.key || 'report'}.pdf`);
}

/* ============================================================ */
/*  JPG EXPORT — NEW (27-Aug-2026)                              */
/*  ----------------------------------------------------------  */
/*  Each "Export JPG" path reuses the SAME doc-builder used by   */
/*  the PDF export, so the JPG is a pixel-perfect image of the  */
/*  PDF (pages stacked vertically into a single tall image).    */
/*  pdfjs-dist is loaded lazily so the main bundle stays small. */
/* ============================================================ */
export async function exportDailyJpg({ rec, feeders, station }) {
  const doc = await buildBrandedDailyDoc({ rec, feeders, station });
  const exportDocAsJpg = await exportDocAsJpgPromise;
  return exportDocAsJpg(doc, { filename: `Daily-Energy-Log-${rec.date}.jpg` });
}

export async function exportMonthlyJpg({ openRec, closeRec, openDate, closeDate, feeders, station }) {
  const doc = await buildBrandedMonthlyDoc({ openRec, closeRec, openDate, closeDate, feeders, station });
  const exportDocAsJpg = await exportDocAsJpgPromise;
  return exportDocAsJpg(doc, {
    filename: `Monthly-Energy-Report-${monthlyReportPeriod(openDate,closeDate).fileMonth}.jpg`,
  });
}

export async function exportTrippingJpg({ record, feeders, station, monthLabelStr }) {
  const doc = await buildBrandedTrippingDoc({ record, feeders, station, monthLabelStr });
  const exportDocAsJpg = await exportDocAsJpgPromise;
  return exportDocAsJpg(doc, { filename: `Tripping-MaxLoad-Report-${record.key || 'report'}.jpg` });
}

/* ============================================================ */
/*  MONTHLY SUMMARY — WhatsApp text                            */
/*  (NEW, 27-Aug-2026)                                          */
/*  ----------------------------------------------------------  */
/*  Generates a consolidated WhatsApp-ready text summary        */
/*  containing:                                                 */
/*    1. Tripping details (per-feeder O/C, E/F, O/C+E/F, total)  */
/*    2. Max Load per feeder                                    */
/*    3. Max/Min Voltage (132 KV & 33 KV)                       */
/*    4. Capacitor Bank Run Hours (monthly total)               */
/*                                                              */
/*  Used by the "1st-of-Month Reminder" feature — operator      */
/*  taps "Send Monthly Report" and the text is pre-filled       */
/*  in WhatsApp, ready to send to the divisional office.        */
/* ============================================================ */
export function generateMonthlySummaryText({ record, feeders, station, monthLabelStr }) {
  if (!record) return '';
  const lines = [];
  const stationName = station?.name || '132/33 KV S/S KAURIRAM';
  const divider = '────────────────';
  const heavyDivider = '══════════════';

  // Header
  lines.push(`*${stationName}*`);
  lines.push(`*Monthly Summary — ${monthLabelStr || record.key || ''}*`);
  lines.push(`Generated: ${new Date().toLocaleString('en-IN')}`);
  if(record.supplyCoverage){const c=record.supplyCoverage;lines.push(`Supply records: ${c.savedDays}/${c.totalDays} days; ${c.complete?'complete month':c.closed?'partial month':'month in progress'}.`);if(c.missingDates?.length)lines.push(`Missing days: ${c.missingDates.join(', ')} (not zero trips).`);}
  if(record.erpCoverage){const c=record.erpCoverage;lines.push(`ERP reviewed history on this phone: ${c.savedHours}/${c.expectedHours} hours; ${c.complete?'complete hourly coverage':'partial/in-progress'}. Hourly samples may miss intermediate peaks. Manual/saved values retained.`);}
  lines.push(heavyDivider);

  // ── Section A: Tripping ──
  lines.push(`*A. TRIPPING DETAILS*`);
  lines.push(divider);
  let hasAnyTrip = false;
  (feeders || []).forEach((f) => {
    const t = record.tripping?.[f.id] || {};
    const oc = Number(t.oc) || 0;
    const ef = Number(t.ef) || 0;
    const ocef = Number(t.ocef) || 0;
    const ufr = Number(t.ufr) || 0;
    const total = oc + ef + ocef + ufr;
    if (total > 0) {
      const parts = [];
      if (oc)   parts.push(`O/C:${oc}`);
      if (ef)   parts.push(`E/F:${ef}`);
      if (ocef) parts.push(`O/C+E/F:${ocef}`);
      if (ufr) parts.push(`UFR:${ufr}`);
      lines.push(`${f.name}: ${parts.join(' ')} (Total: ${total})`);
      hasAnyTrip = true;
    }
  });
  if (!hasAnyTrip) lines.push(`No tripping recorded this month.`);
  lines.push('');

  // ── Section B: Max Load ──
  lines.push(`*B. MAX LOAD REPORT*`);
  lines.push(divider);
  let hasAnyLoad = false;
  (feeders || []).forEach((f) => {
    const ml = record.maxLoad?.[f.id] || {};
    if (ml.load) {
      const dtStr = ml.date ? ` on ${ml.date}` : '';
      const tmStr = ml.time ? ` @ ${ml.time}` : '';
      lines.push(`${f.name}: ${ml.load} A${dtStr}${tmStr}`);
      hasAnyLoad = true;
    }
  });
  if (!hasAnyLoad) lines.push(`No max load values recorded.`);
  lines.push('');

  // ── Section C: Max/Min Voltage ──
  lines.push(`*C. MAX/MIN VOLTAGE*`);
  lines.push(divider);
  const vKeys = [
    { key: 'kv132_max', label: '132 KV MAX' },
    { key: 'kv132_min', label: '132 KV MIN' },
    { key: 'kv33_max',  label: '33 KV MAX'  },
    { key: 'kv33_min',  label: '33 KV MIN'  },
  ];
  let hasAnyV = false;
  vKeys.forEach(({ key, label }) => {
    const v = record.voltage?.[key] || {};
    if (v.value) {
      const dtStr = v.date ? ` on ${v.date}` : '';
      const tmStr = v.time ? ` @ ${v.time}` : '';
      lines.push(`${label}: ${v.value} kV${dtStr}${tmStr}`);
      hasAnyV = true;
    }
  });
  if (!hasAnyV) lines.push(`No voltage readings recorded.`);
  lines.push('');

  // ── Section D: Capacitor Run Hours ──
  lines.push(`*D. CAPACITOR BANK RUN HOURS*`);
  lines.push(divider);
  const capHrs = record.capacitorRunHours || '';
  if (capHrs) {
    lines.push(`Monthly Total: *${capHrs} hrs*`);
  } else {
    lines.push(`No capacitor hours recorded.`);
  }

  // Daily breakdown summary — show count of days recorded + sum (cross-check).
  const dailyMap = record.dailyCapHours || {};
  const recordedDays = Object.values(dailyMap).filter((v) => v && String(v).trim()).length;
  if (recordedDays > 0) {
    let mins = 0;
    for (const v of Object.values(dailyMap)) {
      if (!v) continue;
      const [h, m] = String(v).split(':').map(Number);
      mins += (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
    }
    const th = Math.floor(mins / 60);
    const tm = mins % 60;
    const sumStr = `${String(th).padStart(2, '0')}:${String(tm).padStart(2, '0')}`;
    lines.push(`Days recorded: ${recordedDays} | Sum of daily: ${sumStr} hrs`);
    if (record.capacitorRunHoursManual) {
      lines.push(`(Monthly total above is manually set — may differ from sum)`);
    }
  }
  lines.push('');
  lines.push(heavyDivider);
  lines.push(`_Automated monthly report — Substation Logbook App_`);
  lines.push(`_Developed by Sandeep Kumar · ERP: 17400793_`);

  return lines.join('\n');
}
