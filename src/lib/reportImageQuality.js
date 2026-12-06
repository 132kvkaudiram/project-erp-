// Render text at the final resolution, never enlarge an already encoded JPG.
// WhatsApp controls its own HD toggle; these are the app's source file settings.
export const REPORT_JPEG_QUALITY = 0.99;
export const REPORT_PDF_SCALE = 360 / 72;
export const REPORT_CANVAS_SCALE = 3;
export const REPORT_MAX_PIXELS = 32_000_000;
export const REPORT_MAX_SIDE = 8192;
