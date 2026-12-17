/* Installable phone app: register the offline helper (not used inside the Chrome extension) */
(function(){ var ext = !!(window.chrome && chrome.runtime && chrome.runtime.id);
  if (!ext && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function(){}); })();
