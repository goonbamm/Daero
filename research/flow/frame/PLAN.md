# Text preview scheduling follow-up

The first warm-up experiment still missed the p95 gate. Keep its change and
coalesce pending **typed** previews to one per animation frame. Submit, reset,
voice start and example selection must cancel pending work. No change to voice
recognition callbacks, weights, model proposals, compiler, fallback or scoring.

Use the same 288 paired observations with the same bounds once. The browser
benchmark submits immediately after an input event. This is the best case
for skipping a preview. Also verify real delayed preview, submit, Escape,
rapid input replacement and first edit survival against frozen Flow. Do not
extrapolate synchronous-submit latency to typing, microphone or ASR latency.
Retain all attempts and ship the follow-up separately only on full response
parity, successful interaction checks and all three text speed limits.
