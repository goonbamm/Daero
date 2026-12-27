# Genlet recipes

Each level-two heading lists aliases separated by a vertical bar.
Optional numeric slots override fields in the records below the heading.
See the [SDK guide](docs/sdk.md) for the supported slots.
The fenced lines define one app. Edit this file, then run `npm run recipes`.
The compiler only reads tuple data. You can describe the recipe in any language.

## 독서 모드 | reading mode | {minutes}분 독서 | read for {minutes} minutes

Keep a book open for twenty minutes and take notes.

```genlet
["timer",1200,300]
["notes"]
```

## 회의 준비 | meeting kit | {minutes}분 회의 준비 | {minutes} minute meeting kit

```genlet
["checklist",["안건 확인","결정 사항 정리","담당자 지정"]]
["timer",1800,300]
["notes"]
```

## 여행 가계부 | travel budget | 모임 정산 | 여행 정산 | {people}명 여행 가계부 | travel budget for {people} people

```genlet
["tracker","여행 가계부",[["날짜","date"],["항목","text"],["금액","number","원"]]]
["split",{"sum":"금액"},4]
```

## 할인 계산기 | discount calculator

```genlet
["calculator","할인 계산기","정가 50000원 × (1 - 할인율 20%)"]
```

## 커피 원두 계산기 | coffee ratio

```genlet
["calculator","필요한 원두 (g)","물 300g ÷ 비율 15"]
["timer",180,60]
```
