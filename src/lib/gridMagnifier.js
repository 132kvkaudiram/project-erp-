// Display-only crop: retain the selected point at the lens centre, even on an
// image edge. No pixel/data changes are made to the OCR source.
export function gridMagnifierView(focus,screenScale,width=200,height=136){
 if(!focus||![focus.x,focus.y,screenScale,width,height].every(Number.isFinite)||screenScale<=0||width<=0||height<=0)return null;
 const scale=Math.max(2,Math.min(12,screenScale*3));
 return {x:focus.x-width/scale/2,y:focus.y-height/scale/2,width:width/scale,height:height/scale,scale};
}
