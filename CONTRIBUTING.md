# Contributing

Contributions can start with one small case where the wrong screen appeared. Use synthetic data. The most useful example includes the complete sequence of replacement hypotheses, the last committed app and the intended result. Keep voice clips, personal data and credentials out of issues and commits.

## Contributing a new goal

Start with a short statement of purpose and a small behavioral test. Show what should happen after changing a value, pressing a button or revising a transcript. Keep a few unseen paraphrases for evaluation. Include failures and separate first attempts from retests.

The browser models use [authored relation phrases](research/goals/README.md#training-and-distribution). To extend a relation, add positive and ambiguous examples, run `npm run train`, test the generated program with `createMachine` and run `npm run check`. Use the smallest change that generalizes. Never place test answers or recorded apps in the production planner. Keep original captures and use a new run name when you remeasure. Do not include real speech, user prompts or downloaded weights in a PR.

For grouped questions, the [sequence trainer](scripts/slots.js) uses `K` for a grouping field and `V` for a measure in [annotated constructions](research/questions/spans.txt). Include a new synthetic example or a counterexample and keep new evaluation requests separate. Use `npm run train` and `npm run report:questions`. If changing the planner, preserve the old trace metadata and explicitly version or capture the new results before changing hash assertions. See the [protocol](research/questions/README.md).

For Korean situations, [signals.txt](scripts/signals.txt) contains short semantic cues and counterexamples. The [span scorer](public/spans.js) and [decoder](public/purpose.js) propose independent fields, conditions and operations. Start with a composable operation that works on at least two different kinds of data. Write headless tests for both, including a case where the operation must stay off. To change the [outline language](docs/outline.md), check typed input, operation ordering, invalid combinations, row identity after sorting, and rollback. Keep the frozen [spoken study](research/purpose/README.md) and its output hashes intact. Run `npm run report:purpose` and `node research/purpose/compatibility.js` from a checkout with the v0.6 Git object available.

## Local setup

For new program behavior, prefer an example in the existing [language](docs/program.md). If you extend the interpreter, test the cost bound, invalid inputs, undo, migration, the browser renderer and offline exports. For an open-ended request, supply an independent action sequence with expected outputs. Keep task-specific solutions outside the generator. See the [program study](research/generation/README.md).

- Use Node 22 or 24 and npm. Run `npm ci`, `npx playwright install chromium` and `npm run check`. To use your own Chromium set `CHROMIUM_PATH`. The default offline test loads the file bytes in a blank page. Set `TEST_FILE_URLS=1` to additionally exercise native file navigation instead.
- Run `npm start` to try changes. No API key is needed. Use `npm run format` for source formatting.
- For a new shortcut, edit [recipes.md](recipes.md), run `npm run recipes` and include the generated file. Run `npm run fixtures` to refresh the five lab examples and the 52 paired timelines if you intentionally replace the research traces.
- A new widget needs a bounded definition, long and compact forms, a browser implementation, public types, examples and tests. Document state identity and cancellation. Never evaluate model code or grant a speculative widget authority to send data.
- Add regression tests for final results and interim corrections. Compare with `npm run replay`. If the expected reports change, describe the trade-off before updating the checked-in snapshots with the documented research commands. Preserve past failures as fixtures.
- Keep contributions under the MIT license. Include sources and licenses for any assets. Do not commit third-party model weights.

Use `npm run report` to inspect the recorded experiments. Follow the [research guide](research/README.md) to repeat them. The optional [local speech service](examples/voice/README.md) has a separate Python test suite. Regenerate screenshots and the animated lab demo with `npm run capture` using Chromium, Korean fonts and FFmpeg.

The downloads in the README are checked-in snapshots. Maintainers can rebuild them with `npm run demo` (Node and Python 3). `npm run check:demo` compares the single HTML file in each archive with a fresh build. Review source changes before regenerating them.

Please explain what changed, how to reproduce it and which tests you ran. Include a screenshot for UI changes and separate local rendering measurements from model and speech latency.
