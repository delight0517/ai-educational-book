import {BOOKS,CHECKS,blankProject,sampleProjects,summary,review,context,markdown,imagePrompt,validateProject,propose} from './core.mjs';
import * as store from './storage.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=()=>Promise.resolve().then(fn).catch(err=>toast(err.message));return b;};
let tab='home', projects=[], draft=null, dirty=false, urls=[], toastTimer;
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500);}
function blobUrl(blob){const u=URL.createObjectURL(blob);urls.push(u);return u;}
function clearUrls(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];}
async function reload(){projects=(await store.all('projects')).sort((a,b)=>b.updated.localeCompare(a.updated));}
function download(name,blob){const a=el('a');const u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('복사했습니다.');}catch{const t=el('textarea');t.value=text;document.body.append(t);t.select();document.execCommand('copy');t.remove();toast('복사를 시도했습니다.');}}
function panel(title){const p=el('section',undefined,'panel');p.append(el('h2',title));return p;}
function actions(...children){const r=el('div',undefined,'row');r.append(...children);return r;}
function go(t){tab=t;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));render();}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.tab));
function projectCard(p){
  const c=el('article',undefined,'card');c.append(el('span',p.status,'chip'),el('h3',p.topic||'제목 없는 기획'),el('p',(p.episode||'회차 미정')+' · 샷 '+p.scenes.length+'개','muted'),el('p',p.hook||'시청 이유를 정해 주세요.'));
  c.append(btn('콘티 열기',()=>open(p.id)));return c;
}
function render(){
  clearUrls();const main=$('main');main.replaceChildren();
  if(tab==='home'){
    const hero=el('section',undefined,'hero');hero.append(el('p','PRODUCTION DESK','eyebrow'),el('h1','윤서 PD 기획실'),el('p','영상의 주제부터 샷과 대본, 이미지, 피드백까지 한곳에서 관리하세요. 필요한 기획만 골라 AI에 전달할 수 있습니다.'),actions(btn('새 기획 만들기',()=>open(null),'primary'),btn('콘티 보관함',()=>go('projects'))));main.append(hero);
    const stats=el('div',undefined,'stats');for(const [label,n] of [['전체 기획',projects.length],['촬영·편집 중',projects.filter(p=>['촬영 중','편집 중'].includes(p.status)).length],['게시 완료',projects.filter(p=>p.status==='게시 완료').length]]){let s=el('div',undefined,'stat');s.append(el('b',String(n)),el('span',label,'muted'));stats.append(s);}main.append(stats);
    const p=panel('최근 기획');let grid=el('div',undefined,'cards');projects.slice(0,4).forEach(x=>grid.append(projectCard(x)));p.append(grid,btn('전체 보기',()=>go('projects')));main.append(p);
    const b=panel('추천 책장');b.append(el('p','촬영·기획·시각 서사에 필요한 책의 짧은 메모를 먼저 살펴보세요.','muted'),btn('책장 열기',()=>go('books')));main.append(b);
  }else if(tab==='projects'){
    main.append(el('h1','콘티 보관함'),actions(btn('새 기획',()=>open(null),'primary')));
    const search=el('input');search.placeholder='주제·회차 검색';search.setAttribute('aria-label','기획 검색');main.append(search);
    const grid=el('div',undefined,'cards');main.append(grid);
    const draw=()=>{grid.replaceChildren();projects.filter(p=>(p.topic+' '+p.episode).toLowerCase().includes(search.value.toLowerCase())).forEach(p=>grid.append(projectCard(p)));};
    search.oninput=draw;draw();
  }else if(tab==='books'){
    main.append(el('h1','AIEB 추천 책장'),el('p','표지는 구분용 색상 카드입니다. 책 본문은 포함하지 않으며, 필요한 메모만 기획에 연결합니다.','muted'));
    const grid=el('div',undefined,'cards');main.append(grid);
    BOOKS.forEach(b=>{const card=el('article',undefined,'card'),cover=el('div',undefined,'bookcover');cover.style.background=b.color;cover.append(el('small',b.tag),el('b',b.title),el('small',b.author));card.append(cover,el('h3',b.title),el('p',b.note));const link=el('a','도서 정보','button');link.href=b.url;link.target='_blank';link.rel='noopener noreferrer';card.append(link);
      const label=el('label','나의 읽기 메모'),note=el('textarea');note.placeholder='내가 적용할 아이디어만 짧게';label.append(note);card.append(label);
      store.get('bookNotes',b.id).then(n=>{note.value=n?.text||'';}).catch(e=>toast(e.message));
      card.append(actions(btn('메모 저장',async()=>{await store.put('bookNotes',{id:b.id,text:note.value.slice(0,2000)});toast('책 메모 저장');}),btn('AIEB 메모 내보내기',()=>download(b.id+'-reading.md',new Blob(['# '+b.title+'\n\n저자: '+b.author+'\n도서 정보: '+b.url+'\n\n## 적용 아이디어\n'+note.value.slice(0,2000)],{type:'text/markdown;charset=utf-8'})))));grid.append(card);});
  }else if(tab==='assets'){
    main.append(el('h1','이미지 보관함'),el('p','이미지는 이 브라우저에 저장됩니다. 기획 편집 화면에서 사진을 연결하세요.','muted'));
    const grid=el('div',undefined,'cards');main.append(grid);
    store.all('assets').then(items=>{if(tab!=='assets')return;items.forEach(a=>{let c=el('article',undefined,'card'),im=el('img',undefined,'assetimg');im.src=blobUrl(a.preview||a.blob);im.alt=a.name;c.append(im,el('h3',a.name),el('p',a.projectId?'연결된 기획 있음':'미연결','muted'));grid.append(c);});if(!items.length)grid.append(el('p','아직 저장한 이미지가 없습니다.'));}).catch(e=>toast(e.message));
  }else{
    main.append(el('h1','백업·연결'),el('p','AIEB에 옮길 때는 Markdown을, 기기 간 전체 이동에는 이미지 포함 JSON을 사용하세요.'));
    const p=panel('전체 백업');p.append(el('p','브라우저 데이터 삭제에 대비해 주기적으로 백업하세요. 백업에는 이미지와 개인 메모가 포함됩니다.','muted'),btn('전체 JSON 백업',exportBackup,'primary'));
    const label=el('label','백업 가져오기'),file=el('input');file.type='file';file.accept='.json,application/json';file.onchange=()=>importBackup(file.files[0]).catch(e=>toast(e.message));label.append(file);p.append(label);main.append(p);
    const m=panel('AIEB로 옮기기');m.append(el('p','각 콘티의 Markdown 내보내기를 사용한 뒤 AIEB Writer에서 가져오세요. 원고와 별도로 이미지 파일은 전체 백업에 들어갑니다.'));main.append(m);
    const imp=panel('Markdown에서 기획 시작'),f=el('input');f.type='file';f.accept='.md,.txt';f.onchange=async()=>{if(!f.files[0])return;let text=await f.files[0].text(),p=blankProject(f.files[0].name.replace(/\.[^.]+$/,''));p.notes=text.slice(0,30000);await store.put('projects',p);await reload();go('projects');toast('새 기획으로 가져왔습니다.');};imp.append(f);main.append(imp);
  }
}
async function dataUrl(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});}
function fromUrl(s){if(!/^data:image\/(png|jpeg|webp|gif);base64,/.test(s))throw Error('지원하지 않는 이미지');const [h,b]=s.split(',');const raw=atob(b);return new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:h.slice(5,h.indexOf(';'))});}
async function exportBackup(){
  const assets=[];for(const a of await store.all('assets'))assets.push({...a,blob:await dataUrl(a.blob),preview:await dataUrl(a.preview||a.blob)});
  const data={format:'aieb-creator-v1',projects,assets,versions:await store.all('versions'),bookNotes:await store.all('bookNotes')};
  download('creator-studio-backup.json',new Blob([JSON.stringify(data)],{type:'application/json'}));toast('백업 파일 생성');
}
async function importBackup(file){
  if(!file)return;const d=JSON.parse(await file.text());if(d.format!=='aieb-creator-v1'||!Array.isArray(d.projects)||!d.projects.every(validateProject))throw Error('지원하지 않는 백업입니다.');
  if(!confirm('같은 ID의 기획은 백업 내용으로 바뀝니다. 가져올까요?'))return;
  const assets=(d.assets||[]).map(a=>({...a,blob:fromUrl(a.blob),preview:fromUrl(a.preview)}));
  for(const [s,items] of [['projects',d.projects],['assets',assets],['versions',d.versions||[]],['bookNotes',d.bookNotes||[]]])for(const item of items)await store.put(s,item);
  await reload();go('projects');toast('백업 가져오기 완료');
}
async function open(id){
  draft=structuredClone(id?await store.get('projects',id):blankProject());if(!draft)return;
  dirty=false;drawEditor();$('editor').showModal();
}
function field(label,key,multi=false){
  const l=el('label',label),f=el(multi?'textarea':'input');f.value=draft[key]||'';f.oninput=()=>{draft[key]=f.value;dirty=true;};l.append(f);return l;
}
function drawEditor(){
  const root=$('editContent');root.replaceChildren();const top=el('div',undefined,'sticky row spread');top.append(el('h2',draft.topic||'새 기획'),btn('닫기',close));root.append(top);
  const planner=panel('윤서 PD 초안 도우미');const kind=el('select');for(const [v,t] of [['local','지역·일상'],['food','음식'],['game','게임 창작']]){let o=el('option',t);o.value=v;kind.append(o);}
  planner.append(el('p','주제를 입력한 뒤 유형을 골라 대본과 샷 초안을 만드세요. 기존 샷은 확인 후 교체합니다.','muted'),kind,btn('콘티 초안 구성',()=>{if(!draft.topic.trim())throw Error('먼저 영상 주제를 입력하세요.');if(draft.scenes.length&&!confirm('현재 샷을 새 초안으로 교체할까요?'))return;Object.assign(draft,propose(draft,kind.value));dirty=true;drawEditor();}));root.append(planner);
  const fields=el('div',undefined,'fields');
  for(const [l,k,m] of [['영상 주제','topic'],['회차','episode'],['시청자','audience'],['시청자가 볼 이유','hook',true],['제목','title'],['썸네일 문구','thumbnailText'],['설명란','description',true],['앱 활용','app',true]])fields.append(field(l,k,m));
  const state=el('label','진행 상태'),select=el('select');for(const s of ['아이디어','기획 중','촬영 중','편집 중','게시 완료','보류']){let o=el('option',s);o.value=s;select.append(o);}select.value=draft.status;select.onchange=()=>{draft.status=select.value;dirty=true;};state.append(select);fields.append(state);root.append(fields);
  const scenePanel=panel('샷·대본');draft.scenes.forEach((s,i)=>{
    const card=el('article',undefined,'card scene');card.append(el('h3','샷 '+(i+1)));
    for(const [label,key] of [['샷 크기','shot'],['화면·구도','visual'],['한국어 대본','script'],['영어 자막','english']]){
      const l=el('label',label),f=el(key==='shot'?'input':'textarea');f.value=s[key]||'';f.oninput=()=>{s[key]=f.value;dirty=true;};l.append(f);card.append(l);
    }
    card.append(actions(btn('위로',()=>moveScene(i,-1)),btn('아래로',()=>moveScene(i,1)),btn('샷 삭제',()=>{draft.scenes.splice(i,1);dirty=true;drawEditor();})));scenePanel.append(card);
  });
  scenePanel.append(btn('샷 추가',()=>{draft.scenes.push({shot:'와이드',visual:'',script:'',english:''});dirty=true;drawEditor();}));root.append(scenePanel);
  const refs=panel('책 메모 연결');BOOKS.forEach(b=>{let l=el('label',undefined,'inline'),c=el('input');c.type='checkbox';c.checked=draft.bookIds.includes(b.id);c.onchange=()=>{draft.bookIds=c.checked?[...new Set([...draft.bookIds,b.id])]:draft.bookIds.filter(x=>x!==b.id);dirty=true;};l.append(c,document.createTextNode(b.title));refs.append(l);});root.append(refs);
  const images=panel('참고 이미지·썸네일');const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';file.onchange=()=>addImage(file.files[0]).catch(e=>toast(e.message));images.append(file);
  const grid=el('div',undefined,'cards');images.append(grid);drawAssets(grid);
  images.append(actions(btn('이미지 제작 지시 복사',()=>copy(imagePrompt(draft))),btn('선택 이미지로 썸네일 합성',makeThumb)));root.append(images);
  const reviewBox=panel('윤서 PD 검수');CHECKS.forEach((c,i)=>{let l=el('label',undefined,'inline'),f=el('input');f.type='checkbox';f.checked=draft.checks.includes(i);f.onchange=()=>{draft.checks=f.checked?[...new Set([...draft.checks,i])]:draft.checks.filter(n=>n!==i);dirty=true;};l.append(f,document.createTextNode(c));reviewBox.append(l);});reviewBox.append(btn('누락 항목 확인',()=>{let missing=review(draft);toast(missing.length?'확인할 항목 · '+missing.join(', '):'기본 항목을 갖췄습니다.');}));root.append(reviewBox,field('피드백·제작 메모','notes',true));
  root.append(actions(btn('기획 저장·버전 남기기',save,'primary'),btn('AI 전달용 요약 복사',copyContext),btn('Markdown 내보내기',()=>download((draft.episode||'storyboard')+'.md',new Blob([markdown(draft)],{type:'text/markdown;charset=utf-8'}))),btn('이전 버전',versions)));
}
function moveScene(i,d){let j=i+d;if(j<0||j>=draft.scenes.length)return;[draft.scenes[i],draft.scenes[j]]=[draft.scenes[j],draft.scenes[i]];dirty=true;drawEditor();}
async function drawAssets(grid){
  const id=draft.id;
  for(const aid of draft.assetIds){const a=await store.get('assets',aid);if(!a||!draft||draft.id!==id)continue;
    const c=el('article',undefined,'card'),im=el('img',undefined,'assetimg');im.src=blobUrl(a.preview||a.blob);im.alt=a.name;c.append(im,el('p',a.name,'muted'),btn(draft.coverId===aid?'대표 이미지':'대표로 선택',()=>{draft.coverId=aid;dirty=true;drawEditor();}),btn('연결 해제',()=>{draft.assetIds=draft.assetIds.filter(x=>x!==aid);dirty=true;drawEditor();}));grid.append(c);
  }
}
async function previewBlob(blob){
  const bmp=await createImageBitmap(blob);const scale=Math.min(1,480/Math.max(bmp.width,bmp.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.8));
}
async function addImage(file){
  if(!file)return;if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>20*1024*1024)throw Error('20MB 이하 PNG·JPEG·WebP·GIF를 선택하세요.');
  const a={id:crypto.randomUUID(),projectId:draft.id,name:file.name,blob:file,preview:await previewBlob(file)};await store.put('assets',a);draft.assetIds.push(a.id);dirty=true;drawEditor();toast('이미지 연결 완료');
}
async function makeThumb(){
  if(!draft.assetIds.length)throw Error('먼저 참고 이미지를 추가하세요.');
  const a=await store.get('assets',draft.assetIds.includes(draft.coverId)?draft.coverId:draft.assetIds[0]);if(!a)throw Error('이미지를 찾을 수 없습니다.');
  const bmp=await createImageBitmap(a.blob),c=document.createElement('canvas');c.width=1280;c.height=720;const ctx=c.getContext('2d');const scale=Math.max(1280/bmp.width,720/bmp.height);ctx.drawImage(bmp,(1280-bmp.width*scale)/2,(720-bmp.height*scale)/2,bmp.width*scale,bmp.height*scale);bmp.close();
  ctx.fillStyle='#14243bd9';ctx.fillRect(0,530,1280,190);ctx.fillStyle='white';ctx.textAlign='center';let size=64;const title=(draft.thumbnailText||draft.topic).slice(0,45);do{ctx.font='bold '+size+'px system-ui';size-=2;}while(ctx.measureText(title).width>1200&&size>22);ctx.fillText(title,640,650);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9));download('thumbnail.jpg',blob);
  const item={id:crypto.randomUUID(),projectId:draft.id,name:'합성 썸네일.jpg',blob,preview:await previewBlob(blob)};await store.put('assets',item);draft.assetIds.push(item.id);dirty=true;drawEditor();toast('썸네일 저장 및 다운로드');
}
async function save(){
  if(!draft.topic.trim())throw Error('영상 주제를 입력하세요.');
  const old=await store.get('projects',draft.id);
  if(old)await store.put('versions',{id:crypto.randomUUID(),projectId:draft.id,at:new Date().toISOString(),snapshot:old});
  draft.updated=new Date().toISOString();await store.put('projects',structuredClone(draft));dirty=false;await reload();toast('기획 저장 완료');render();
}
async function copyContext(){
  const text=context(draft,4);const notes=[];for(const id of draft.bookIds){const b=BOOKS.find(x=>x.id===id),n=await store.get('bookNotes',id);if(n?.text)notes.push((b?.title||id)+': '+n.text.slice(0,300));}
  const combined=text+(notes.length?'\n책 메모: '+notes.join(' / '):'');await copy(combined);toast('요약 복사 · 약 '+Math.ceil(combined.length/2)+' 토큰 추정');
}
async function versions(){
  const list=(await store.all('versions')).filter(v=>v.projectId===draft.id).sort((a,b)=>b.at.localeCompare(a.at));const box=panel('이전 버전');box.append(el('p',list.length+'개 · 복원 후 저장하면 새 버전으로 기록됩니다.'));
  list.forEach(v=>box.append(btn(new Date(v.at).toLocaleString(),()=>{if(!confirm('현재 편집 내용을 이 버전으로 바꿀까요?'))return;draft=structuredClone(v.snapshot);dirty=true;drawEditor();toast('버전 복원됨');})));$('editContent').append(box);box.scrollIntoView();
}
function close(){if(dirty&&!confirm('저장하지 않은 편집을 닫을까요?'))return;$('editor').close();draft=null;dirty=false;clearUrls();render();}
$('editor').addEventListener('cancel',e=>{e.preventDefault();close();});
async function init(){
  if(!(await store.all('projects')).length)for(const p of sampleProjects())await store.put('projects',p);
  await reload();render();
}
init().catch(e=>{$('main').append(el('p','저장소를 열지 못했습니다. 브라우저의 사이트 저장 권한을 확인하세요.'));toast(e.message);});
