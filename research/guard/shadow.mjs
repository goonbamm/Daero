// Read-only integration for callers who cannot risk a changed first proposal.
// No patching, proxying, caching or extra model call on the commit path.
// Run audit(text) on demand in a separate worker after committing the app.
import { createParallel } from '../parallel/planner.mjs'

export function shadow(planner = createParallel()) {
  return {
    planner,
    async audit(text) {
      const { createGuard } = await import('./planner.mjs')
      const { contract, checks, path, specs } = createGuard().inspect(text)
      const status = ['B', 'repair'].includes(path)
        ? 'structural-match'
        : path === 'unverified'
          ? 'rejected'
          : 'outside-scope'
      return { contract, checks, path, status, proposed: specs }
    },
  }
}
