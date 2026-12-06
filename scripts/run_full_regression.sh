#!/bin/bash
# पूर्ण रिग्रेशन — सभी suites सही loader के साथ (T85, 07-Oct-2026)
cd "$(dirname "$0")/.." || exit 1

EX="node --experimental-loader ./scripts/extensionless-loader.mjs"
CG="node --experimental-loader ./scripts/capgo-mock-loader.mjs --experimental-loader ./scripts/extensionless-loader.mjs"
LF="node --experimental-loader ./scripts/localforage-mock-loader.mjs --experimental-loader ./scripts/extensionless-loader.mjs"

EXT_LOADER="test_appsavy_captcha_login test_appsavy_native_login test_appsavy_otp_login test_appsavy_push test_appsavy_transport_t39 test_erp_numeric_zero_review test_grid_boundary_fallback test_zero_eight_review test_erp_orient test_erp_upload test_sap_webgui test_t64_temp_trio test_t65_acid test_tier55_fixes"
CAPGO_LOADER="test_sap_webgui_auto test_t65_webgui test_t70_upload_reliability test_t71_f4_upload test_t72_speed_temp_reset test_t85_phase_spread_webgui test_t86_loadpair_current"
LF_LOADER="test_audit3_fixes test_audit5_fixes test_erp_month_store test_maximum_load_33 test_remarks_events_store test_station_tf_feeder test_supply_month_report test_t120_explicit_save test_tier33_1_bugfixes test_tripping_pipeline"
SKIP="test_api_alive"

pass=0; fail=0; failed=""
for f in scripts/test_*.mjs; do
  name=$(basename "$f" .mjs)
  if echo " $SKIP " | grep -q " $name "; then
    echo "SKIP $name (live-only)"; continue
  fi
  if echo " $CAPGO_LOADER " | grep -q " $name "; then CMD="$CG $f"
  elif echo " $LF_LOADER " | grep -q " $name "; then CMD="$LF $f"
  elif echo " $EXT_LOADER " | grep -q " $name "; then CMD="$EX $f"
  else CMD="node $f"; fi
  if $CMD > /tmp/reg_$name.log 2>&1; then
    pass=$((pass+1))
  else
    fail=$((fail+1)); failed="$failed $name"
    echo "FAIL $name:"; tail -5 /tmp/reg_$name.log | sed 's/^/    /'
  fi
done
echo ""
echo "══ REGRESSION: $pass pass, $fail fail ══"
[ -n "$failed" ] && echo "failed:$failed"
exit $fail
