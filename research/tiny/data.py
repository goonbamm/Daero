"""Training-only synthetic pairs. No benchmark or runtime dependencies."""
import random

def corpus():
    rng = random.Random(812)
    rows = []
    def examples(cues, code):
        for phrase in cues.split('|'):
            for _ in range(7):
                left = rng.choice(['','요즘 ','우리 동아리에서 ','친구들하고 ','회사에서 ','매일 ','집에서 ','학교에서 ','오늘은 ','작업할 때 ','여행하면서 ','나 혼자 '])
                right = rng.choice(['',' 하고 싶어',' 좀 도와줘',' 쉽게 해 볼래',' 할 수 있을까',' 하는 앱이 필요해요',' 바로 보고 싶어요',' 해 줘',' 하려고 해',' 하면 좋겠어'])
                rows.append((left+phrase+right,code))
    history = '\nlist 기록 = xs => xs = remove(xs,i)'
    for label, subjects in [('금액','지출|비용|쓴 돈|소비|금액|가계부|용돈|얼마 썼|수입|경비|식비'),('시간','공부 시간|운동 시간|독서 시간|작업 시간|소요 시간|시간 기록|걸린 시간|몇 분'),('점수','점수|성적|점수를|득점|평점|점수 기록'),('수량','개수|판매량|수량|물 마신 양|걸음 수|횟수|운동량|거리|체중|무게|몸무게|온도|기분|몸 상태|수치|수면')]:
        base=f'app {label} 기록\nnum {label} = 0\nstate xs = []\nbutton 기록 => xs = append(xs,{label})'
        for extra, cues in [('', ['기록','적어 두고','그때그때 입력','모아 보기','매번 저장','합계','누적','총합','총 얼마나','관리','한눈에 보','합산','더해서','총액']),('\nshow 평균 = mean(xs)', ['평균','평균값','보통 얼마나','평균 내기','평균도']),('\nchart 변화 = xs',['추이','변화','그래프','달라지는지','추세','흐름']),('\nnum 한도 = 100\nshow 남은양 = 한도 - sum(xs)', ['남은','예산','한도','얼마 남','초과','제한','잔액']),('\nnum 목표 = 100\nshow 남은양 = 목표 - sum(xs)\nshow 달성률 = 목표 > 0 ? round(sum(xs)*100/목표,1) : 0',['달성률','목표','달성','목표까지','진행률'])]:
            program = base+'\nshow 합계 = sum(xs)'+extra+history
            for s in subjects.split('|'):
                for c in rng.sample(cues,min(3,len(cues))):
                    examples(s+' '+c,program)
    start='text 항목 = ""\nstate xs = []\nbutton 추가 if 항목 != "" => xs = append(xs,항목); 항목 = ""'
    for extra, cues in [
        ('','목록|리스트|메모해|기록해 두|준비물|장보기|기억할 것|적어 두|잊어버리지 않|살 물건|아이디어|명단|챙길 것|나열|입력한 순서'),
        ('\nbutton 섞기 => xs = shuffle(xs)','순서 섞기|무작위 순서|발표 순서|랜덤 순서|순번 정하기|순서를 무작위|섞어|순서 뽑기'),
        ('\nstate 선택 = ""\nbutton 추첨 if len(xs) > 0 => 선택 = pick(xs)\nshow 결과 = 선택','랜덤|하나 뽑기|하나 골라|무작위|제비뽑기|누가 할지|메뉴 결정|결정 못|당첨자|랜덤으로|추첨|대신 골라|아무거나|뭘 먹을지'),
        ('\nshow 차례 = xs[0]\nbutton 다음 if len(xs)>0 => xs = append(remove(xs,0),xs[0])','돌아가면서|번갈아|순번대로|교대로|다음 차례|돌아가며|차례대로|당번|순환|다음 사람'),
        ('\nshow 다음 = xs[0]\nbutton 완료 if len(xs)>0 => xs = remove(xs,0)','대기열|줄 서|먼저 온|접수 순|하나씩 처리|대기 순서|차례로 처리'),
        ('\nbutton 정렬 => xs = sort(xs)','이름순|사전순|정렬|가나다순|알파벳 순'),
        ('\nbutton 중복제거 => xs = unique(xs)','중복|겹치는|똑같은 것|한 번씩만|중복 제거')]:
        for s in ['이름','단어','후보','영화','사람들','음식','할 일','','친구들','메뉴']:
            examples('|'.join(s+' '+c for c in cues.split('|')),'app 목록\n'+start+extra+'\nshow 항목수 = len(xs)'+history)
    examples('할 일|체크|완료한|했는지|했는지 안 했는지|끝낸|습관|끝나면 표시|해야 할|체크리스트|빠뜨리지|처리한|준비물 확인','''app 할 일
text 항목 = ""
state xs = []
button 추가 if 항목 != "" => xs = append(xs,[항목,false]); 항목 = ""
show 완료수 = count(xs,it[1])
list 완료전환 = map(xs,(it[1] ? "✓ " : "○ ")+it[0]) => xs = set(xs,i,[xs[i][0],!xs[i][1]])''')
    examples('외우기|단어 암기|플래시카드|퀴즈|앞면|문제와 답|정답 확인|단어장|암기|복습','''app 복습 카드
text 문제 = ""
text 정답 = ""
state xs = []
state 공개 = false
button 추가 if 문제 != "" => xs = append(xs,[문제,정답]); 문제 = ""; 정답 = ""
show 질문 = xs[0][0]
button 확인 => 공개 = !공개
show 답 = 공개 ? xs[0][1] : ""
button 다음 if len(xs)>0 => xs = append(remove(xs,0),xs[0]); 공개 = false''')
    for title, cues, inputs, expr in [
        ('나누기','더치페이|나눠 내|한 명당|회식비|인당|각자 얼마|똑같이 나눠|분담|정산','총액 인원','총액 / 인원'),
        ('비용','단가|개당|가격과 수량|총비용|구입비|얼마 들|개수랑 가격','단가 수량','단가 * 수량'),
        ('거리','이동 거리|얼마나 멀리|갈 수 있는 거리','속력 시간','속력 * 시간'),
        ('할인가','할인|세일|깎으면|몇 퍼센트 할인|할인율','정가 할인율','정가 * (1 - 할인율 / 100)'),
        ('면적','면적|넓이|가로 세로|직사각형','가로 세로','가로 * 세로'),
        ('퍼센트','몇 퍼센트|비율|백분율|전체 중|퍼센트인지','부분 전체','부분 / 전체 * 100'),
        ('변화율','증가율|변화율|몇 퍼센트 늘|증감률|수익률','이전 현재','(현재 - 이전) / 이전 * 100'),
        ('차이','차이|얼마나 차이|차액|두 값 비교','첫값 둘째값','abs(첫값 - 둘째값)'),
        ('시간당','시급|시간당 급여|알바비|일당','시급 시간','시급 * 시간'),
        ('일일분량','하루에 얼마나|매일 몇|하루에 몇|나눠서 읽|하루 분량','총량 일수','ceil(총량 / 일수)'),
        ('연비','연비|리터당 거리','거리 연료','거리 / 연료'),
        ('소요시간','얼마나 걸릴|몇 시간 걸|도착까지|걸리는 시간','거리 속력','거리 / 속력')]:
        for prefix in ['','바로 ','대략 ','쉽게 ','계산 ','알고 싶은 건 ']:
            a,b=inputs.split()
            examples('|'.join(prefix+c for c in cues.split('|')),f'app {title}\nnum {a} = 1\nnum {b} = 1\nshow 결과 = {expr}')
    for label,cues in [('점수','경기 점수|스코어|점수판|두 팀|득점|점수 대결|몇 대 몇|누가 이기'),('횟수','카운터|몇 번|몇 개인지|몇 명|몇 잔|셀 수|세고|개수 세기|눌러서|누를 때|횟수 세기|하나씩 세|잊지 않고 세')]:
        names=['우리','상대'] if label=='점수' else ['횟수']
        examples(cues,'app '+label+'\n'+'\n'.join(f'state {n} = 0\nbutton {n}추가 => {n} += 1\nbutton {n}취소 if {n}>0 => {n} -= 1\nshow {n}값 = {n}' for n in names))
    for name,expr,cues in [('글자수','len(문장)','글자 수|몇 글자|문자 수|글자수|길이 세기'),('거꾸로','join(reverse(split(문장,"")),"")','거꾸로|역순|뒤집어|반대로 읽'),('대문자','upper(문장)','대문자|영문 크게')]:
        examples(cues,f'app {name}\ntext 문장 = ""\nshow 결과 = {expr}')
    # Factorial supervision. Independently sample a subject, reductions and
    # optional visualization, keeping some combinations out of training.
    import itertools
    for name, nouns in [('기온','온도|기온'),('비용','가격|비용'),('독서량','독서량|읽은 페이지'),('거리','달린 거리|거리'),('걸음','걸음|걸음수'),('수면','수면|잠잔 시간'),('체중','몸무게|체중'),('평점','별점|평점'),('판매량','판매량|매출'),('대기시간','대기 시간|대기시간'),('물','물 섭취|마신 물'),('기분','기분|컨디션')]:
        for flags in itertools.product([0,1],repeat=5):
            if not any(flags) or sum(flags)>3: continue
            if flags[0] and flags[2] and name in ['독서량','기온']: continue
            parts = [('합계|총합|누적','show 합계 = sum(xs)'),('평균|평균값','show 평균 = mean(xs)'),('최댓값|최고|최대','show 최대 = len(xs)>0 ? max(xs) : 0'),('최소|최저|최솟값','show 최소 = len(xs)>0 ? min(xs) : 0'),('그래프|추이|변화','chart 변화 = xs')]
            parts = [p for p,flag in zip(parts,flags) if flag]
            code = f'app {name} 기록\nnum {name} = 0\nstate xs = []\nbutton 기록 => xs = append(xs,{name})\n'+'\n'.join(p[1] for p in parts)+history
            for _ in range(3):
                cues = [rng.choice(p[0].split('|')) for p in parts]
                rng.shuffle(cues)
                examples(rng.choice(nouns.split('|'))+rng.choice(['의 ',' 기록해서 ',' '])+rng.choice(['과 ','이랑 ',' ']).join(cues),code)
    return rows
