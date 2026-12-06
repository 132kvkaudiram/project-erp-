# Kauriram v1.4.3

Android build 111. This release completes the Daily Energy sync fix started in v1.4.2.

On 14 November the phone held the Current meter readings while Supabase held the Maximum Load readings of 17.8 MVA and 8.9 MVA. Sync now fills empty sections from the copy that has readings. Actual conflicting numbers remain in review. When an operator clears a previously populated section and saves, the app records that choice explicitly.

The 11 November 40 MVA B.B.L. Import Current correction to 983.979 was confirmed by the operator and read back from Supabase. v1.4.2 closed the stale notice for that date during the VIVO test.
