# Kauriram v1.4.4

Android build 112. This release improves the Upload to ERP workflow.

- OCR reads the two MW and two MVA columns independently. It retains the decimal point, including a written trailing zero. A bare positive integer or an OCR value above the corresponding transformer rating goes to targeted re-reading and review.
- When a written MVA is unreadable, the station calculation uses the verified load current from the same hour and transformer. The app shows Amp ÷ 4.89 rounded to one decimal and asks the operator to approve the estimate. The SAP template's two load points use MW.
- The table detector keeps the measured printed row positions and accounts for different column widths. It proposes an alignment for a photo with a clear header and a cut edge. The alignment screen highlights uncertain lines for confirmation.
- ERP OCR prepares the first group of crops before doing the remaining crop work. Review thumbnails are encoded once and reused.
