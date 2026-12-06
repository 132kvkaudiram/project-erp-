import {Capacitor} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {initializeTheme,setTheme,getTheme,THEME_STORAGE_KEY,THEME_CHANGE_EVENT} from '../config/themePalette.js';

// WebView localStorage is a fast first-paint cache. Android Preferences also
// keeps the choice if the process stops before Chromium flushes that cache.
export function initializeAppearance(){
  initializeTheme();
  if(!Capacitor.isNativePlatform())return;
  let changed=false,pending=Promise.resolve();
  window.addEventListener(THEME_CHANGE_EVENT,()=>{
    changed=true;
    const value=getTheme();
    pending=pending.catch(()=>{}).then(()=>Preferences.set({key:THEME_STORAGE_KEY,value}));
    pending.catch(()=>{}); // localStorage remains the fallback on bridge failure.
  });
  Preferences.get({key:THEME_STORAGE_KEY}).then(({value})=>{
    if(changed)return; // A fresh user choice takes priority over startup hydration.
    if(value==='teal'||value==='saffron')setTheme(value);
    else Preferences.set({key:THEME_STORAGE_KEY,value:getTheme()}).catch(()=>{});
  }).catch(()=>{});
}
