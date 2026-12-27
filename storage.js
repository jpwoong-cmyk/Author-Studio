'use strict';
const OLLAMA='http://127.0.0.1:11434';
const StudioStorage=(()=>{
 const opened=new Promise((resolve,reject)=>{const r=indexedDB.open('author-studio:'+location.pathname.replace(/index\.html$/,''),1);r.onupgradeneeded=()=>r.result.createObjectStore('workspace');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function read(){const db=await opened;return new Promise((resolve,reject)=>{const r=db.transaction('workspace').objectStore('workspace').get('current');r.onsuccess=()=>resolve(r.result||{version:1,projects:[],settings:{}});r.onerror=()=>reject(r.error);});}
 async function write(value){const db=await opened;return new Promise((resolve,reject)=>{const t=db.transaction('workspace','readwrite');t.objectStore('workspace').put(value,'current');t.oncomplete=()=>resolve({ok:true});t.onabort=t.onerror=()=>reject(t.error||Error('Storage transaction failed'));});}
 return {read,write};
})();
