import type { App, Session, SessionOptions } from './index.js'
export interface RenderOptions {
  language?: 'en' | 'ko'
}
export interface Renderer {
  render(specs: App, committed?: App, options?: { sameTurn?: boolean }): void
  destroy(): void
}
export function createRenderer(surface: HTMLElement, options?: RenderOptions): Renderer
export function mount(
  surface: HTMLElement,
  options?: SessionOptions & RenderOptions
): {
  readonly session: Session
  destroy(): void
}
