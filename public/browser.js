import { createRenderer } from './widgets.js'
import { createSession } from './session.js'
export { createRenderer }

export function mount(surface, options = {}) {
  let view
  const session = createSession({
    ...options,
    onChange(event) {
      if (!view) return
      if (event.changed || event.phase === 'committed') view.render(event.visible, event.committed)
      options.onChange?.(event)
    },
  })
  view = createRenderer(surface, options)
  view.render(session.state.visible)
  return {
    session,
    destroy() {
      view?.destroy()
      view = null
      session.cancel()
    },
  }
}
