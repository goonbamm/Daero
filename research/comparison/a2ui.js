import { A2uiSurface } from '@a2ui/lit'
import { createFunctionImplementation, MessageProcessor } from '@a2ui/web_core'
import { basicCatalog, DynamicStringSchema } from '@a2ui/web_core/v1_0'
import { z } from 'zod/v3'

import { operations } from './operators.js'

const catalog = basicCatalog.derive({
  catalogId: 'https://example.org/math.json',
  functions: Object.entries(operations).map(([name, fn]) =>
    createFunctionImplementation(
      {
        name,
        returnType: 'string',
        schema: z.object({ x: DynamicStringSchema, y: DynamicStringSchema }),
      },
      ({ x, y }) => String(fn(Number(x), Number(y)))
    )
  ),
})
const path = (name) => ({ '@path': name })
const field = (id, label, variant = 'number') => ({
  id,
  component: 'TextField',
  label,
  variant,
  value: path('/' + id),
})
const text = (id, text) => ({ id, component: 'Text', variant: 'caption', text })
const button = (id, label, name, context) => [
  { id, component: 'Button', child: id + 'Label', action: { event: { name, context } } },
  text(id + 'Label', label),
]
function wire(dataModel, children, ...parts) {
  return JSON.stringify({
    version: '1.0',
    createSurface: {
      surfaceId: 'main',
      catalogId: catalog.id,
      dataModel,
      components: [{ id: 'root', component: 'Column', children }, ...parts],
    },
  })
}
export const specs = {
  product: wire(
    { q: '2', p: '1000' },
    ['q', 'p', 'label', 'result'],
    field('q', '수량'),
    field('p', '단가'),
    text('label', '합계'),
    text('result', { '@call': 'mul', args: { x: path('/q'), y: path('/p') } })
  ),
  counter: wire(
    { n: '0' },
    ['plus', 'minus', 'label', 'result'],
    ...button('plus', '더하기', 'add', { by: 1 }),
    ...button('minus', '빼기', 'add', { by: -1 }),
    text('label', '개수'),
    text('result', path('/n'))
  ),
  roster: wire(
    { input: '', items: [] },
    ['input', 'save', 'items'],
    field('input', '이름', 'shortText'),
    ...button('save', '등록', 'append', { value: path('/input') }),
    { id: 'items', component: 'List', children: { path: '/items', componentId: 'item' } },
    text('item', path('value'))
  ),
}
export function mount(root, spec) {
  const processor = new MessageProcessor([catalog])
  processor.processMessages([JSON.parse(spec)])
  const surface = processor.model.getSurface('main')
  const dm = surface.dataModel
  surface.onAction.subscribe(({ name, context }) => {
    if (name === 'add') dm.set('/n', String(Number(dm.get('/n')) + context.by))
    if (name === 'append' && context.value) {
      dm.set('/items', [...dm.get('/items'), { value: context.value }])
      dm.set('/input', '')
    }
  })
  const view = new A2uiSurface()
  view.surface = surface
  root.replaceChildren(view)
  return () => {
    view.remove()
    processor.dispose()
  }
}
