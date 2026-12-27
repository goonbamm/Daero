# Genlet recipes

Each level-two heading lists exact aliases separated by a vertical bar.
The fenced lines define one app. Edit this file, then run `npm run recipes`.
The compiler only reads tuple data. You can describe the recipe in any language.

## 독서 모드 | reading mode

Keep a book open for twenty minutes and take notes.

```genlet
["timer",1200,300]
["notes"]
```

## 회의 준비 | meeting kit

```genlet
["checklist",["안건 확인","결정 사항 정리","담당자 지정"]]
["timer",1800,300]
["notes"]
```

## 여행 가계부 | travel budget | 모임 정산 | 여행 정산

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
