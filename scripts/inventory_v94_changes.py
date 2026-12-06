from pathlib import Path
import zipfile,hashlib,json,re
root=Path(__file__).resolve().parent.parent
baseline=root/'releases/Kauriram-Codebase-v1.3.91-appeal-submitted.zip'
pattern=re.compile(r'^(src/|android/app/src/main/(java|res)/|android/app/src/main/AndroidManifest\.xml$|android/(?:app/)?[^/]+\.gradle$|android/gradle\.properties$|scripts/[^/]+\.(mjs|js|ps1|py)$|(?:package(?:-lock)?\.json|vite\.config\.js|capacitor\.config\.json|index\.html)$)')
def accepted(name):
 return bool(pattern.search(name)) and not re.search(r'(^|/)(build|node_modules|\.gradle[^/]*|\.git)(/|$)',name) and 'assets/public/' not in name
old={}
with zipfile.ZipFile(baseline) as z:
 for item in z.infolist():
  name=item.filename.split('/',1)[-1]
  if not item.is_dir() and accepted(name):old[name]=hashlib.sha256(z.read(item)).hexdigest()
current={}
for folder in ['src','scripts','android']:
 for p in (root/folder).rglob('*'):
  name=p.relative_to(root).as_posix()
  if p.is_file() and accepted(name):current[name]=hashlib.sha256(p.read_bytes()).hexdigest()
for name in ['package.json','package-lock.json','vite.config.js','capacitor.config.json','index.html']:
 p=root/name
 if p.exists():current[name]=hashlib.sha256(p.read_bytes()).hexdigest()
changes=[{'path':name,'change':'added' if name not in old else 'removed' if name not in current else 'modified'} for name in sorted(old.keys()|current.keys()) if old.get(name)!=current.get(name)]
counts={kind:sum(c['change']==kind for c in changes) for kind in ['added','modified','removed']}
report={'baseline':str(baseline),'baselineSha256':hashlib.sha256(baseline.read_bytes()).hexdigest(),'version':'1.3.94','changedFiles':len(changes),'counts':counts,'changes':changes}
(root/'verification/mobile-keys-1.3.94/source-comparison.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
lines=['# v1.3.91 से v1.3.94 तक बदलाव','',f"14 नवंबर 2026 · **{len(changes)} स्रोत/टेस्ट/बिल्ड फ़ाइलें बदलीं: {counts['modified']} संशोधित, {counts['added']} नई, {counts['removed']} हटाई गईं।**",'', 'यह SHA-256 से पुरानी ZIP और मौजूदा फ़ाइलों का मिलान है। यह फ़ाइलों की गिनती है, अलग-अलग सुविधाओं या commits की गिनती नहीं। Generated assets, caches, APK, दस्तावेज़, keys और sample photos इस गणना में शामिल नहीं हैं।','',f'Baseline: `{baseline.name}`','', '## प्रमुख काम','', '- चार-दिशा ERP table detection, छपे header से उल्टी फोटो की पहचान, जरूरत पर विस्तृत deskew और कटे किनारों पर manual correction।','- ERP/Daily में converging table rules से perspective correction; चुने corners मूल फोटो पर वापस map होते हैं। अंतिम cell crop मूल pixels से बनता है।','- Daily Energy के Previous/Present की tilted-table पहचान और मूल pixels से grid/cell review। Supply की पूरी फोटो में printed rules से deskew, फिर remarks crop।','- सभी कैमरा प्रवेशों में HD still request; सही दिशा की मूल JPEG दोबारा resize/encode किए बिना; system camera पर width cap हटाया। बड़े temporary rotations पर memory सीमा।','- rear camera/lens selection, blur/dark/glare पर review; lens बदलते समय shutter बंद, cancel पर देर से आए camera stream की सफाई।','- वास्तविक sync failures, server/permission/network के अलग कारण, bounded retry, partial store failures की सही सूचना, sensitive data redaction।','- runtime और screen failures का स्थानीय redacted error panel; जरूरी चेतावनी सामने; ⓘ पर grid, sync, OCR model और remarks की अतिरिक्त जानकारी।','- OpenRouter timeout का failure type सुरक्षित रखकर उसी फोटो का automatic fallback; असफल remarks photo भी सुरक्षित, same-photo retry और समय/तारीख सुरक्षित।','- उपयोगकर्ता द्वारा पुष्टि किए हस्तलिखित 8 का छोटा shape hint; वास्तविक 0 या अनिश्चित समय को मनमाने ढंग से नहीं बदला जाता।','- Android backup के लिए वास्तविक file write/read-back; अधूरी export को सफलता नहीं दिखाना। यह पूर्ण Android device backup नहीं है।','- v1.3.93 से मौजूद live camera paper-outline, worker, provider-budget और crop सुधार भी इस cumulative तुलना में शामिल हैं।','', '## फ़ाइल सूची','', '| प्रकार | फ़ाइल |','|---|---|']
lines += [f"| {c['change']} | `{c['path']}` |" for c in changes]
(root/'CHANGES_SINCE_1.3.91_TO_1.3.94.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(json.dumps({'changedFiles':len(changes),**counts}))
