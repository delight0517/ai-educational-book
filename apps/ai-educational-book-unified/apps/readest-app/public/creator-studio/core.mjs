export const BOOKS = [
  {id:'shoot', title:'영상 촬영 편집 스킬업', author:'김수진', tag:'촬영·편집', color:'#265b71', url:'https://www.yes24.com/product/goods/103019697', note:'샷 크기와 스토리보드를 살펴보고 오늘의 와이드·중경·근접 샷을 설계해 보세요.'},
  {id:'plan', title:'되는 기획', author:'한다혜', tag:'기획·브랜딩', color:'#8b483c', url:'https://www.yes24.com/product/goods/164901705', note:'사람의 일상에서 소재를 찾고 시청자가 참여하고 싶은 이유를 정리해 보세요.'},
  {id:'comics', title:'만화의 창작', author:'스콧 맥클라우드', tag:'시각 서사', color:'#665294', url:'https://www.yes24.com/product/goods/3069558', note:'인물의 몸짓, 공간, 장면 순서를 콘티에 적용해 보세요.'},
  {id:'cut', title:'눈 깜박할 사이', author:'월터 머치', tag:'편집 감각', color:'#426249', url:'https://www.yes24.com/product/goods/4447333', note:'컷 전환의 감정과 리듬을 생각하며 편집안을 비교해 보세요.'}
];
export const CHECKS=['제목과 실제 결과가 일치한다','썸네일이 작은 화면에서도 읽힌다','사람과 공간이 함께 보이는 샷이 있다','현장 소리와 대사를 확인했다','촬영 허락과 이미지 사용 권리를 확인했다','앱 소개는 실제 사용 장면에 연결된다'];
export function blankProject(topic='') {
  return {id:crypto.randomUUID(),topic,episode:'',status:'기획 중',audience:'영어권 한국·창작 관심 시청자',hook:'',title:'',thumbnailText:'',description:'',app:'',notes:'',bookIds:[],assetIds:[],checks:[],scenes:[],updated:new Date().toISOString()};
}
export function sampleProjects(){
  const data=[
    ['DAY 01','부산 골목을 게임 마을로 그리기','실제 골목이 게임 스케치로 바뀌는 과정','I Sketched My Korean Neighborhood as a Game World','REAL KOREA → GAME WORLD'],
    ['DAY 02','부산 동네 점심 12,000원','예산 안에서 고른 한 끼와 실제 가격','What Can I Eat for 12,000 Won in Busan?','12,000 WON LUNCH'],
    ['DAY 03','한국 서점과 카페에서 글쓰기','책 한 권이 글 한 문장으로 이어지는 과정','A Korean Creator’s Afternoon in a Bookshop','BOOKS TO IDEAS']
  ];
  return data.map(([episode,topic,hook,title,thumbnailText],i)=>({...blankProject(topic),episode,hook,title,thumbnailText,status:'아이디어',bookIds:['shoot','plan'],scenes:[
    {shot:'와이드',visual:'장소와 인물을 함께 보여주기',script:'[오늘의 목적을 한 문장으로]',english:'[Introduce today’s goal.]'},
    {shot:'디테일',visual:'선택한 물건 또는 음식의 세부',script:'[실제로 관찰한 특징]',english:'[Describe the detail.]'},
    {shot:'결과',visual:'오늘의 결과를 보여주기',script:'[실제 결과와 감상]',english:'[Share the result.]'}
  ],notes:'예시 초안입니다. 촬영 장소와 실제 결과에 맞춰 수정하세요.',sample:true}));
}
export function summary(p){return {id:p.id,episode:p.episode,topic:p.topic,status:p.status,updated:p.updated,sceneCount:p.scenes.length};}
export function review(p){
  return [
    [Boolean(p.topic&&p.hook),'주제와 시청 이유'],
    [Boolean(p.title&&p.thumbnailText),'제목과 썸네일 문구'],
    [p.scenes.some(s=>/와이드|전경|wide/i.test(s.shot)),'공간을 보여주는 와이드'],
    [p.scenes.length>0&&p.scenes.every(s=>s.script&&s.visual),'장면별 대사와 화면'],
    [p.scenes.length>0&&p.scenes.every(s=>s.english),'영어 자막 초안'],
    [Boolean(p.assetIds.length),'참고 이미지 첨부']
  ].filter(([ok])=>!ok).map(([,label])=>label);
}
export function context(p, maxScenes=4){
  const lines=[['주제',p.topic],['시청 이유',p.hook],['시청자',p.audience],['제목',p.title],['썸네일 문구',p.thumbnailText],['앱 활용',p.app]];
  return lines.filter(([,v])=>v).map(([k,v])=>k+': '+v).concat(p.scenes.slice(0,maxScenes).map((s,i)=>`샷 ${i+1} [${s.shot}] ${s.visual} / ${s.script}`)).join('\n');
}
export function markdown(p){
  return '# '+p.topic+'\n\n'+context(p,1000)+'\n\n## 영어 자막\n'+p.scenes.map(s=>s.english).join('\n\n')+'\n\n## 제작 메모\n'+(p.notes||'')+'\n';
}
export function imagePrompt(p){
  return `16:9 유튜브 썸네일 시안. 주제: ${p.topic}. 시청 이유: ${p.hook}. 화면의 주인공과 공간을 함께 보여준다. 핵심 결과를 크게 배치한다. 문구는 후편집용 여백을 남긴다. 실제 촬영 사진과 제공한 이미지의 사용 권리를 확인한다.`;
}
export function validateProject(p){
  return p && typeof p.id==='string' && typeof p.topic==='string' && Array.isArray(p.scenes) && Array.isArray(p.assetIds) && Array.isArray(p.bookIds) && Array.isArray(p.checks);
}
export function propose(p,kind='local'){
  const topic=p.topic||'한국의 동네',hook=p.hook||'오늘의 실제 발견을 보여준다';
  const set={
    local:[
      ['와이드','거리와 걷는 인물을 한 화면에 담는다','오늘은 '+topic+'을 살펴보려고 해요.','Today I am exploring '+topic+'.'],
      ['미디엄','장소를 고르는 행동과 주변 공간','이곳을 고른 이유는 [실제 이유]예요.','I chose this place because [reason].'],
      ['디테일','음식·물건의 세부와 현장 소리','여기서 [실제 발견]이 눈에 들어왔어요.','What caught my eye was [detail].'],
      ['와이드','창가 또는 거리에서 일상을 보여준다','오늘의 발견은 [실제 감상]이에요.','My discovery today was [honest impression].']
    ],
    food:[
      ['와이드','식탁과 사람, 식당 공간','오늘은 '+topic+'을 먹어보려고 해요.','Today I am trying '+topic+'.'],
      ['시점','메뉴판과 실제 가격','메뉴를 보고 [실제 메뉴]를 골랐어요.','I chose [dish] after looking at the menu.'],
      ['디테일','음식의 김과 반찬','가격은 [실제 가격]원이에요.','It cost [actual price] won.'],
      ['와이드','식사를 마친 뒤 거리','먹고 나니 [실제 감상]이 남아요.','What stayed with me was [impression].']
    ],
    game:[
      ['와이드','실제 골목과 인물을 함께 담는다','오늘은 '+topic+'에서 게임 공간의 영감을 찾아요.','Today I am looking for game ideas in '+topic+'.'],
      ['미디엄','갈림길에서 사진과 스케치 메모','이 길은 [실제 특징]이 재미있어요.','I like [feature] about this path.'],
      ['디테일','손과 스케치의 길 구조','이 특징을 그림에 옮겨볼게요.','I will bring this detail into the sketch.'],
      ['결과','실제 장소와 완성 스케치 비교','이렇게 바꿔봤어요. [실제 변화]가 핵심이에요.','Here is the sketch. I changed [detail].']
    ]
  };
  return {title:p.title||topic+' | Korean Creator Life',thumbnailText:p.thumbnailText||topic.slice(0,30),
    hook,scenes:(set[kind]||set.local).map(([shot,visual,script,english])=>({shot,visual,script,english})),
    notes:[p.notes,'윤서 PD 검토 · '+hook+'을 도입에서 약속하고 마지막 실제 결과로 확인하세요. 앱은 실제 사용했을 때만 소개하세요.'].filter(Boolean).join('\n')};
}
