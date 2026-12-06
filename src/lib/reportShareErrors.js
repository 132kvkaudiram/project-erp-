export const isShareCancelled = error => /cancel|dismiss|aborted|no activity found.*cancel/i.test(String(error?.message||error));
export function reportShareError(error){
  if(!isShareCancelled(error))return error;
  return Object.assign(new Error('शेयर रद्द किया गया। फ़ाइल दोबारा एक्सपोर्ट कर सकते हैं।'),{code:'SHARE_CANCELLED'});
}
