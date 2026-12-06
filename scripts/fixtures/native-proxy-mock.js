// The real Capacitor proxy manufactures a method for ANY property, including
// `then`. Native plugins must therefore be wrapped before async return.
export function proxyPlugin(name) {
  return new Proxy({}, {get(_target, method) {
    if(method==='then') {globalThis.__nativeThenReads++;return ()=>Promise.reject(Error(`${name}.then is not implemented`));}
    if(method==='request')return async options=>{
      globalThis.__nativeRequests.push(options);
      return {status:200,data:JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"ok":true}'}]}}]})};
    };
    if(method==='openWebView')return async options=>{globalThis.__browserOpens.push(options);return {}};
    if(method==='addListener')return async()=>({remove:async()=>{}});
    return async()=>({});
  }});
}
export const CapacitorHttp=proxyPlugin('CapacitorHttp');
export const InAppBrowser=proxyPlugin('InAppBrowser');
export const registerPlugin=name=>proxyPlugin(name);
export const Capacitor={isNativePlatform:()=>true};
