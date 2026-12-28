# Final evaluation build

Commit the release candidate and this note before asking any final writers. Keep both previous experiments. The [second](SECOND.md) cohort has already been registered and its qualitative review completed. Its offline automatic replay is still pending. No additional training, prompt-specific corrections or changes to the two automatic judges.

A separate code review found problems with query edits, existing counters and dropping a calendar scope before aggregation. The new tests check that an explicit sort keeps the observations but a separate request does not share rows, and that a calendar boundary and category filter both apply. Only the internal identity handling changed in the widget renderer. Styles are unchanged.

* Final Demo HTML SHA-256 `19ef4655ced0472ee7a079806ef031a498930f57a12c7d6cabcaef518434fca6`.
* Repeat the [original procedure](PLAN.md) against the same baseline with a **third** independent set of 40, 20 and 12 after this revision. No examples or prior history for the authors. Different subject areas are welcome. Check overlaps against this build, including all prior questions. Preserve every question.
* The final cohort is the primary comparison for this build. Report the earlier versions separately. No selecting the best score or combining scores across builds. First-attempt accuracy, median and p95 over both timed runs. Same 5 ms median margin on each automated task.
