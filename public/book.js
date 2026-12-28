import { createRecordPlanner } from './notebooks.js'
import { encodeLine } from './lines.js'
import { el, button } from './widgets.js'

const createPlanner = (source) => createRecordPlanner(source, { infer: true })

// A personal catalog is private to this tab. Changing the whole source is
// atomic: a syntax error cannot replace the previous, working catalog.
export function createBook({ modal, close, applied }) {
  let source = ''
  let catalog = createPlanner(source)

  function open(app = []) {
    const editor = el('textarea', 'source')
    editor.spellcheck = false
    editor.setAttribute('aria-label', '내 레시피 마크다운')
    editor.maxLength = 65536
    const action = el('div', 'row')
    const detail = el(
      'p',
      null,
      '제목에 원하는 문장을 쓰세요. 예를 들어 타이머가 있다면 “{minutes}분 회고”로 시간을 받을 수 있어요. 이 탭에서만 기억하며, 전체를 비우고 적용하면 내 레시피가 사라집니다.'
    )
    const feedback = el('p', 'recipe-error')
    feedback.setAttribute('role', 'alert')
    editor.value = source
    let alias = '내 앱',
      i = 1
    if (app.length) {
      while (catalog.aliases.includes(alias)) alias = '내 앱 ' + ++i
      const block = ['## ' + alias, '', '```daero', ...app.map(encodeLine), '```'].join('\n')
      editor.value = [source.trim(), block].filter(Boolean).join('\n\n')
    }
    editor.placeholder = '## 내 메모\n\n```daero\n["notes"]\n```'
    const submit = button(
      'enter',
      '이 탭에 적용',
      () => {
        const nextSource = editor.value.trim()
        if (nextSource.length > editor.maxLength) {
          feedback.textContent = '레시피를 65,536자 이내로 줄여 주세요.'
          return
        }
        try {
          const next = createPlanner(nextSource)
          if (nextSource && !next.aliases.length) throw new Error()
          catalog = next
          source = nextSource
        } catch (error) {
          const line = error.message.match(/at line (\d+)/)?.[1]
          feedback.textContent =
            (line ? line + '번째 줄을 확인하세요. ' : '') +
            '제목, 중복된 이름, 숫자 인자와 daero 코드 블록을 확인하세요. 이전 레시피가 유지됩니다.'
          return
        }
        close()
        applied(catalog.aliases)
      },
      'primary'
    )
    const copy = button(
      'code',
      '마크다운 복사',
      async () => {
        try {
          await navigator.clipboard.writeText(editor.value)
          copy.textContent = '복사 완료'
        } catch {
          editor.focus()
          editor.select()
          copy.textContent = '선택한 내용 복사'
        }
      },
      'secondary'
    )
    editor.oninput = () => {
      feedback.textContent = ''
      copy.textContent = '마크다운 복사'
    }
    action.append(submit, copy)
    modal('내 레시피', detail, editor, feedback, action)
    editor.focus()
    if (app.length) {
      const at = editor.value.lastIndexOf('## ' + alias) + 3
      editor.setSelectionRange(at, at + alias.length)
      editor.scrollTop = editor.scrollHeight
    }
  }

  return {
    open,
    planner: (text, base) => catalog.planner(text, base),
    interimPlanner: (text, base) => catalog.interimPlanner(text, base),
    guard: (text, next, base) => catalog.guard(text, next, base),
  }
}
