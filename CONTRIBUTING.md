# Contributing to Daero

Start with one request where Daero produced the wrong screen or result. Include the exact text, the action you took, what happened and what you expected. For speech issues, include each partial transcript and the final correction. Use synthetic examples. Keep voice clips, personal data and credentials out of issues and commits.

## Follow one request through Daero

Run `node examples/trace.mjs` from the checkout with Node.js 22 or newer. The [example](examples/trace.mjs) prints a draft and the final outline, adds three observations, then changes a filter. The assertions check that the same records can answer both questions.

| Change | Start here | Check |
| --- | --- | --- |
| How a request selects a planner | [Intent planner](public/intent-planner.js) | [Planner tests](tests/intent-planner.test.js) |
| How the planner binds names and conditions | [Field roles](public/intent-records.js) and [grouping](public/semantic.js) | [Record tests](tests/intent-records.test.js) |
| How an outline turns into running code | [Compiler](public/outline.js) and [program reference](docs/program.md) | [Worked example](examples/trace.mjs) |
| How the browser presents an app | [Renderer](public/widgets.js) and [program view](public/program-view.js) | [Responsive layout tests](tests/design-browser.js) |

Use **Daero** in interface text and documentation. Keep public import paths and existing configuration keys compatible. See the [compatibility guide](docs/daero.md).

## Contributing a new goal

Start with a short statement of purpose and a small behavioral test. Show what should happen after changing a value, pressing a button or revising a transcript. Use `npm run report:unseen` to verify the [stored first-exposure results](research/unseen/README.md). Those questions are now regression data. For a new generalization claim, freeze the build and scoring rules before collecting fresh questions. Report all first attempts, including failures.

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

The [GitHub Pages playground](https://goonbamm.github.io/realtime-genapp/) uses the same standalone build as the [offline download](demo/README.md). See [publishing and verification](docs/pages.md). Run `node scripts/workspace-capture.js` after `npm run build` to refresh the README screenshot.

The downloads in the README are checked-in snapshots. Maintainers can rebuild them with `npm run demo` (Node and Python 3). `npm run check:demo` compares the single HTML file in each archive with a fresh build. Review source changes before regenerating them.

Please explain what changed, how to reproduce it and which tests you ran. Include a screenshot for UI changes and separate local rendering measurements from model and speech latency.
