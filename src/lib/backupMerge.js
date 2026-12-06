// A backup restores missing/newer records; it must not erase a newer saved edit.
export function canRestoreRecord(existing,incoming){
  if(!existing)return true;
  const oldTime=Date.parse(existing.savedAt||'')||0,newTime=Date.parse(incoming?.savedAt||'')||0;
  return newTime>oldTime;
}
