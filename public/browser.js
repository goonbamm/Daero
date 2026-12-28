import { createRenderer } from './widgets.js'
import { createSession } from './session.js'
export { createRenderer }

export function mount(surface, options = {}) {
  let view, preview
  const session = createSession({
    ...options,
    onChange(event) {
      if (!view) return
      const sameTurn =
        !!event.design &&
        preview === event.id &&
        (event.phase === 'preview' || event.phase === 'committed')
      if (
        event.changed ||
        (event.design?.isolated && event.phase === 'preview') ||
        event.phase === 'committed' ||
        event.phase === 'cancelled' ||
        event.phase === 'unrecognized'
      )
        view.render(event.visible, event.committed, { sameTurn, turn: event })
      preview = event.design && event.phase === 'preview' ? event.id : null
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
