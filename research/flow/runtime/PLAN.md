# Cold start follow-up

The frozen evaluation missed p95 and load limits. Its startup ran a full
decode and compile on three warm-up prompts. Compare a second, separate
artifact that warms only the numerical network as Wiring does. No other
source changes, eligibility changes, weight changes or timing exclusions.
The original assessment stands. Replay the now-public 32 + 16 regressions
using the same pairing, number of visits, browser and thresholds once voice
replay has finished. Check the content of every response against the original
builds, including failed and fallback responses, not only successes. Retain
the timing observations even if this change fails. Ship the alternate zip
only if response parity and the speed and layout gates all hold.
