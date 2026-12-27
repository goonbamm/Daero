# Optional browser inference

The deterministic planner has a limited vocabulary and a finite set of operators. The experiment here asks a local language model to write a new program from the goal itself. It can invent calculations, data, conditional updates and interactions within the limits of the interpreter. It cannot run JavaScript, contact a service, issue reminders or verify a real-world event.

Korean input uses an already installed Korean-to-English Translator followed by an already installed English Prompt API session. Labels from the model may be in English. English input can skip translation. If either required service is unavailable, creation fails explicitly. There is no server fallback, automatic model download or inclusion of current form values in a prompt.

## Optional setup, one browser gesture per component

When a device reports `downloadable` or `downloading`, the demo can offer a browser-managed download. The user explicitly chooses the language model, then the Korean-to-English translation pair if needed. Each choice authorizes a single setup request. It can use significant network and device storage. The app supplies no goal, records or text prompts during setup. It shows browser progress, releases each setup session and checks availability again. Cancellation stops the app's request. A browser-managed download may continue independently.

When both pieces are ready, press **켜기** to enable inference. English input is available after just the first component. Opening the demo or submitting a goal cannot invoke the setup helper. If the browser reports no compatible model, the local planner still works. Browser version, hardware, language and origin restrictions can affect availability. The offline integration checks simulate both readiness states and never download a model.

## Try the adapter

```js
import { deviceStatus, openDevice, modelTurn } from './device.js'

const status = await deviceStatus()
if (status.ko) {
  const device = await openDevice({language:'ko'})
  const turn = modelTurn({
    device,
    onChange(event) {
      if (event.phase === 'complete') {
        // Use programView with this spec and a fresh DOM container.
        console.log(event.program.source, event.speechLead)
        device.close()
      }
      if (event.phase === 'unsupported') device.close()
    }
  })
  turn.replace('도자기를 만들 흙이 얼마나')
  turn.replace('도자기를 만들 흙이 얼마나 남았는지 알고 싶어', true)
}
```

Create the model session once, typically from an explicit action. Reuse the warm system context across turns. Each hypothesis gets its own clone. The controller starts at most two speculative attempts after a 180 ms pause. Exact NFC matches after trimming can consume the prepared result. Corrections cancel the previous job. Final text can still start a fresh attempt. Cancel the turn when abandoning the request, then close the device on teardown.

- `waiting` and `generating` carry no proposed UI.
- `draft` carries a validated prefix. It can be retracted before the stream ends. Keep edits isolated.
- `prepared` has a complete app for a provisional transcript.
- `complete` has a complete app for the final transcript.
- `unsupported` includes unavailable results, parse failure, failure to demonstrate a response, and timeouts. Never overwrite an existing edited app with a new proposal without consent.

The smoke test mutates a disposable copy of each candidate. It attempts up to 14 field or control changes, looking for a change in a displayed result. It can reject legitimate apps and accept apps with incorrect logic. This is a liveness check only. A numeric benchmark must also check task-specific behavior against independent expectations.

The timestamps represent this page's clock. `speechLead` is the time the stream finished minus the time the caller submitted the final transcript, in milliseconds. A negative value means a provisional prediction was ready earlier. It excludes acoustic endpointing, ASR delay, model loading and rendering, and does not measure speech-end-to-usable latency. A timeout is 30 seconds **per attempt**.

## Verification

Run with Node 22 or newer from the repository root.

```sh
node --input-type=module -e "import { checkDevice } from './examples/open-fields/check-device.js'; await checkDevice()"
```

Fixtures stand in for the browser APIs. They exercise the actual parser, interpreter, edits, grid actions, undo, cancellation, invalid tails, limits and shutdown. They establish no model accuracy or generation speed. Run on supported real hardware before making a performance claim.

Developer references are the [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) and [Translator API](https://developer.chrome.com/docs/ai/translator-api). Capability detection is authoritative for a particular browser and device.
