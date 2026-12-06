/* One entry point for every OCR photo (ERP, Daily, Supply, Offline).
   Camera → in-app HD camera at the sensor's largest still size; if that
   cannot start, the phone's camera app is used without a resize request.
   Gallery → system picker. Returns {dataUrl} or {dataUrl:null} on cancel. */
export async function takeSheetPhoto(source, { title, mode, resultType = 'dataUrl', quality = 97 } = {}) {
  if (source === 'camera') {
    try {
      const { captureHdPhoto } = await import('../components/HdCameraModal.jsx');
      const uri = await captureHdPhoto({ title, mode });
      return { dataUrl: uri, webPath: uri, via: 'hd' };
    } catch (e) {
      console.warn('[sheetCamera] in-app HD camera unavailable, using system camera:', e?.message || e);
    }
  }
  const { Camera, CameraSource, CameraResultType } = await import('@capacitor/camera');
  const photo = await Camera.getPhoto({
    source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
    resultType: resultType === 'uri' ? CameraResultType.Uri : CameraResultType.DataUrl,
    quality: source === 'camera' ? 100 : quality,
    correctOrientation: true,
    allowEditing: false,
    saveToGallery: false,
  });
  return { ...photo, via: 'system' };
}
