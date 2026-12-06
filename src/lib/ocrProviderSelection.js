// Handwritten offline OCR was retired after phone validation. Native printed
// header detection remains enabled independently of the selected cloud reader.
export const OCR_SCAN_PROVIDERS=Object.freeze(['gemini','openrouter','groq','tokenharbor','euron','coarena']);
export const OFFLINE_HANDWRITING_RETIRED='Offline handwritten OCR इस लिखावट में भरोसेमंद नहीं मिला। नई scan के लिए Gemini, OpenRouter या Groq चुनें; पुरानी scan की जाँच और manual सुधार उपलब्ध हैं।';
export const normalizeOcrProvider=value=>OCR_SCAN_PROVIDERS.includes(value)?value:'gemini';
export function assertOcrScanProvider(value){
 if(value==='offline')throw Error(OFFLINE_HANDWRITING_RETIRED);
 if(!OCR_SCAN_PROVIDERS.includes(value))throw Error('OCR के लिए उपलब्ध cloud reader चुनें।');
 return value;
}
