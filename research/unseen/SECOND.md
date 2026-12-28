# Second freeze

The unchanged regression suite (`tests/notebook-live.js`, development question n03) caught a routing regression during the first experiment. An existing immediate predicate had been replaced with a record lookup. Keep the entire first cohort, including failed references and the exploratory review. Do not infer release behavior from its measurements alone.

For the second candidate the only runtime change since 6128a01 is priority for immediate `op:show` results. A regression test exercises the threshold below, on and above the boundary. No training or changes to the judges. The first writers have already submitted their work, including a preliminary qualitative result. This is a separate experiment.

* Use [the same protocol](PLAN.md), original baseline, counts (40, 20, 12), evaluation criteria and speed goal. Use fresh independent AI writers without development context, no access to the first cohort, and new prompts **after** this second freeze. Check overlaps against this revision, including the first cohort.
* Demo HTML SHA-256 `dc8a4293a36015c3b2fbcdcb73abdacde89f7d8d3758ac577bc06d5775e38061`.
* Record all prompts and expected results in Git before testing. Use the first attempt for correctness and both runs for frame timings. For exploratory review, randomize the two file labels before giving the writer the two offline demos.
* Runs on either cohort after seeing the results count as regressions, never as new evidence of generalization.
