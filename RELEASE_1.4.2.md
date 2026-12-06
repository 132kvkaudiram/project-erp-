# Kauriram v1.4.2

Android build 110.

On 14 November 2026 Supabase still held a Daily Energy copy with Previous readings and a wholly empty Current column. VIVO held the entered currents. Sync now combines a carry-forward copy with the entered Current column. An operator clearing that column and saving records the clear explicitly.

11 November had a real stored difference in 40 MVA B.B.L. Import Current. The operator confirmed 983.979. The corrected Supabase value was read back and the rest of the day's payload was compared. Matching records now close old conflict notices automatically.

Actual differences between populated readings remain in the review panel, with the date, meter name, direction, column and both values. The banner shows the number of records needing review. It describes the phone and Supabase copies because they may differ even when only one phone was used.
