// Inspect the delivery archive without extracting or printing credentials.
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import yauzl from 'yauzl';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const parts=version.split('.').map(Number);
const since=(major,minor,patch)=>parts[0]>major||parts[0]===major&&(parts[1]>minor||parts[1]===minor&&parts[2]>=patch);
const tag=process.argv[2]||'';
if(!/^[a-z0-9-]{0,40}$/.test(tag))throw Error('Invalid archive tag');
const suffix=tag?`-${tag}`:'';
const path=`releases/Kauriram-Codebase-v${version}${suffix}.zip`;
const prefix=`Kauriram-v${version}/`;
const archiveBytes=await readFile(path);
if(archiveBytes.length>20_000_000)throw Error('Source archive exceeds 20 MB');
const localEnv=await readFile('.env','utf8');
const serviceRole=process.env.SUPABASE_SERVICE_ROLE_KEY||localEnv.match(/^SUPABASE_SERVICE_ROLE_KEY=(.*)$/m)?.[1]?.trim();
const names=[];
let envText='';
const zip=await new Promise((resolve,reject)=>yauzl.open(path,{lazyEntries:true},(e,z)=>e?reject(e):resolve(z)));
await new Promise((resolve,reject)=>{
  zip.on('error',reject);zip.on('end',resolve);
  zip.on('entry',async entry=>{
    try{
      const name=entry.fileName;
      if(!name.startsWith(prefix)||name.split('/').includes('..'))throw Error('Unexpected archive path');
      if(/(^|\/)(node_modules|build|\.gradle[^/]*|\.git)(\/|$)/.test(name))throw Error('Build/cache directory in source archive');
      names.push(name.slice(prefix.length));
      const stream=await new Promise((r,j)=>zip.openReadStream(entry,(e,s)=>e?j(e):r(s)));
      const data=await new Promise((r,j)=>{const chunks=[];stream.on('data',b=>chunks.push(b));stream.on('end',()=>r(Buffer.concat(chunks)));stream.on('error',j)});
      if(serviceRole&&data.includes(Buffer.from(serviceRole)))throw Error('Server credential found in archive: '+name);
      for(const token of data.toString('utf8').match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)||[]){let payload;try{payload=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())}catch{continue}if(payload.role==='service_role')throw Error('Server role JWT found in archive: '+name)}
      if(name===prefix+'.env')envText=data.toString('utf8');
      zip.readEntry();
    }catch(e){zip.close();reject(e)}
  });zip.readEntry();
});
const required=['scripts/test_station_temperature_estimates.mjs','scripts/test_temperature_erp_provenance.mjs','src/lib/remarksPhoto.js','src/lib/remarksTimeGuard.js','scripts/test_remarks_time_guard.mjs','src/lib/ocrCompactPrompts.js','src/lib/ocrProviderPolicy.js','src/lib/ocrPageCache.js','src/lib/cloudVision.js','src/lib/dailyOcrContext.js','scripts/test_supply_station_names.mjs','scripts/test_compact_ocr_prompts.mjs','package.json','package-lock.json','capacitor.config.json','vite.config.js','.env','kauriram.keystore','android/gradlew.bat','android/gradle/wrapper/gradle-wrapper.jar','android/app/build.gradle','android/app/src/main/java/com/kauriram/energy/MainActivity.java','android/app/src/main/java/com/kauriram/energy/OfflineOcrPlugin.java','public/offline-digit/model.json','src/config/offlineOcrRules.js','scripts/patch_capgo_android.mjs','MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md',`RELEASE_${version}.md`];
required.push('src/lib/erpCurrentLimits.js','src/lib/erpPhaseEstimates.js','src/lib/appsavyBatchEngine.js','src/lib/sapLastValues.js','scripts/test_v88_batch.mjs','scripts/test_v88_current_flags.mjs','scripts/test_v88_phase_random.mjs','scripts/test_v88_appsavy_protocol.mjs','scripts/test_v88_sap_last_values.mjs');
required.push('src/lib/ocrScanStore.js','src/lib/ufrFeederGuard.js','src/lib/supplyMonthSummary.js','src/lib/supplyMonthReport.js','src/lib/supplyMonthCsv.js','scripts/test_ocr_scan_store.mjs','scripts/test_ufr_feeder_guard.mjs','scripts/test_supply_month_report.mjs','scripts/test_monthly_export.mjs','scripts/mobile_monthly_ufr_verify.mjs');
required.push('src/components/PhotoSourceSheet.jsx','src/lib/recentPhotos.js','android/app/src/main/java/com/kauriram/energy/RecentPhotosPlugin.java','scripts/mobile_recent_photos_verify.mjs');
required.push('src/lib/erpGridReview.js','src/components/ErpGridCellReview.jsx','scripts/test_erp_grid_review.mjs','scripts/test_cloud_crop_precision.mjs','scripts/mobile_smart_grid_verify.mjs','scripts/mobile_daily_smart_grid_verify.mjs','RELEASE_1.3.66.md','RELEASE_1.3.67.md');
required.push('src/lib/dailyTableDetection.js','src/lib/dailyHeaderHints.js','scripts/test_daily_table_detection.mjs','scripts/test_daily_header_hints.mjs','scripts/mobile_daily_full_page_verify.mjs');
required.push('src/lib/gridSourceCrop.js','src/lib/dailyGridPage.js','src/lib/ocrGridRecovery.js','scripts/test_grid_source_crop.mjs','scripts/test_grid_recovery.mjs','scripts/mobile_daily_accuracy_verify.mjs');
required.push('scripts/test_focused_grid_retry.mjs','scripts/mobile_focused_retry_verify.mjs','scripts/mobile_free_vision_compare.mjs','OPENROUTER_VISION_CHECK_2026-10-17.md');
required.push('scripts/test_erp_peak_hour_rows.mjs');
required.push('src/lib/geminiRequestPolicy.js','src/lib/ocrProviderSelection.js','src/lib/erpReadingApproval.js','src/lib/dailyDecimalSeparator.js','scripts/test_daily_decimal_separator.mjs','scripts/test_gemini_overload_policy.mjs','scripts/test_erp_reading_approval.mjs','scripts/test_erp_explicit_zero_markers.mjs','scripts/test_grid_outline_coverage.mjs','scripts/mobile_approval_cleanup_verify.mjs','scripts/mobile_photo_suite_verify.mjs','PHOTO_TEST_REVIEW_2026-10-18.md','CODEBASE_OCR_REVIEW_2026-10-18.md');
required.push('src/lib/dailyCorrectionOcr.js','src/lib/dailyReadingPattern.js','src/components/ZoomableImage.jsx','src/components/OcrEvidencePreview.jsx','scripts/test_daily_corrections.mjs','scripts/test_daily_reading_pattern.mjs','scripts/mobile_zoom_review_verify.mjs');
required.push('src/lib/gridMagnifier.js','src/components/GridEdgeMagnifier.jsx','src/lib/dailyReadingApproval.js','src/lib/tokenHarborOcr.js','scripts/test_grid_magnifier.mjs','scripts/test_daily_reading_approval.mjs','scripts/test_tokenharbor_ocr.mjs','scripts/mobile_magnifier_verify.mjs','scripts/mobile_daily_approval_verify.mjs','scripts/mobile_supply_v73_verify.mjs');
required.push('src/lib/remarksComplexRepair.js','scripts/test_remarks_complex_repair.mjs');
required.push('scripts/mobile_tokenharbor_fallback_verify.mjs');
required.push('ARGON_OCR_REVIEW_2026-10-21.md','src/lib/remarksTimelineNormalization.js','src/lib/appsavyOutagePolicy.js','src/lib/supplyExport.js','src/components/UserManual.jsx','src/components/OcrMonitor.jsx','scripts/test_argon_remarks.mjs','scripts/test_appsavy_open_outage.mjs','scripts/test_argon_geometry_photos.mjs','scripts/audit_argon_photos.mjs','scripts/mobile_clean_ui_verify.mjs');
required.push('android/app/src/main/java/com/kauriram/energy/StationSharePlugin.java','src/lib/supplyCloudEnvelope.js','src/lib/sapUploadControls.js','src/lib/erpMonthSummary.js','scripts/test_erp_month_summary.mjs','scripts/test_erp_month_store.mjs','scripts/test_sap_session_reset.mjs','scripts/mobile_v79_whatsapp_sync.mjs');
required.push('src/lib/maximumLoad33.js','src/components/MaximumLoad33Card.jsx','scripts/test_maximum_load_33.mjs');
required.push('scripts/mobile_monthly_erp_verify.mjs','scripts/mobile_maximum_load_33_verify.mjs','scripts/test_sap_file_confirm.mjs','scripts/test_sap_delayed_login.mjs');
required.push('scripts/test_sap_webgui_auto.mjs','scripts/mobile_v76_sap_prepare.mjs');
required.push('src/lib/reportLogo.js','src/lib/supplyImageGen.js','public/icon.png','RELEASE_1.3.81.md');
required.push('src/lib/erpMissingReadings.js','src/components/ErpMissingReadingsPanel.jsx','scripts/test_erp_missing_readings.mjs','scripts/mobile_erp_missing_verify.mjs');
required.push('src/config/themePalette.js','src/lib/handwritingViews.js','src/lib/dailyAccuracyReview.js','src/lib/ocrCanvasRotation.js','scripts/test_ocr_canvas_rotation.mjs','scripts/test_daily_accuracy_review.mjs','scripts/test_remarks_photo.mjs','scripts/verify_report_branding.mjs','scripts/mobile_report_branding_verify.mjs','scripts/mobile_ocr_choices_verify.mjs','android/app/src/main/java/com/kauriram/energy/PrintPlugin.java');
required.push('src/components/ThemeSettings.jsx','src/lib/themePreferences.js','scripts/mobile_theme_verify.mjs','RELEASE_1.3.83.md');
required.push('src/config/reportDesign.js','src/lib/reportGlass.js','src/components/GlassKpi.jsx','scripts/mobile_glass_verify.mjs','RELEASE_1.3.84.md');
required.push('scripts/mobile_mva_theme_verify.mjs','RELEASE_1.3.85.md');
required.push('src/lib/reportImageQuality.js','scripts/mobile_monthly_print_verify.mjs','RELEASE_1.3.86.md');
for(const name of required)if(!names.includes(name))throw Error('Required source missing: '+name);
if(tag==='gemini-check-20261016')for(const name of ['scripts/mobile_gemini_grid_evaluate.mjs','GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md'])if(!names.includes(name))throw Error('Gemini evaluation source missing: '+name);
if(tag==='gemini-check-20261017')for(const name of ['scripts/mobile_gemini_grid_evaluate.mjs','GEMINI_GRID_SELECTION_RETRY_2026-10-17.md'])if(!names.includes(name))throw Error('Gemini retry source missing: '+name);
for(const name of ['src/lib/cloudGridOcr.js','src/config/erpStationRules.js','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md'])if(!names.includes(name))throw Error('Grid release source missing: '+name);
for(const name of ['src/components/ErpGridAlignModal.jsx','src/lib/erpGridAlignment.js','scripts/test_erp_grid_alignment.mjs'])if(!names.includes(name))throw Error('Upload alignment source missing: '+name);
for(const name of ['src/lib/erpGridMesh.js','src/lib/erpTableDetection.js','scripts/test_erp_grid_mesh.mjs','scripts/test_erp_table_detection.mjs','scripts/test_daily_current_only.mjs','scripts/test_erp_partial_resume.mjs'])if(!names.includes(name))throw Error('Current release source missing: '+name);
if(!names.includes('scripts/test_erp_edge_crop.mjs'))throw Error('ERP edge-crop regression missing');
for(const name of ['src/lib/ocrImageQuality.js','src/lib/dailyGridAlignment.js','scripts/test_ocr_image_quality.mjs','scripts/test_daily_grid_alignment.mjs','scripts/test_daily_paired_readings.mjs','scripts/test_daily_partial_resume.mjs','scripts/test_cloud_provider_fallback.mjs','scripts/mobile_daily_paired_verify.mjs'])if(!names.includes(name))throw Error('Current image/paired reading source missing: '+name);
if(/^.*SERVICE_ROLE.*$/m.test(envText))throw Error('Server credential variable included in source env');
if(since(1,4,9)) for(const path of ['src/lib/documentPhoto.js','src/components/DocumentPhotoReview.jsx','RELEASE_1.4.9.md']) if(!names.includes(path)) throw Error('Document camera source missing: '+path);
const orderedKeys=['GEMINI_PRIMARY_KEY','GEMINI_SECONDARY_KEY','GEMINI_PREMIUM_KEY_2','GEMINI_PREMIUM_KEY_3','GEMINI_GENERAL_KEY_4','GEMINI_GENERAL_KEY_5','OPENROUTER_API_KEY','GROQ_API_KEY','TOKENHARBOR_API_KEY','OPENCODE_API_KEY_ADDITIONAL'];
if(since(1,3,101)){
  orderedKeys.push('COARENA_API_KEY','EURON_API_KEY');
  for(const file of ['src/lib/compatibleVisionOcr.js','src/lib/numericZeroReview.js','scripts/test_zero_eight_review.mjs',`IMPLEMENTATION_PLAN_${version}.md`])if(!names.includes(file))throw Error('Current OCR source missing: '+file);
}
if(since(1,4,2)&&!names.includes('src/lib/dailyEnergySync.js'))throw Error('Daily Energy sync fix missing');
if(since(1,4,15))for(const file of ['src/lib/erpShiftGate.js','src/lib/gridPhotoResources.js','src/lib/cloudRecordSync.js','scripts/test_erp_shift_gate.mjs','scripts/test_grid_photo_resources.mjs','scripts/test_grid_canvas_loading.mjs','scripts/audit_grid_photos.mjs'])if(!names.includes(file))throw Error('Grid audit source missing: '+file);
if(since(1,4,16))for(const file of ['src/lib/erpOuterRuleEvidence.js','scripts/test_erp_outer_rule_evidence.mjs','scripts/test_erp_leading_digit_recheck.mjs','scripts/compare_photo_truth.mjs'])if(!names.includes(file))throw Error('Curved registration evidence source missing: '+file);
if(since(1,4,17))for(const file of ['src/lib/ocrRulePreview.js','src/lib/handwritingViews.js','src/lib/erpReadingApproval.js','src/lib/ocrProviderPolicy.js','scripts/test_ocr_rule_preview.mjs','scripts/verify_ocr_rule_photo.mjs','scripts/verify_live_erp_photo_source.mjs'])if(!names.includes(file))throw Error('Handwriting recovery source missing: '+file);
for(const name of orderedKeys)if(!new RegExp('^'+name+'=.+$','m').test(envText))throw Error('Requested OCR env configuration missing: '+name);
const result={version,archive:path,bytes:archiveBytes.length,sizeMB:Math.round(archiveBytes.length/10_000)/100,sha256:createHash('sha256').update(archiveBytes).digest('hex'),files:names.length,androidIncluded:true,requiredFilesPresent:true,buildCachesIncluded:false,ocrEnvEntriesVerified:orderedKeys.length,serverCredentialIncluded:false};
await writeFile(`verification/mobile-keys-${version}/source-package-audit${suffix}.json`,JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
