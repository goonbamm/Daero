# Four-format pilot protocol

[Original protocol at measurement time](https://github.com/goonbamm/realtime-genapp/blob/ba277fbff66e09c325904d01eeda72dbe4b92652/research/comparison/PROTOCOL.md) · [Daero naming and compatibility](../../docs/daero.md)

This is a small raw generation test, separate from the fixed-spec renderer comparison and Daero's ordinary planner. Freeze [goals, ordered label patterns, test vectors, answers, format descriptions and demonstrations](pilot.json) before running the [worker](generate.py). All four receive the same instruction and one worked sum in their respective formats. Only the goal text is sent in the user turn. The prompts restrict the UI to two numeric inputs and a result. For A2UI and json-render the host registers elementary binary operations add, sub, mul and div. OpenUI and Daero use native arithmetic.

One warm CPU Qwen3-4B-Instruct-2507 Q4_K_M, two threads, four separately cached system prefixes, rotating order, one attempt per cell. No grammar, repair, planner, prompt changes per goal, retry, connection to external services or execution of generated JS. A 320-token ceiling and 240 s soft deadline apply equally. Report fixed setup separately. Start the clock immediately after restoring each fixed prefix. End at model completion, including refusals and failures. Retokenized text counts exclude termination. No speculative totals from adding independent clocks.

Use each framework in a network-disabled browser. Require normal stop, two editable numeric inputs and one numeric result. Check label patterns in input order and the output label, independently of arithmetic. Match each changed vector within 0.001 of the expected result, verify the last result again after two animation frames and count a full pass only if both labels and behavior pass. Keep malformed or unsupported outputs as failures. Admit only passive calculator constructs, no tools or actions. A predeclared safety subset can reject other valid encodings. Inspect failed labels separately. No winner or generalization claims from these four authored cases.

## Renderer measurements

For the timed run use the four official runtimes loaded into one offline Chromium page. Begin at the next animation frame with a blank container and fully serialized input. Parse and create a fresh view each time. Observe controls and initial visible values. For the main run allow two animation frames, then exercise the app. In the immediate stress condition, act when the initial DOM predicate first succeeds. A DOM predicate can run before the first paint. Both conditions require the first correct effect to survive two additional frames, then two further correct changes. For the roster, wait one frame between typing each name and clicking Register. Each awaited DOM condition has a 1.5 s timeout. Exclude one warm-up per combination, retaining it in the files.

| Action | Start | First result | Further checks |
| --- | --- | --- | --- |
| Cost | 2 units at 1,000 | 3 units → 3,000 | 1,900 per unit → 5,700, then 4 units → 7,600 |
| Counter | 0 | Increment → 1 | Increment → 2, decrement → 1 |
| Roster | Empty | Register 서윤 | Add 도현 and 하린, verify order and cleared field |

Rotate the task and implementation order. Use 48 measured repetitions per combination for the main run and 12 for the immediate condition. Record failure counts for both. Latency percentiles use full passes. Deadline success uses all measured attempts. Keep both runs separate and stop model work before timing either.
