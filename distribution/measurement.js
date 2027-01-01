(function(){
'use strict';
const id=window.AIEB_MEASUREMENT_ID;
if(!/^G-[A-Z0-9]+$/.test(id||''))return;
const messages={
ko:['방문 및 설치 링크 이용 통계를 수집하도록 허용할까요?','허용','거절'],
en:['Allow analytics for visits and installation links?','Allow','Decline'],
ja:['訪問とインストールリンクの利用統計を許可しますか？','許可','拒否'],
es:['¿Permitir estadísticas de visitas y enlaces de instalación?','Permitir','Rechazar'],
de:['Besuchs- und Installationslink-Statistik erlauben?','Erlauben','Ablehnen'],
fr:['Autoriser les statistiques de visites et de liens d’installation ?','Autoriser','Refuser']};
const m=messages[document.documentElement.lang]||messages.en;
function get(){try{return localStorage.getItem('aieb-analytics-consent')}catch{return null}}
function save(v){try{localStorage.setItem('aieb-analytics-consent',v)}catch{}}
let started=false;
function start(){
if(started)return;started=true;window['ga-disable-'+id]=false;
window.dataLayer=window.dataLayer||[];
window.gtag=function(){window.dataLayer.push(arguments)};
gtag('js',new Date());
gtag('config',id,{send_page_view:true,allow_google_signals:false,allow_ad_personalization_signals:false});
const script=document.createElement('script');script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);document.head.appendChild(script);
}
function banner(){
const box=document.createElement('aside');box.setAttribute('aria-label','Analytics');
box.style.cssText='position:fixed;bottom:0;left:0;right:0;background:#fff;color:#17243b;padding:16px;z-index:10000;border-top:2px solid #1749a4;font:16px system-ui';
const label=document.createElement('span');label.textContent=m[0]+' ';box.appendChild(label);
[['yes',m[1]],['no',m[2]]].forEach(function(pair){const b=document.createElement('button');b.type='button';b.textContent=pair[1];b.style.cssText='margin:6px;padding:8px 14px;cursor:pointer';b.onclick=function(){save(pair[0]);box.remove();if(pair[0]==='yes')start()};box.appendChild(b)});
document.body.appendChild(box);
}
function init(){
if(get()==='yes')start();else if(get()!=='no')banner();
document.addEventListener('click',function(e){const a=e.target.closest&&e.target.closest('a');if(started&&a&&(a.hasAttribute('data-install')||a.href.startsWith('https://github.com/delight0517/ai-educational-book/releases/'))){gtag('event','install_click',{link_url:a.href,transport_type:'beacon'})}});
const settings=document.createElement('button');settings.type='button';settings.textContent='Analytics';settings.onclick=function(){save('no');if(started){window['ga-disable-'+id]=true;started=false;}banner()};document.body.appendChild(settings);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
