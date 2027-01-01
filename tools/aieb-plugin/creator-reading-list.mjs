import {saveRecommendation} from './recommendations.mjs';

export const CREATOR_BOOKS = [
  {title:'바쿠만',author:'오바 츠구미·오바타 타케시',url:'https://ridibooks.com/books/1019000964',tags:['만화','창작','연재'],reason:'창작 과정과 독자 반응을 관찰하며 영상 기획과 작품 연재에 적용할 수 있습니다.',exercise:'1권에서 편집자와 작가가 독자를 생각하는 장면을 골라 내 영상의 시청 이유 한 문장 쓰기.'},
  {title:'아리아 ARIA',author:'아마노 코즈에',url:'https://www.yes24.com/product/goods/72250584',tags:['만화','지역','구도'],reason:'일상 공간의 전경과 인물의 관계를 살펴 부산 로컬 라이프 영상에 적용합니다.',exercise:'풍경 전경과 인물 컷의 순서를 관찰하고 광안리 3샷 콘티로 옮기기.'},
  {title:'던전밥',author:'쿠이 료코',url:'https://series.naver.com/comic/detail.series?productNo=2555335',tags:['만화','세계관','음식'],reason:'음식과 생태가 세계관에 연결되는 방식을 게임 설정에 적용할 수 있습니다.',exercise:'음식 하나를 골라 재료·생활환경·인물 선택의 관계를 적기.'},
  {title:'블루 자이언트',author:'이시즈카 신이치',url:'https://www.yes24.com/product/goods/15280336',tags:['만화','감정','리듬'],reason:'소리를 시각적으로 표현하는 연출을 영상의 현장음과 컷 리듬에 연결합니다.',exercise:'연주 장면에서 컷 크기와 리듬 변화를 관찰해 편집 메모 세 줄 쓰기.'},
  {title:'은수저',author:'아라카와 히로무',url:'https://ridibooks.com/books/1019007728',tags:['만화','생활','음식'],reason:'노동과 음식의 관계를 인물의 경험으로 보여주는 방식을 지역 콘텐츠에 적용합니다.',exercise:'한 끼의 생산 과정에서 궁금한 질문 세 개를 만들기.'}
];

export function addCreatorReadingList(dir) {
  return {ok:true, results:CREATOR_BOOKS.map(book=>saveRecommendation(dir,book))};
}
