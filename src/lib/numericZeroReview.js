// A handwritten 8 can lose its waist at small scale. Preserve numeric zero
// as a candidate until an operator checks the original photo.
export function isNumericZero(raw) {
  if(typeof raw==='number')return Number.isFinite(raw)&&raw===0;
  if(typeof raw!=='string')return false;
  const digits=raw.trim().replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d));
  return /^0+(?:[.,]0+)?$/.test(digits);
}

export const needsNumericZeroReview=cell=>(isNumericZero(cell?.raw)||isNumericZero(cell?.v))&&!cell?.numericZeroConfirmed;

// An AI-only zero is held out of SAP until a person checks the original box.
// A photographed outage marker (ON, OFF, TRIP, dash) is explicit and is kept.
export function holdUnconfirmedNumericZeros(grid){
  const next={...(grid||{})};let held=0;
  for(const [hour,sourceRow] of Object.entries(grid||{})){
    if(!sourceRow||typeof sourceRow!=='object')continue;
    let row=sourceRow;
    for(const [key,cell] of Object.entries(sourceRow)){
      if(!cell||typeof cell!=='object'||!isNumericZero(cell.v)||cell.zeroMarker||cell.numericZeroConfirmed||cell.operatorApproval||['manual','const'].includes(cell.s))continue;
      if(row===sourceRow)row={...sourceRow};
      row[key]={...cell,v:'',suggested:String(cell.v),s:'numeric-zero-review',zeroReviewReason:'AI ने 0 पढ़ा है। मूल फोटो में 8/0 की पुष्टि करें; तब तक यह SAP फ़ाइल से बाहर रहेगा।'};
      held++;
    }
    if(row!==sourceRow)next[hour]=row;
  }
  return {grid:next,held};
}
export const numericZeroAgreement=(first,second)=>isNumericZero(first?.raw)&&isNumericZero(second?.raw)&&!first?.problem&&!second?.problem&&second.confidence>=.9;
