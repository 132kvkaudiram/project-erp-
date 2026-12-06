# Kauriram v1.4.5

Android build 113. Includes the ERP OCR and alignment fixes in v1.4.4.

The 63 and 40 MVA transformer readings now get a same-hour ratio check in both the MW and MVA columns. The app uses the existing tolerance of ±20% around a 2:1 ratio. For two positive readings the review band is 1.6:1 through 2.4:1. Values outside that band require photo review. An operator can accept the reading individually or enter a correction. Where both MW readings are present, the TXT check also catches an unconfirmed unusual ratio. An isolated zero or a missing reading does not imply a ratio.

The two photographed MW values keep their original digits. Local MVA uses the written value when legible or shows the same transformer current divided by 4.89 as an estimate for review.
