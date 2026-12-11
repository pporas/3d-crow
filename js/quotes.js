// 크로우가 선반의 책에서 골라 주는 문구. 모두 이 프로젝트를 위해 새로 쓴 문장이며,
// 책 제목도 크로우 방 책장에 꽂힌 가상의 책이다.
export const BOOKS = [
  { title: '밤의 깃털', color: 0x1f6b73 },
  { title: '반짝이는 것들의 목록', color: 0x26375a },
  { title: '작은 창문 일기', color: 0x2c7c86 },
  { title: '마을 지도 뒷면', color: 0xd9d3c4 },
];

export const QUOTES = [
  { tag: '위로', text: '오늘 다 못 했어도 괜찮아. 해는 내일도 같은 창문으로 들어와.' },
  { tag: '위로', text: '젖은 날개는 말리면 돼. 날 수 없는 건 아니야.' },
  { tag: '위로', text: '잘하고 있어. 느린 건 멈춘 게 아니니까.' },
  { tag: '위로', text: '마음이 무거운 날엔 짐을 하나 내려놓는 것도 한 걸음이야.' },
  { tag: '용기', text: '처음 나는 날엔 누구나 조금 흔들려. 그래도 바람은 너를 밀어 줄 거야.' },
  { tag: '용기', text: '문이 무섭다면 창문부터 열어 보자. 바깥 공기가 길을 알려 줄 거야.' },
  { tag: '용기', text: '해 보기 전의 나는 늘 해 본 나보다 겁이 많아.' },
  { tag: '용기', text: '작은 부리로도 단단한 열매를 깰 수 있어. 여러 번 두드리면.' },
  { tag: '휴식', text: '쉬는 것도 일정에 넣자. 가장 중요한 칸에.' },
  { tag: '휴식', text: '불을 하나 끄면 별이 하나 더 보여.' },
  { tag: '휴식', text: '따뜻한 이불 속 오 분은 꽤 큰 용기를 만들어 줘.' },
  { tag: '휴식', text: '오늘의 숙제: 물 한 잔, 기지개 한 번, 창밖 보기 한 번.' },
  { tag: '설렘', text: '반짝이는 건 멀리 있지 않아. 고개를 돌리면 바로 옆에 있어.' },
  { tag: '설렘', text: '내일 줍게 될 동전이 벌써부터 기대돼. 너도 그런 게 하나쯤 있지?' },
  { tag: '설렘', text: '새 공책 첫 장엔 아무거나 써도 돼. 그게 시작이니까.' },
  { tag: '설렘', text: '아는 길도 오늘은 다른 쪽으로 걸어 보자. 새 친구를 만날지도 몰라.' },
  { tag: '다정', text: '화분에 물을 주듯이, 나한테도 다정한 말을 한 모금.' },
  { tag: '다정', text: '“고마워”는 아무리 많이 말해도 닳지 않아.' },
  { tag: '다정', text: '누군가의 하루를 밝히는 건 생각보다 작은 불빛이면 충분해.' },
  { tag: '다정', text: '같이 걷자. 빨리 가는 것보다 오래 가는 쪽으로.' },
  { tag: '집중', text: '책상 위 하나만 남기고 치워 보자. 생각이 앉을 자리가 생겨.' },
  { tag: '집중', text: '한 줄만 쓰자. 한 줄은 두 줄을 부르니까.' },
  { tag: '집중', text: '어려운 건 잘게 쪼개면 모이처럼 먹기 쉬워져.' },
  { tag: '집중', text: '스탠드를 켜는 순간, 여기는 너만의 작업실이야.' },
];

export function pickQuote(exclude = new Set()) {
  const pool = QUOTES.map((q, i) => i).filter(i => !exclude.has(i));
  const list = pool.length ? pool : QUOTES.map((q, i) => i);
  const i = list[Math.floor(Math.random() * list.length)];
  const book = BOOKS[Math.floor(Math.random() * BOOKS.length)];
  return { ...QUOTES[i], index: i, book, page: 12 + Math.floor(Math.random() * 230) };
}
