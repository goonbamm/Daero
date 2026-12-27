# Security and privacy

Genlet is experimental. The Node and Python servers are development tools for one trusted user. They do not provide accounts, authentication, billing isolation or durable storage. Use synthetic data to test them.

## Data boundaries

- Browser rules, numeric inference, transitions, editing, export and replay run without a model server. The browser speech service can send microphone audio to its provider. Review the browser's settings before using it.
- The optional [speech adapter](examples/voice/README.md) accepts up to 20 seconds of mono PCM on a loopback WebSocket. The optional second pass keeps that utterance in server memory while decoding. No server code saves microphone audio to disk. The research scripts can explicitly save synthetic audio outside the checkout.
- With `GENLET_VOSK_PATH` the Node server also offers an explicit server speech option in the language selector. Selecting it and starting the microphone sends audio to **the app server**, which may be remote. The WebSocket bridge checks the origin, uses a fixed loopback speech worker and never forwards browser credentials. Use an authenticated TLS proxy outside loopback. Its infrastructure and logs are outside Genlet's control.
- With `GENLET_MODEL_PATH` the playground can automatically send a submitted request that local rules cannot resolve to the configured Node server. It uses a resident Python process on **that server**. In a hosted preview the server and the user's device can be different computers.
- Speech prefill is off by default. When enabled, at most one stable interim fragment is sent to the GGUF server per utterance, even if that turn is later cancelled or solved locally. The next opted-in request can reuse it for 20 seconds if its tokens agree. Inference buffers can remain in process memory until overwritten or the server stops. This is a single-user feature.
- With `GENAPP_API_KEY` the AI button sends the request to the configured Chat Completions provider. This can cost money. Its endpoint receives the configured key. The key stays out of the browser. The CLI binds this configuration to loopback.
- In either mode the edit checkbox additionally sends the previous program definition. Initial numbers, names, labels and string literals can be sensitive. Typed values in a generated app or provisional fields are excluded. Never paste secrets into the request, source or recipes.
- Tab-local history, remembered standalone generations, renderer instances and live inputs disappear on refresh. Existing widgets can retain edits across cancelled turns. Use separate sessions and renderers for different users. Destroy them on logout.
- Bookmarks and standalone exports contain the initial definition. They omit live inputs but can disclose anything in the source, including example data. HTML files are executable documents. Only open exports from trusted sources.

## Program boundary

Generated source, URL fragments, Markdown and model packets are untrusted. The interpreter uses a closed expression grammar, bounded arrays, operation budgets and atomic event updates. It does not invoke a JavaScript evaluator. The renderer chooses elements and listeners and uses text or validated values for content and shapes. A program cannot fetch, submit a form, select a URL or act on a device. The host application is responsible for the security of any additional effects it connects to these APIs.

Validation rejects malformed or out-of-budget programs. It cannot prove that a generated action implements the user's intent. A valid source can produce incorrect results, fail for a later input or display misleading instructions. Check boundary values and inspect the source before relying on it. Avoid sensitive or high-impact uses.

The model gateway checks Host, Origin, content type, request size and output structure. The optional exact HTTPS origin for the GGUF worker requires a trusted, authenticated proxy that preserves headers. Host and origin checks alone do not authenticate an arbitrary HTTP client. Store trusted model files outside the repository. Use the supplied server only in a trusted environment. See [model setup](docs/model.md).

For a security issue, use GitHub private vulnerability reporting if available or contact the repository owner privately. Include the tested commit, boundary and a minimal synthetic reproduction. Keep live credentials, private recordings, transcripts and personal records out of public issues.
