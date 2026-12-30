"""독립적으로 작성한 누적 기록 예제와 매 시점의 정답."""
from collections import Counter
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path

records = []


def case(text, fields, output, rows, answer):
    expected = [answer(rows[:i]) for i in range(1, len(rows) + 1)]
    records.append(dict(id=f'R{len(records)+1:02d}', text=text, fields=fields,
                        output=output, rows=rows, expected=expected))


case(
    '계단 오르기 챌린지를 시작했어요. 하루에 몇 층을 올랐는지 적어 두고 시작한 날부터 지금까지 총 몇 층을 올랐는지 보고 싶어요.',
    [['num', '오른 층수']], 'show',
    [[8], [0], [8], [21], [3], [0], [15]],
    lambda rows: sum(n for n, in rows),
)

case(
    '벼룩시장에서 물건을 판 금액이랑 돈을 받았는지 기록해 두려고 해요. 아직 못 받은 돈이 다 합해서 얼마인지 궁금해요.',
    [['num', '판매 금액'], ['check', '입금 완료']], 'show',
    [[15000, True], [8500, False], [15000, False], [8500, False],
     [27000, True], [500, False]],
    lambda rows: sum(price for price, paid in rows if not paid),
)

case(
    '플랭크 할 때마다 버틴 시간을 초 단위로 남겨서 내 최장 기록이 몇 초인지 알고 싶어.',
    [['num', '버틴 시간']], 'show',
    [[37], [29], [37], [65], [0], [65], [76], [33]],
    lambda rows: max(t for t, in rows),
)

case(
    '매일 영어로 대화한 시간을 분 단위로 기록하고 하루 평균 몇 분이나 말하는지 보고 싶어요. 한마디도 안 한 날도 0분으로 적고 평균에 넣을 거예요.',
    [['num', '대화 시간']], 'show',
    [[0], [15], [30], [0], [15], [3], [7], [30]],
    lambda rows: sum(t for t, in rows) / len(rows),
)

case(
    '탐조하다가 새를 볼 때마다 새 이름을 기록하고 싶어. 지금까지 본 새가 어떤 종류인지 같은 이름은 한 번씩만 모아서 볼 수 있을까?',
    [['text', '새 이름']], 'list',
    [['박새'], ['곤줄박이'], ['박새'], ['쇠박새'], ['쇠박새'], ['까치'], ['곤줄박이']],
    lambda rows: sorted({name for name, in rows}),
)

case(
    '도서관에서 빌린 책은 제목이랑 반납 여부를 적어 두고, 아직 돌려줘야 하는 책 제목들만 챙겨 보고 싶어요. 같은 제목을 두 번 빌리는 일은 없어요.',
    [['text', '책 제목'], ['check', '반납함']], 'list',
    [['오래된 정원', True], ['여름은 오래 그곳에 남아', False], ['산책', True],
     ['산책의 시간', False], ['철길 옆', False], ['저녁의 빛', True]],
    lambda rows: [title for title, returned in rows if not returned],
)

case(
    '손님 한 분마다 우리 가게를 어떻게 알게 됐는지 한 가지씩 받아 적으려고요. 유입 경로마다 손님이 몇 명씩인지 알고 싶어요.',
    [['text', '유입 경로']], 'table',
    [['지인 소개'], ['검색'], ['검색'], ['지나가다'], ['지인 소개'], ['검색'], ['지도 검색']],
    lambda rows: sorted(Counter(path for path, in rows).items()),
)

case(
    '친구들이랑 여행 중인데 결제할 때마다 누가 얼마를 냈는지 남겨 두고 싶어. 각자 지금까지 대신 결제한 금액이 총 얼마인지 알려줘.',
    [['text', '결제자'], ['num', '결제 금액']], 'table',
    [['지우', 32000], ['현', 7500], ['지우', 32000], ['지우현', 7500],
     ['현', 56500], ['지우', 600], ['지우현', 10000]],
    lambda rows: sorted((person, sum(cost for who, cost in rows if who == person))
                        for person in {who for who, _ in rows}),
)

case(
    '주말마다 플리마켓에 나가서 그날의 매출과 비용을 적고 있어요. 지금까지 번 돈에서 쓴 돈을 뺀 누적 손익이 궁금해요. 적자면 마이너스로 보고 싶어요.',
    [['num', '매출'], ['num', '비용']], 'show',
    [[0, 40000], [60000, 20000], [25000, 0], [18500, 18500], [5000, 39000],
     [46500, 3500]],
    lambda rows: sum(revenue - expense for revenue, expense in rows),
)

case(
    '수영 동호회에서 50미터를 여러 번 재요. 매번 선수 이름과 걸린 초를 기록해 두고 선수마다 가장 빨랐을 때의 시간을 보고 싶어요.',
    [['text', '선수 이름'], ['num', '소요 시간']], 'table',
    [['수현', 42.5], ['하늘', 38], ['수현', 42.5], ['하늘', 41.5], ['수현', 37.25],
     ['온유', 37.25], ['수현', 39], ['하늘', 36.75]],
    lambda rows: sorted((swimmer, min(t for who, t in rows if who == swimmer))
                        for swimmer in {who for who, _ in rows}),
)

case(
    '안전 교육 수료증을 몇 장 준비해야 하는지 알고 싶어요. 한 사람당 필기 점수와 실습을 마쳤는지 한 번씩 기록할게요. 필기가 80점 이상이고 실습도 끝낸 사람만 수료예요.',
    [['num', '필기 점수'], ['check', '실습 완료']], 'show',
    [[100, False], [79, True], [80, True], [80, False], [90, True], [0, False], [80, True]],
    lambda rows: sum(1 for score, done in rows if score >= 80 and done),
)

case(
    '다트 연습에서 한 판씩 점수를 기록해 두고 점수가 가장 높은 세 판의 합계를 보고 싶어. 동점이어도 따로 친 판은 각각 인정하고, 세 판이 안 되면 친 만큼만 합쳐 줘.',
    [['num', '점수']], 'show',
    [[12], [7], [12], [5], [9], [18], [12], [18], [0]],
    lambda rows: sum(sorted((score for score, in rows), reverse=True)[:3]),
)

case(
    '택배를 보낼 때마다 한 상자의 무게를 정수 킬로그램으로 기록해서 지금까지 든 배송비를 전부 알고 싶어요. 한 상자에 10kg까지는 3천 원이고, 그보다 무거우면 초과한 1kg마다 500원이 더 들어요.',
    [['num', '무게']], 'show',
    [[10], [11], [1], [15], [10], [11], [22]],
    lambda rows: sum(3000 + 500 * max(kg - 10, 0) for kg, in rows),
)

case(
    '봉사하러 올 때마다 활동 장소랑 봉사자 이름을 남겨요. 각 장소에 지금까지 몇 명이 왔는지 궁금해요. 같은 사람이 같은 곳에 여러 번 와도 한 명이고 다른 곳에도 갔다면 그곳에서도 한 명으로 세 주세요. 동명이인은 없어요.',
    [['text', '활동 장소'], ['text', '봉사자 이름']], 'table',
    [['쉼터', '유진'], ['쉼터', '유진'], ['도서관', '유진'], ['쉼터', '한결'],
     ['도서관', '한결'], ['쉼터', '유진'], ['공원', '한결'], ['공원', '혜수']],
    lambda rows: sorted((place, len({name for p, name in rows if p == place}))
                        for place in {p for p, _ in rows}),
)

case(
    '문제집 풀 때마다 푼 문제 수와 맞힌 문제 수를 적어서 지금까지 푼 모든 문제 중 몇 퍼센트를 맞혔는지 알고 싶어. 적어도 한 문제는 푼 날에만 기록할게.',
    [['num', '푼 문제 수'], ['num', '맞힌 문제 수']], 'show',
    [[10, 10], [10, 5], [5, 0], [15, 12], [10, 8], [30, 15], [20, 19]],
    lambda rows: float(Fraction(100 * sum(correct for _, correct in rows),
                                sum(total for total, _ in rows))),
)


def low_stock(rows):
    stock = Counter()
    for product, incoming, outgoing in rows:
        stock[product] += incoming - outgoing
    return sorted((name, amount) for name, amount in stock.items() if amount <= 3)


case(
    '공방 재료가 바닥나기 전에 주문하고 싶어요. 처음엔 재고가 전부 0개고 재료 이름, 들어온 수량, 쓴 수량을 매번 적을게요. 기록한 재료 중 지금 3개 이하로 남은 것만 이름과 남은 수량을 보고 싶어요. 다 쓴 것도 포함해 주세요.',
    [['text', '재료 이름'], ['num', '입고 수량'], ['num', '사용 수량']], 'table',
    [['고리', 7, 0], ['단추', 4, 1], ['고리', 0, 5], ['실', 3, 3], ['단추', 2, 0],
     ['고리', 1, 3], ['실', 6, 2], ['단추', 0, 2], ['고리', 9, 1]],
    low_stock,
)


def main():
    directory = Path(__file__).resolve().parent
    path = directory / 'records.jsonl'
    assert len(records) == 16
    lines = [json.dumps(entry, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
             for entry in records]
    path.write_text(''.join(line + '\n' for line in lines), encoding='utf-8')
    kinds = {'num': (int, float), 'text': (str,), 'check': (bool,)}
    parsed = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]
    assert len(parsed) == 16
    for index, data in enumerate(parsed, 1):
        assert data['id'] == f'R{index:02d}'
        assert len(data['expected']) == len(data['rows']) >= 5
        for row in data['rows']:
            assert len(row) == len(data['fields'])
            assert all(type(value) in kinds[kind] for (kind, name), value in zip(data['fields'], row))
        for result in data['expected']:
            if data['output'] == 'show':
                assert type(result) in kinds['num']
            elif data['output'] == 'list':
                assert isinstance(result, list) and all(type(x) in (int, float, str) for x in result)
            else:
                assert data['output'] == 'table' and isinstance(result, list)
                assert all(type(name) is str and type(value) in kinds['num'] for name, value in result)
                assert len({key for key, _ in result}) == len(result)
    print('cases', len(parsed), 'prefixes', sum(len(data['rows']) for data in parsed))
    for p in (path, Path(__file__)):
        print(p.name, sha256(p.read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
