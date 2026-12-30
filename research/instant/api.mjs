import { readFileSync } from 'node:fs'
import { build } from '../compact/compiler.mjs'
const prompt = readFileSync(new URL('./prompt.txt', import.meta.url), 'utf8')
export async function* generate(
  text,
  {
    signal,
    fetcher = fetch,
    key = process.env.OPENAI_API_KEY,
    model = process.env.OPENAI_MODEL,
  } = {}
) {
  if (!key || !model) throw Error('Set OPENAI_API_KEY and OPENAI_MODEL on the local server')
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) throw Error('Invalid request')
  const response = await fetcher('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal,
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: true,
      store: false,
      max_output_tokens: 4096,
      instructions: prompt.replace(
        'Return only a JSON array of {id,src}.',
        'Return one raw src string, no JSON.'
      ),
      input: text,
    }),
  })
  if (!response.ok) throw Error('OpenAI HTTP ' + response.status)
  let pending = '',
    src = '',
    end = false
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (pending + chunk).split('\n')
    pending = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      const e = JSON.parse(data)
      if (e.type === 'response.output_text.delta') {
        src += e.delta
        if (src.length > 6144) throw Error('Program too long')
        yield { delta: e.delta }
      }
      if (e.type === 'response.completed') end = true
      if (['error', 'response.failed', 'response.incomplete'].includes(e.type)) throw Error(e.type)
    }
  }
  if (!end || !src.trim() || !build(src).machine.view.length) throw Error('Incomplete app')
  yield { src }
}
