# When a speaker changes the wording

This is a regression test on visible developer text. It uses [81 initial goals](development.jsonl) and [81 alternate wordings](paraphrases.js). The developer knew the texts before making these changes. The language rules, learned short phrases, unit binding and code generator can all be influenced by this knowledge. The counts here are not a held-out accuracy estimate.

[The stress test](wording.js) supplies only the modified text to the normal planner. [The virtual driver](diagnose.js) checks the resulting program by changing inputs and invoking actions. The test requires neither audio nor Chromium. It does not measure elapsed time.

| Transformation | Passed | Previously passing prompts now missed |
| --- | ---: | --- |
| original | 161/162 | — |
| noPunctuation | 161/162 | — |
| hesitation | 161/162 | — |
| request | 161/162 | — |
| framing | 161/162 | — |
| joined | 155/162 | initial/d01, initial/d24, alternate/d25, alternate/d50, alternate/d71, alternate/d74 |
| pauseEveryWord | 157/162 | initial/d01, alternate/d17, alternate/d64, alternate/d73 |

The transformations keep every original goal and answer, including any prompt that failed before the transformation. The last column lists previously passing items lost by each change. Several losses involve spacing. Words can merge into a new noun and a time phrase can look like a group name. A hard requirement to remove all spaces before inference would lose useful information.

## Check a few in the demo

| Request | Action to try |
| --- | --- |
| 여행에서 각자 쓴 돈을 공평하게 나누고 싶어 | Add someone who paid nothing. Record 90, 75 and 15, with the first and last payment by the same person. The shares are 60 and the balances are −60, +45 and +15. |
| 냉장고 속 반찬 버리는 일이 없었으면 좋겠어 | Enter two dates in reverse order. Finish the earlier item and undo. Supply your own dates. The app does not judge whether food is safe. |
| 우리 강아지 약 두 번 먹일까 봐 걱정돼 | Enter a pet, drug, date, carer and slot. A second carer cannot log the same event in this tab. A different slot has a different key. The app offers no dosing advice. |
| 어떤 다육이가 제일 오랫동안 물을 못 먹었는지 알고 싶어 | Record dates in January and April for one plant, then March for another. The plant last watered in March should come first. Only recorded plants are compared. |
| 9일 동안 185문제를 풀려면 매일 몇 문제씩 해야 돼? | The base is 20. Five days need an extra problem. Change the total to 180. There should be no extra days. |
| 36명이 5대에 타면 차마다 몇 자리 필요해? | Minimum common capacity is eight. One vehicle takes eight, the other four take seven. Change to six vehicles and the common capacity becomes six. |

These are hand-written examples of known development cases. [The tests](../../tests/purpose-roles.test.js) check inverse questions, rounding, remainder preservation, editing, ordering and the distinction between a duplicate concern and a diagnosis. An explicit request to open a ledger keeps it available. A request for grouped totals can produce a different program. See also [new operator combinations](CROSSED.md) and [the prospective speech experiment](VALIDATION.md).

```sh
node research/purpose/wording.js
node --test tests/purpose-roles.test.js
```
