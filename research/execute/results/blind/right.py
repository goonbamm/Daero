import hashlib
import json
from collections import Counter
from pathlib import Path

cases = []
def add(number, text, fields, output, rows, calc):
    assert number == 17 + len(cases)
    assert len(rows) >= 6
    types = {"text": (str,), "num": (int, float), "check": (bool,)}
    for row in rows:
        assert len(row) == len(fields)
        assert all(type(v) in types[t] for v, (t, name) in zip(row, fields))
    expected = [calc(rows[:i]) for i in range(1, len(rows) + 1)]
    for val in expected:
        if output == "show":
            assert type(val) in types["num"]
        elif output == "list":
            assert isinstance(val, list) and all(type(v) in (int, float, str) for v in val)
        else:
            assert output == "table" and isinstance(val, list)
            assert all(isinstance(k, str) and type(v) in types["num"] for k,v in val)
    cases.append(dict(id=f"R{number}",text=text,fields=fields,output=output,rows=rows,expected=expected))

add(17, "동네 장터에 나갈 때마다 매출이랑 그날 쓴 비용을 원 단위로 적어 두고, 지금까지 장사해서 총 얼마 남았는지 보고 싶어요. 손해 본 날도 같이 계산해 주세요.",
    [("num","매출"),("num","비용")], "show",
    [[5000,8000],[9000,6000],[0,0],[21000,5000],[21000,5000],[0,36000],[4000,0],[7500,1200]],
    lambda h: sum(revenue-cost for revenue,cost in h))

def borrowers(h):
    current = dict(h)
    return [name for name,out in current.items() if out]

add(18, "사무실 우산을 누가 들고 있는지 헷갈려요. 우산을 가져가거나 돌려줄 때 이름을 쓰고, 가져가는 거면 대여에 체크하고 반납이면 비워 둘게요. 사람마다 마지막 기록을 보고 지금 빌려 간 사람 이름만 한 번씩 보여 주세요.",
    [("text","이름"),("check","대여")], "list",
    [["경민",True],["보라",True],["경민",False],["보라",True],["민경",True],["민경",False],["보라",False],["경민",True],["보라",True]],
    borrowers)

def inventory(h):
    balances = {}
    for item,received,used in h:
        balances[item] = balances.get(item,0) + received - used
    return list(balances.items())

add(19, "공방에서 부자재가 얼마나 남았는지 챙기려고 해요. 처음 가진 것도 입고로 잡고 매번 품목, 들어온 개수, 쓴 개수를 적으면 품목별로 남은 개수를 볼 수 있게 해 주세요. 다 쓴 품목도 0개로 남겨 주세요.",
    [("text","품목"),("num","입고 개수"),("num","사용 개수")], "table",
    [["고리",12,0],["단추",30,0],["고리",0,12],["고리",6,2],["큰 단추",5,5],["단추",10,32],["고리",6,2],["큰 단추",8,0]],
    inventory)

def recent_mean(h):
    last = h[-3:]
    return sum(km for km, in last)/len(last)

add(20, "달리기할 때마다 뛴 거리만 km로 적을게요. 요즘 한 번에 얼마나 뛰는지 보게 최근 세 번의 평균 거리를 알려 주세요. 세 번을 못 채웠을 때는 그동안 뛴 것만으로 평균을 내면 돼요.",
    [("num","거리")], "show",
    [[2.5],[5.5],[4],[4],[1],[10],[2.5],[2.5],[7]],
    recent_mean)

add(21, "독서 모임에 추천할 책을 추리려고요. 책 제목, 완독 여부, 별점을 기록하면 끝까지 읽었고 별점도 4점 이상인 책의 제목만 보여 주세요. 같은 제목이 여러 번 추천 조건을 만족해도 한 번만 나오면 돼요.",
    [("text","책 제목"),("check","완독"),("num","별점")], "list",
    [["봄밤",False,5],["여울",True,4],["정원",True,3.5],["봄밤",True,5],["여울",True,4],["새벽",False,4],["여울",True,3],["숲",True,4.5]],
    lambda h: sorted({title for title,read,stars in h if read and stars>=4}))

add(22, "출장 한 번마다 교통비를 원 단위로 적으면 회사에 청구할 수 있는 누적 금액을 알고 싶어요. 매번 첫 1만 원은 제가 부담하고 초과분만 돌려받는데, 한 번에 돌려받을 수 있는 돈은 최대 3만 원이에요.",
    [("num","교통비")], "show",
    [[9000],[10000],[10001],[39999],[40000],[41000],[0],[15500],[15500]],
    lambda h: sum(min(30000,max(0,fare-10000)) for fare, in h))

def attending(h):
    totals = {}
    for course,party,arrived in h:
        totals.setdefault(course,0)
        if arrived:
            totals[course] += party
    return list(totals.items())

add(23, "체험 수업 예약 한 팀마다 수업명과 팀 인원, 참석 여부를 남기려고요. 팀은 다 같이 오거나 다 같이 빠져요. 수업별로 실제로 온 사람이 총 몇 명인지 보고 싶고, 아무도 안 온 수업도 0명으로 표시해 주세요.",
    [("text","수업명"),("num","팀 인원"),("check","참석")], "table",
    [["도예",4,False],["목공",3,True],["도예",2,True],["목공",3,True],["자수",1,False],["도예",6,False],["자수",2,True],["목공",2,False]],
    attending)

def dry_streak(h):
    n=0
    for dry, in reversed(h):
        if not dry:
            break
        n+=1
    return n

add(24, "하루에 한 번 화분 흙이 말랐는지 체크하려고요. 가장 최근에 적은 날까지 며칠 연속 흙이 말라 있었는지 알고 싶어요. 마지막에 촉촉했으면 0일이에요.",
    [("check","흙이 말랐음")], "show",
    [[False],[True],[True],[True],[False],[False],[True],[True],[False],[True]],
    dry_streak)

add(25, "원두를 살 때마다 무게를 g으로, 실제 결제 금액을 원으로 적을게요. 그동안 사들인 원두를 모두 합쳐서 1g당 평균 얼마에 샀는지 알고 싶어요. 사은품으로 받은 원두도 금액만 0원으로 적을 거예요.",
    [("num","무게"),("num","결제 금액")], "show",
    [[200,6000],[800,14000],[250,0],[250,10000],[500,20000],[500,20000],[1000,0],[500,10000]],
    lambda h: sum(cost for grams,cost in h)/sum(grams for grams,cost in h))

add(26, "동아리 합주 때 곡마다 어디까지 속도를 올렸는지 적어 두고 싶어요. 곡 제목이랑 그날 맞춰 본 템포를 BPM으로 기록하면 곡별로 가장 최근에 연습한 템포를 보여 주세요. 속도를 다시 낮춘 날도 있어요.",
    [("text","곡 제목"),("num","템포")], "table",
    [["산책",110],["안개",80],["산책",90],["산책길",110],["안개",80],["안개",120],["산책",100],["산책길",92]],
    lambda h: list(dict(h).items()))

add(27, "수영장에 갈 때마다 몇 바퀴 돌았는지만 적고, 지금까지 한 번에 가장 많이 돈 바퀴 수를 개인 기록으로 보고 싶어요.",
    [("num","바퀴 수")], "show",
    [[7],[4],[7],[15],[15],[6],[21],[1]],
    lambda h: max(laps for laps, in h))

add(28, "간식 당번을 정하려고 회의 때마다 참석한 사람 이름을 한 명씩 남길게요. 지금까지 세 번 이상 참석한 사람들 이름을 중복 없이 보고 싶어요. 한 회의에서는 한 사람을 한 번만 적어요.",
    [("text","이름")], "list",
    [["은수"],["영재"],["은수"],["영재"],["민지"],["영재"],["은수"],["은수"],["민지"],["민지"]],
    lambda h: [name for name,n in Counter(name for name, in h).items() if n>=3])

def work_minutes(h):
    return sum((end-start)%1440-rest for start,end,rest in h)

add(29, "야간 아르바이트까지 합쳐서 지금까지 실제 일한 시간이 총 몇 분인지 알고 싶어요. 근무마다 출근과 퇴근 시각은 각각 자정에서 몇 분 지났는지로 적고, 쉰 시간도 분으로 적을게요. 퇴근 시각이 출근보다 이르면 다음 날 퇴근한 거고, 한 번에 24시간 이상 일하지는 않아요.",
    [("num","출근 시각"),("num","퇴근 시각"),("num","쉰 시간")], "show",
    [[1320,240,30],[540,1080,60],[1380,0,0],[0,60,5],[1320,240,30],[1439,1,0],[660,690,30],[480,900,45]],
    work_minutes)

add(30, "단골 빵집에서 결제할 때마다 새로 받은 도장 개수를 적고 싶어요. 도장 10개가 모일 때마다 쿠폰으로 바로 바꿔 줘요. 처음엔 도장이 없었고, 쿠폰으로 바꾸고 남은 도장이 지금 몇 개인지만 알면 돼요.",
    [("num","받은 도장 수")], "show",
    [[0],[6],[4],[10],[2],[2],[27],[9],[1]],
    lambda h: sum(stamps for stamps, in h)%10)

def by_teacher(h):
    sums = {}
    counts = Counter()
    for name, score in h:
        sums[name] = sums.get(name,0)+score
        counts[name]+=1
    return [(name,sums[name]/counts[name]) for name in sums]

add(31, "문화센터 강의 만족도 설문을 한 장씩 옮겨 적으려고요. 강사 이름이랑 만족도 점수를 넣을 때마다 강사별 평균 점수가 궁금해요. 점수는 0점부터 10점까지고 같은 응답이 여럿이어도 전부 반영해 주세요.",
    [("text","강사 이름"),("num","만족도 점수")], "table",
    [["하나",0],["민호",10],["민호",7],["하나",6],["민호",7],["하나",9],["하늘",4],["하나",3],["민호",0]],
    by_teacher)

def leaders(h):
    record = max(score for name,score in h)
    return sorted({name for name,score in h if score==record})

add(32, "친구들이랑 다트 최고 점수 내기를 해요. 한 판 칠 때마다 이름이랑 점수를 남기면, 지금까지 나온 한 판 최고 점수를 세운 사람이 누구인지 보고 싶어요. 공동 1등은 전부 보여 주고 같은 이름은 한 번만 보여 주세요.",
    [("text","이름"),("num","점수")], "list",
    [["진",8],["규리",12],["진",12],["규리",12],["민",0],["진",9],["민",20],["규리",20],["진",20],["민",21]],
    leaders)

if __name__ == "__main__":
    assert len(cases)==16
    path = Path(__file__).with_suffix(".jsonl")
    content = "".join(json.dumps(c,ensure_ascii=False,separators=(",",":"))+"\n" for c in cases).encode()
    path.write_bytes(content)
    print(hashlib.sha256(content).hexdigest(),len(cases),sum(len(c["rows"]) for c in cases),Counter(c["output"] for c in cases))
