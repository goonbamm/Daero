// Two official renderers sharing the same HTML leaf components, React and Zod.
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { createStateStore, defineCatalog } from '@json-render/core'
import { schema } from '@json-render/react/schema'
import { Renderer as Json, JSONUIProvider, defineRegistry, useBoundProp } from '@json-render/react'
import {
  Renderer as Open,
  defineComponent,
  createLibrary,
  defineFunction,
  reactive,
  action,
  useTriggerAction,
  useStateField,
  useRenderNode,
} from '@openuidev/react-lang'
import { operations } from './operators.js'

const field = (type, label, value, set) =>
  h(
    'label',
    null,
    label,
    h('input', {
      'aria-label': label,
      type,
      value: value ?? '',
      onChange: (e) => set(type === 'number' ? e.target.valueAsNumber : e.target.value),
    })
  )
const result = ({ props }) =>
  h('label', null, props.label, h('output', { 'aria-label': props.label }, String(props.value)))
const rows = ({ props }) =>
  h(
    'ul',
    null,
    (props.items ?? []).map((v, i) => h('li', { key: i }, v))
  )
const button = (label, onClick) => h('button', { type: 'button', onClick }, label)
const label = z.string()
const outputSchema = z.object({ label, value: z.number() })
const rowSchema = z.object({ items: z.array(z.string()) })

const catalog = defineCatalog(schema, {
  components: {
    Stack: { props: z.object({}), slots: ['default'] },
    Field: { props: z.object({ label, value: z.number() }) },
    Text: { props: z.object({ label, value: z.string() }) },
    Button: { props: z.object({ label }), events: ['press'] },
    Result: { props: outputSchema },
    Rows: { props: rowSchema },
  },
  actions: {},
})
const jsonField = (type) =>
  function Bound({ props, bindings }) {
    const [value, set] = useBoundProp(props.value, bindings?.value)
    return field(type, props.label, value, set)
  }
const { registry } = defineRegistry(catalog, {
  components: {
    Stack: ({ children }) => h('div', null, children),
    Field: jsonField('number'),
    Text: jsonField('text'),
    Result: result,
    Rows: rows,
    Button: ({ props, emit }) => button(props.label, () => emit('press')),
  },
})
const functions = Object.fromEntries(
  Object.entries(operations).map(([name, op]) => [name, ({ a, b }) => op(Number(a), Number(b))])
)
export function jsonRender(host, src) {
  const spec = JSON.parse(src)
  const store = createStateStore(spec.state)
  const handlers = { adjust: ({ path, by }) => store.set(path, Number(store.get(path)) + by) }
  const root = createRoot(host)
  root.render(
    h(JSONUIProvider, { registry, store, functions, handlers }, h(Json, { registry, spec }))
  )
  return () => root.unmount()
}

const component = (name, props, render) =>
  defineComponent({ name, props, component: render, description: name })
const openField = (name, type, scalar) =>
  component(name, z.object({ label, value: reactive(scalar) }), function Bound({ props }) {
    const { value, setValue } = useStateField(props.label, props.value)
    return field(type, props.label, value, setValue)
  })
const library = createLibrary({
  root: 'Stack',
  components: [
    component('Stack', z.object({ items: z.array(z.any()) }), function Stack({ props }) {
      const render = useRenderNode()
      return h('div', null, render(props.items))
    }),
    openField('Field', 'number', z.number()),
    openField('Text', 'text', z.string()),
    component('Button', z.object({ label, action: action() }), function Press({ props }) {
      const trigger = useTriggerAction()
      return button(props.label, () => trigger(props.label, undefined, props.action))
    }),
    component('Result', outputSchema, result),
    component('Rows', rowSchema, rows),
  ],
  functions: [
    defineFunction({
      name: 'Append',
      description: 'Append an entry',
      params: z.object({ items: z.array(z.string()), value: z.string() }),
      returns: z.array(z.string()),
      fn: ({ items, value }) => [...items, value],
    }),
  ],
})
export function openui(host, response) {
  const root = createRoot(host)
  root.render(
    h(Open, {
      library,
      response,
      isStreaming: false,
      onError: (err) => {
        if (err.length) console.error(JSON.stringify(err))
      },
    })
  )
  return () => root.unmount()
}
