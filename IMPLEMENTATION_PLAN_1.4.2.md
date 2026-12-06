# Daily Energy sync repair

1. Read the VIVO conflict details and compare the two dates with Supabase. Confirm an actual different meter value with the operator before editing the server.
2. Treat legacy Daily Energy days with only Previous readings as carry-forward copies when merging with a completed Current entry. Store an explicit marker when a saved operator edit clears the entire Current column. Existing same-cell conflicting values stay in review.
3. Close saved conflict entries when the two copies match or merge successfully. Display the actual count, meter name, direction and column in review.
4. Check the staged blank, completed entry, real zero, intentional clear, single-phone edit and two-phone same-field conflict. Build with the existing signature and test the channel update and cloud readback.
