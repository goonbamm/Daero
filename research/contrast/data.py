"""Minimal change pairs. No imports from reviewer data or evaluation code."""
import random

def pairs():
    rng=random.Random(481)
    choose=rng.choice
    seen=set()
    def pair(prefix, a, b, suffix):
        rows=[]
        for phrase,plan in [a,b]:
            text=' '.join((prefix,phrase,suffix)).strip()
            if text in seen:return []
            rows.append((text,plan))
        seen.update(t for t,_ in rows)
        return [rows]
    contexts="아침 점심 저녁 자취 동아리 학교 학원 연습 근무 시험 공방 축제 여행 카페 점검 모임 공원 가게 운동 독서 캠핑 사무실 주말 농장 훈련 등산 작업 가족 소풍 편집 동네 연구 전시".split()
    entities="반 팀 반려동물 매장 학교 회원 선수 사람 날짜 회사 지점 부서 장소 신청자 과목 직원 항목 고객 친구".split()
    values="점수 높이 무게 수량 시간 기록 거리 매출 대기시간 지출액 분량 판매액 금액 기온 혈압 운동량 길이 소요시간 횟수 수익 결제액 수확량 비용 식비".split()
    tail="보고 싶어|알려줘|바로 보여 줄래|계산해 줘|만들어줘|부탁해|정리 좀 해줘|볼 수 있을까|알고 싶어요".split('|')
    ops={
     'sum':'총합|합계|전부 더한 값|누계|지금까지 총 얼마인지|누적 합|다 합쳐서 얼마인지|총량|모두 더해서',
     'mean':'평균|건당 평균값|산술 평균|한 번에 평균 얼마인지|평균치',
     'low':'최소|가장 작은 값|제일 낮은 기록|최저|최솟값|가장 빠른 기록|제일 적은 값|제일 짧은 시간',
     'high':'최대|가장 큰 값|제일 높은 기록|최고|최댓값|가장 많은 값|가장 긴 시간'}
    def word(r):return choose(ops[r].split('|'))
    rec={'mode':'record'}
    def record(**kwargs):return dict(rec,**kwargs)
    for i in range(6900):
        k,v,c=choose(entities),choose(values),choose(contexts)
        pre=choose([c+'에서',c+'용',c+' 관련해서','나 '+c+' 하는데',''])
        init=choose(['쓸게','매번 넣을래','기록할래','입력할 때마다','그때그때 적고','하나씩 입력하면','적을 건데'])
        suffix=choose(tail)
        start=pre+' '+v+' '+init
        a,b=rng.sample(list(ops),2)
        j=i%10
        if j<=1:
            yield from pair(start,(word(a),record(reduce=a)),(word(b),record(reduce=b)),suffix)
        elif j==2:
            yield from pair(start,(choose(['전부','전체 기록의','그동안의','처음부터 전체']),record(reduce=a)),(choose(['최근 3번만','마지막 4건의','맨 끝 2개','최신 5회만','뒤에서 3개까지만']),record(reduce=a,window='last')),word(a)+' '+suffix)
        elif j==3:
            yield from pair(pre+' '+k+' 이름이랑 '+v+' '+init,(choose([k+'별로',k+'마다','같은 이름끼리','각 '+k+'별']),record(key='yes',group='yes',reduce=a)),(choose(['구분 없이','전체','통틀어서','한꺼번에']),record(key='yes',reduce=a)),word(a)+' '+suffix)
        elif j==4:
            x,y=rng.sample(list(dict(ge='이상',le='이하',gt='초과',lt='미만').items()),2)
            r=choose([a,'count','count'])
            yield from pair(start+' '+str(choose(range(3,100)))+choose(['점','원','개','분','']), (x[1],record(where=x[0],reduce=r)), (y[1],record(where=y[0],reduce=r)),('인 건 몇 건인지' if r=='count' else '인 것만 '+word(r))+' '+suffix)
        elif j==5:
            f=choose('참석 제출 납부 예약 확정 완료 결제 확인 입금 발송'.split())
            r=choose(['count','raw','distinct'])
            yield from pair(pre+' '+k+' 이름과 '+f+' 여부 '+init, (choose([f+'한 사람만',f+'한 것만','체크한 쪽','표시된 것만']),record(key='yes',flag='yes',reduce=r)), (choose([f+' 안 한 사람만',f+'하지 않은 것만','체크 안 한 쪽','체크한 건 빼고','표시되지 않은 것만']),record(key='yes',flag='negative',reduce=r)),dict(count='몇 명인지',raw='이름 목록',distinct='이름 목록 중복 없이')[r]+' '+suffix)
        elif j==6:
            yield from pair(pre+' '+k+' 이름하고 '+v+' '+init,('이전 기록도 남겨서 전부',record(key='yes',reduce=a)),(choose(['같은 이름은 최신 값만','같은 이름 다시 쓰면 덮어쓰고','이름당 마지막 기록만']),record(key='yes',reduce=a,write='upsert')),word(a)+' '+suffix)
        elif j==7:
            x,y=rng.sample(list(dict(add='더한',sub='뺀',mul='곱한',div='나눈').items()),2)
            yield from pair(pre+' '+v+' 두 값 '+init,(x[1],record(map=x[0],reduce=a)),(y[1],record(map=y[0],reduce=a)),'값의 '+word(a)+' '+suffix)
        elif j==8:
            yield from pair(pre+' '+v, (choose(['버튼 누르면 1씩','한번 탭할 때마다 5씩','한 번 누를 때마다 1개씩','하나씩 세는 카운터로','버튼 한 번에 하나씩','그냥 톡 누르면','클릭 한 번에 20씩']),dict(mode='step')), (choose(['매번 다른 값을 넣어서','매번 숫자 써서','적을 때마다','직접 입력해서','기록할 때마다','한 번에 얼마인지 적고']),record()),'누적해서 '+suffix)
        else:
            yield from pair(pre+' '+v+' 기록할 때마다',(choose(['항목당 단가랑 수량을 곱해서','개당 가격에 개수를 곱한','단가와 판매량으로 구한']),record(map='mul')),(choose(['수입에서 지출을 뺀','매출에서 원가를 뺀','두 금액의 차이로 구한']),record(map='sub')),'총액 '+suffix)
    actions={
      'score':'두 팀 점수판|양쪽 점수를 올리고 내리는 것|경기 스코어보드|두 명이 점수 내기',
      'vote':'후보별 투표 집계|한 표씩 득표수 세기|투표판|다수결로 표 모으기',
      'draw':'무작위 추첨|하나만 랜덤으로 뽑기|후보 중 하나만 골라서|명단 넣고 제비뽑기|룰렛',
      'queue':'먼저 온 사람부터 호출하기|대기 순서 관리|대기열|접수 순으로 부르기',
      'task':'할 일에 완료 표시|체크리스트|준비물 챙길 때 체크|해야 할 일을 하나씩 지우는 목록',
      'timer':'5분 타이머|3분 카운트다운|30초 동안 남은 시간 표시|10분만 시간 재기',
      'quiz':'암기 카드|앞뒤로 단어 외우기|가렸다가 답을 보는 퀴즈|플래시카드',
      'pair':'두 명씩 짝지어 줘|명단 받아서 파트너 나누기|2인 1조 편성|둘씩 짝 정하기',
      'ratio':'2인분 요리를 5인분으로|레시피 재료 비율 바꾸기|4인분에서 3인분 재료 환산',
      'step':'버튼 누를 때마다 1씩 세기|횟수 카운터|한 번 누르면 한 번으로 세기|톡 누르면 누적 개수 하나 더하기',
      'other':'내일 날씨 예보|자동 문자 전송|사진 보정|그래프 그리기|메일 확인|홈페이지 만들어 줘|체스 경기 진행|일정표|노래 녹음|근처 맛집 찾기|달력에 일정 등록'}
    for i in range(2200):
        u,v=rng.sample(list(actions),2)
        yield from pair(choose(contexts)+choose([' 때 쓸 건데',' 하는데',' 중인데',' 준비하는데',' 모임에서']),
         (choose(actions[u].split('|')),dict(mode=u)),(choose(actions[v].split('|')),dict(mode=v)),choose(tail))
