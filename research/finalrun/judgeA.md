Run `node judgeA.mjs` from this directory to capture judgeA.json. All five fail.

1. No per-room rate input. Using rooms 1 and 2 for A and B, 31 minutes yielded 60,000 won. Same-room overlap accepted, cancellation left the rows intact, and rebooking created a duplicate.
2. 200/300 g and 13,000 won correct. Insufficient stock blocked. Exact-stock confirmation displayed zero but left inputs at 0.2/0.3 kg. Recalculating before undo still allowed another batch. Cancel only clears the message and pending mix.
3. Only walk counts, no minute goal or record editing. June 2 showed two days, June 3 still showed two despite no entry.
4. No individual price fields. Used equivalent total and shipping percentages. Both calculations threw “Assignment to constant variable.” No shares or deposit inputs appeared.
5. 4.70 and 0.50 L, total 5.20 L and one tank. Unchanged at 5 mm. Zero capacity displayed Infinity.
