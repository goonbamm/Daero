// Live recognition is opt-in. No remote fallback or language pack install.
// An epoch also invalidates async capability queries after a text edit.
export function microphone(design, show, begin) {
  const button = document.getElementById('mic')
  const status = document.getElementById('speech-status')
  const local =
    document.documentElement.hasAttribute('data-loopback') && location.hostname === '127.0.0.1'
  let session,
    epoch = 0
  function clear(text = '') {
    epoch++
    session = null
    button.setAttribute('aria-pressed', 'false')
    button.querySelector('span').textContent = '말하기'
    status.textContent = text
  }
  function cancel(text = '') {
    const running = session
    clear(typeof text === 'string' ? text : '')
    running?.abort()
  }
  button.onclick = async () => {
    if (session) {
      if (session.ready === false) cancel()
      else session.stop()
      return
    }
    const request = ++epoch
    const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition
    let rec
    try {
      if (local) rec = new window.GenletLocalSpeech()
      else {
        const available =
          Recognizer?.available &&
          'processLocally' in Recognizer.prototype &&
          (await Recognizer.available({ langs: ['ko-KR'], processLocally: true })) === 'available'
        if (epoch !== request) return
        if (!available) return clear('기기 내 한국어 인식을 사용할 수 없어 글로 입력해야 합니다.')
        rec = new Recognizer()
        rec.processLocally = true
      }
      rec.lang = 'ko-KR'
      rec.interimResults = true
      rec.continuous = false
      const candidate = (s) => design(s?.trim())
      rec.tail = rec.suggest = (draft, prior) => {
        const app = candidate(draft)
        return !!app && app.penalty < 2 && draft.length >= prior.length - 1
      }
      rec.review = (before, after) => {
        const alternative = candidate(after)
        if (!alternative) return false
        const first = candidate(before)
        return !first || alternative.penalty + 1 < first.penalty
      }
      rec.accept = (s) => candidate(s)?.penalty < 2
      session = rec
      status.textContent = '준비 중'
      button.setAttribute('aria-pressed', 'true')
      button.querySelector('span').textContent = '끝내기'
      rec.onstart = () => {
        if (session === rec) {
          begin()
          status.textContent = '듣고 있어요'
        }
      }
      rec.onresult = (e) => {
        if (session !== rec) return
        const text = Array.from(e.results, (r) => r[0].transcript)
          .join(' ')
          .trim()
        if (text) show(text)
      }
      rec.onend = () => {
        if (session === rec) clear('인식한 내용을 확인하세요.')
      }
      rec.onerror = (e) => {
        if (session === rec)
          cancel(
            e.error === 'not-allowed'
              ? '마이크 권한을 확인하세요.'
              : '음성을 인식하지 못했습니다. 다시 말하거나 글로 입력하세요.'
          )
      }
      await rec.start()
    } catch {
      if (epoch === request) cancel('이 기기에서 한국어 인식을 시작할 수 없습니다.')
    }
  }
  return { cancel }
}
