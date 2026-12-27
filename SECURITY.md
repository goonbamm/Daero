# Security and privacy

Genlet is an experimental browser runtime. Use the Node server for local development. Do not expose a model-enabled server to untrusted users. It has no accounts, billing isolation or durable storage.

- Local text planning and replay use no model service. The browser's speech service may process microphone audio remotely. Check the browser's privacy controls before using voice.
- The optional [Vosk adapter](examples/voice/README.md) uses a separate loopback server with a model you supply. Capture starts on a mic button press. PCM travels over a local WebSocket and stays on the machine. The server limits a turn to 20 seconds, checks the origin and saves no audio. It has no remote speech or model fallback. Trust the browser, local machine, Python packages and model before using it.
- The optional model endpoint receives the submitted request and the previously committed specification. That can include user-provided titles, numbers and list items. Never paste secrets into the editor.
- Model mode binds to loopback through the provided CLI. It restricts requests by host, origin, content type, byte count and record schema. These checks do not authenticate other processes on the computer. Configure only a trusted endpoint. The configured API key is sent to it.
- The server and browser validate an allowlist. Formula parsing is bounded and never evaluates JavaScript. The only live binding reads a numeric sum from a preceding tracker. Model output cannot authorize an external effect.
- A downloaded viewer and an app bookmark contain the initial definition. They can be shared or synchronized outside the browser. They omit values entered into running tools. HTML files are executable documents. Open exports only from sources you trust.
- A turn cancellation removes speculative UI. User edits to an existing widget can remain. Use one session and renderer per user or trust boundary. Destroy them on logout.
- No sample in this repository should contain real recordings, credentials, personal expense details or private transcripts.

For a security issue, use GitHub private vulnerability reporting if available or contact the repository owner privately. Do not include live secrets or sensitive data in a public issue. Report the tested commit, affected boundary and a minimal synthetic example.
