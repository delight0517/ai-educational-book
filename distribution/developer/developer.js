'use strict';
const $=id=>document.getElementById(id);
let summary=null;
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
function sanitize(r){
if(!r||typeof r!=='object'||!r.range)throw Error('Invalid report');
const list=Array.isArray(r.geography?.countries)?r.geography.countries.slice(0,300):[];
return {schema:'aieb-growth-v1',product:'AIEB',range:{startDate:date(r.range.startDate),endDate:date(r.range.endDate)},views:number(r.screenPageViews),activeWebUsers:number(r.activeUsers),sessions:number(r.sessions),installClicks:number(r.installClicks),installSessionConversion:number(r.installSessionConversion),baselineViews:number(r.baseline?.views),viewMultiple:number(r.viewMultiple),countries:list.filter(c=>c&&typeof c.country==='string').map(c=>({country:c.country.slice(0,80),views:number(c.views),activeWebUsers:number(c.activeUsers)})),subjectToThresholding:r.geography?.subjectToThresholding===true};
}
function cell(row,v){const td=document.createElement('td');td.textContent=v===null||v===undefined?'미측정':String(v);row.appendChild(td)}
function render(){
$('metrics').replaceChildren();$('countries').replaceChildren();
$('range').textContent=summary?(summary.range.startDate||'?')+' ~ '+(summary.range.endDate||'?'):'미측정';
if(summary){
for(const [label,value] of [['조회수',summary.views],['활성 웹 사용자',summary.activeWebUsers],['세션',summary.sessions],['설치 클릭',summary.installClicks],['설치 클릭 세션 비율',summary.installSessionConversion===null?null:(summary.installSessionConversion*100).toFixed(2)+'%'],['기준선 조회수',summary.baselineViews],['기준선 대비 배수',summary.viewMultiple]]){
const tr=document.createElement('tr');cell(tr,label);cell(tr,value);$('metrics').appendChild(tr);
}
for(const c of summary.countries){const tr=document.createElement('tr');cell(tr,c.country);cell(tr,c.views);cell(tr,c.activeWebUsers);$('countries').appendChild(tr)}
}
$('threshold').textContent=summary?.subjectToThresholding?'GA4 개인정보 보호 기준으로 일부 집계가 제한될 수 있습니다.':'';
$('preview').textContent=summary?JSON.stringify(summary,null,2):'보고서를 먼저 불러오세요.';
for(const id of ['copy','download','clear'])$(id).disabled=!summary;
}
$('file').addEventListener('change',async()=>{
const f=$('file').files[0];if(!f)return;
try{if(f.size>2000000)throw Error('Too large');const next=sanitize(JSON.parse(await f.text()));summary=next;render();$('status').textContent='보고서를 불러왔습니다.'}
catch{$('status').textContent='보고서를 읽지 못했습니다. AIEB report.json 형식을 확인하세요.'}
});
$('clear').onclick=()=>{summary=null;$('file').value='';$('status').textContent='데이터를 지웠습니다.';render()};
$('copy').onclick=async()=>{if(!summary)return;try{await navigator.clipboard.writeText(JSON.stringify(summary,null,2));$('status').textContent='복사했습니다.'}catch{$('status').textContent='복사할 수 없습니다. JSON 저장을 이용하세요.'}};
$('download').onclick=()=>{if(!summary)return;const url=URL.createObjectURL(new Blob([JSON.stringify(summary,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='aieb-moasis-summary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
render();
