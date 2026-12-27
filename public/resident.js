// Only a foreground user gesture may open the installed model. No server
// endpoint, installation path, chat history, or form data is used here.
import { programStream } from './program-stream.js'
import { missingCapability } from './capabilities.js'

const languages = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
}
const pair = { sourceLanguage: 'ko', targetLanguage: 'en' }
const instruction = [
  'Infer a minimal offline app for the problem in the next message. Infer missing facts as editable fields. Never claim access to other apps, sensors or live data. For requests that require them, medical advice or sending money, write UNSUPPORTED.',
  'Write ONLY the executable lines below, no Markdown. One app with a short title. Define names before use. Use short English identifiers. Prefer 3-7 lines. State is hidden, inputs are editable, show is reactive. Only actions change data. Never output JavaScript, HTML or comments.',
  'Use numbers, arrays, double quoted text, indexing, + - * / % **, comparisons, && ||, x?y:z, min, max, ceil, abs, floor, sqrt, round, sum, mean, len, append(a,v), remove(a,i), set(a,i,v), repeat(x,n), range(n), map(a,expression using it and i), filter(a,condition using it and i). No methods or properties. Use constants only for supplied quantities or common conversions.',
  'A button or list row writes assignments in sequence, separated by semicolons. A clicked row has index i and value it. Display a result or changing state.',
  'Example for a calculation',
  'app Boxes',
  'num Units = 15',
  'num Capacity = 6',
  'show Needed = Capacity>0 ? ceil(Units/Capacity) : 0',
  'Example for reversible records',
  'app Samples',
  'text Site = ""',
  'num Depth = 1',
  'state logs = []',
  'button Record if Site!="" => logs=append(logs,[Site,Depth])',
  'list Remove = logs => logs=remove(logs,i)',
  'show Deepest = len(logs)>0 ? max(map(logs,it[1])) : 0',
  'Example for a custom rule',
  'app Turn',
  'state score = 0',
  'button Win => score+=3',
  'button Spend if score>=2 => score-=2',
  'show Points = score',
].join('\n')

const korean = /\p{Script=Hangul}/u

async function ready(service, options) {
  try {
    return !!service?.create && (await service.availability(options)) === 'available'
  } catch {
    return false
  }
}

function release(session) {
  try {
    session?.destroy()
  } catch {}
}

export async function openResident(signal, host = globalThis) {
  signal.throwIfAborted()
  const [installed, translated] = await Promise.all([
    ready(host.LanguageModel, languages),
    ready(host.Translator, pair),
  ])
  signal.throwIfAborted()
  if (!installed) throw new Error('No installed model')
  let model,
    translator,
    closed = false
  const copies = new Set()
  function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    for (const copy of copies) release(copy)
    copies.clear()
    release(model)
    release(translator)
  }
  try {
    model = await host.LanguageModel.create({
      ...languages,
      initialPrompts: [{ role: 'system', content: instruction }],
      signal,
    })
    signal.throwIfAborted()
    if (!model?.clone) throw new Error('No isolated sessions')
    if (translated) {
      try {
        translator = await host.Translator.create({ ...pair, signal })
      } catch {
        // A failed language pack leaves the English path available.
      }
      signal.throwIfAborted()
    }
    signal.addEventListener('abort', close, { once: true })
  } catch (error) {
    close()
    throw error
  }

  function unavailable(raw) {
    if (closed) return '기기 AI를 다시 켜 주세요.'
    if (
      typeof raw !== 'string' ||
      !raw.trim() ||
      raw.length > 200 ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw)
    )
      return '기기 AI에는 한 줄로 200자까지 요청할 수 있어요.'
    if (korean.test(raw) && !translator?.translate)
      return '이 기기에 한국어 번역 모델이 없습니다. 영어 요청만 기기 AI로 만들 수 있어요.'
    return missingCapability(raw)
  }

  async function* generate(text, cancel) {
    const check = () => {
      cancel.throwIfAborted()
      if (closed) throw new Error('Closed device')
    }
    check()
    if (unavailable(text)) throw new Error('Unsupported request')
    const prompt = korean.test(text) ? await translator.translate(text, { signal: cancel }) : text
    check()
    if (
      typeof prompt !== 'string' ||
      !prompt.trim() ||
      prompt.length > 480 ||
      missingCapability(prompt)
    )
      throw new Error('Unsupported translation')
    const copy = await model.clone({ signal: cancel })
    copies.add(copy)
    const tokens = async function* () {
      check()
      const stream = await copy.promptStreaming(prompt, { signal: cancel })
      let size = 0,
        n = 0
      for await (const token of stream) {
        check()
        if (typeof token !== 'string' || (size += token.length) > 8192 || ++n > 2048)
          throw new Error('Output limit')
        yield token
      }
      check()
    }
    try {
      for await (const spec of programStream(tokens(), { assist: true })) {
        check()
        yield spec
      }
    } finally {
      if (copies.delete(copy)) release(copy)
    }
  }

  return Object.freeze({ korean: !!translator?.translate, unavailable, generate, close })
}

// Feed the same validated, bounded prefixes into the existing UI. No
// request is made over HTTP. Starting the reader immediately lets a user
// opt into pre-generation even while final recognition is outstanding.
export function residentResponse(device, text, signal) {
  const transport = new AbortController()
  const stop = AbortSignal.any([signal, transport.signal, AbortSignal.timeout(180_000)])
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream({
      start(stream) {
        const packet = (row) => stream.enqueue(encoder.encode(JSON.stringify(row) + '\n'))
        const abort = () => stream.error(new Error('Generation aborted'))
        stop.addEventListener('abort', abort, { once: true })
        async function run() {
          try {
            for await (const spec of device.generate(text, stop)) {
              stop.throwIfAborted()
              packet({ spec })
            }
            stop.throwIfAborted()
            packet({ done: true })
            stream.close()
          } catch {
            // Treat a model rejection as a real response. Do not submit a
            // second generation to an unavailable or unsupported service.
            if (!stop.aborted) {
              packet({ error: true })
              stream.close()
            } else abort()
          } finally {
            stop.removeEventListener('abort', abort)
          }
        }
        run().catch(abort)
      },
      cancel() {
        transport.abort()
      },
    }),
    { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } }
  )
}
