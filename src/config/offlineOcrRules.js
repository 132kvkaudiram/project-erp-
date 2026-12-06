// Offline-only instructions and executable thresholds. These rules never
// modify Gemini or OpenRouter prompts and never cause a cloud request.
export const OFFLINE_OCR_RULES=Object.freeze({
 minDigitConfidence:.8,
 maxCurrentDigits:3,
 instructions:[
  'पहले table की दिशा और बॉक्स की सीमाएँ जाँचें; अंक किसी दूसरी पंक्ति या feeder में न जाए।',
  'Daily Energy: पिछली और वर्तमान reading अलग रखें। दशमलव फोटो में दिखे तभी लें; कल की reading से नया अंक या दशमलव न गढ़ें।',
  'ERP: पहले TIME row चुनें; आधे घंटे की पंक्ति को अगले पूरे घंटे की reading न बनाएँ।',
  'R/Y/B को अलग पढ़कर तुलना करें। दो बराबर साफ readings मिलें तो agreement दिखाएँ; अलग हों तो तीनों फोटो सामने रखें।',
  'रंगीन paper, छाया और बॉक्स की लकीर को अंक न समझें; अंकों को अलग, बड़े और केंद्र में करके digit model को दें।',
  'अस्पष्ट, सीमा से बाहर, कम भरोसे वाला या दशमलव खोने की आशंका वाला अंक खाली रखें; सुझाया अंक केवल जाँच में दिखाएँ।',
  'स्टेशन तापमान जाँच: दोनों का कम-से-कम 30°C, 63 MVA का अधिकतम 60°C और 40 MVA का 68°C। सीमा से बाहर अंक फोटो से जाँचें; बदलकर फिट न करें।',
  'दोनों load readings का अनुपात लगभग 2:1 जाँचें। अनुपात गलत हो तो दशमलव और column जाँचें, अनुमान से नई reading न बनाएँ।',
  '63 MVA transformer AMP लगभग 40 MVA के AMP का दोगुना (±3 A) होना चाहिए। अंतर ज्यादा हो तो दोनों फोटो जाँचें; अंक स्वयं न बदलें।',
  '132 kV reading 123–146; 33 kV reading सामान्यतः 32–36, खास कम-वोल्टेज मामले में 31 की फोटो से पुष्टि करें।',
  'खाली बॉक्स या छूटा API जवाब zero नहीं है। current और MW में साफ लिखे ON/TRIP/OFF/S/D/B/D/dash का zero नियम है; तापमान और kV के वास्तविक अंक चाहिए।',
  'Supply Position: केवल साफ feeder, relay और start/end time वाला event मसौदा बनाएँ। अस्पष्ट feeder या missing time का अनुमान न लगाएँ।',
  'हर OCR result के साथ असली फोटो सुरक्षित रहे। operator की जाँच और Apply के बाद ही data form/ERP में जाए।',
 ],
});
export function guardOfflineCandidate({value,status,confidence=0},kind){
 if(value===null||value===undefined)return {value:'',suggested:'',status:'unread'};
 const text=String(value),integerCurrent=/^cur/.test(kind||'')&&!/^\d{1,3}$/.test(text);
 const review=status==='range'||status==='conflict'||integerCurrent||confidence<OFFLINE_OCR_RULES.minDigitConfidence;
 return review?{value:'',suggested:text,status:status==='range'||integerCurrent?'range':status==='conflict'?'conflict':'weak'}:{value:text,suggested:'',status};
}
