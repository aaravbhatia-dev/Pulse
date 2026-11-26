import { CLOUD_CACHE_PREFIX, LEGACY_CLOUD_CACHE_PREFIX, LEGACY_STORAGE_KEYS, STORAGE_KEYS } from './constants';

/**
 * Inline script for <head>, run before React loads:
 * 1. Once per browser, copies data saved under the app's previous name to the new
 *    studyfit_* keys (demo data, a running timer, theme, sound…) and removes the old keys.
 * 2. Applies the saved theme so light-mode users never see a dark flash.
 * Plain ES5 on purpose: it runs before any bundles or polyfills.
 */
export function buildBootScript(): string {
  return `(function(){try{var s=window.localStorage;if(!s.getItem(${JSON.stringify(STORAGE_KEYS.storageMigrated)})){var m=${JSON.stringify(
  LEGACY_STORAGE_KEYS,
)};for(var i=0;i<m.length;i++){var o=s.getItem(m[i][0]);if(o!==null){if(s.getItem(m[i][1])===null)s.setItem(m[i][1],o);s.removeItem(m[i][0]);}}var p=${JSON.stringify(
  LEGACY_CLOUD_CACHE_PREFIX,
)},q=${JSON.stringify(CLOUD_CACHE_PREFIX)},old=[];for(var k=0;k<s.length;k++){var key=s.key(k);if(key&&key.indexOf(p)===0)old.push(key);}for(var j=0;j<old.length;j++){var nk=q+old[j].slice(p.length);if(s.getItem(nk)===null)s.setItem(nk,s.getItem(old[j]));s.removeItem(old[j]);}s.setItem(${JSON.stringify(
  STORAGE_KEYS.storageMigrated,
)},'1');}var t=s.getItem(${JSON.stringify(STORAGE_KEYS.theme)});var d=document.documentElement;if(t==='light'){d.classList.remove('dark');d.classList.add('light');d.style.colorScheme='light';}}catch(e){}})();`;
}
