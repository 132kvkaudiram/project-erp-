export async function resolve(specifier,context,nextResolve) {
  if(specifier==='@capacitor/core'||specifier==='@capgo/inappbrowser')return {url:new URL('./fixtures/native-proxy-mock.js',import.meta.url).href,shortCircuit:true};
  return nextResolve(specifier,context);
}
