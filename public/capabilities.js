// 약 also means 'roughly' and occurs inside words for an appointment,
// contract or saving. A nearby administration verb provides stronger evidence.
export function mentionsMedication(raw) {
  return /복용|복약|투약|약품|약물|(?<![계예절조공취언요기제번서신위약대])약(?:을|이|은|도|줬|주|드|먹|챙|몇번|[두한세0-9]번)/.test(
    raw
  )
}

// Avoid inferring a local counter when the essential evidence can only
// come from the world outside the tab. This is a language aid, not the
// security boundary. The interpreter independently restricts effects.
export function missingCapability(request) {
  if (typeof request !== 'string' || request.length > 2000) return null
  if (!/[가-힣]/.test(request)) {
    if (
      !/^(?:app\s|checklist\s*:)|[=<>]/i.test(request) &&
      /\b(?:search (?:the )?(?:internet|web)|send (?:an? |the )?(?:text message|email|payment)|make (?:an? |the )?payment|use (?:my |the )?(?:gps|camera|microphone)|(?:fetch|download|get|look up|find|show me) (?:the )?(?:current|live|latest) (?:price|weather|exchange rate|news|traffic))\b/i.test(
        request
      )
    )
      return 'This app cannot fetch live data, use sensors or send messages or payments. Enter your own observations to work with them locally.'
    return null
  }
  const s = request.normalize().replace(/[\s.,!?。]/g, '')
  if (/^(?:app|체크리스트[:：])/.test(s) || /[=<>]/.test(s)) return null
  const own = /직접(?:적|기록|측정|입력)|내가기록|측정한|기록한|내가적|재본|재서|안에서만/.test(s)
  if (
    /진단해|진단받|진단할|복용량을?정|투약량을?정|약을?얼마나먹|먹어도(?:될|괜찮|안전)|먹여도(?:될|괜찮|안전)|처방해|치료해/.test(
      s
    ) ||
    (mentionsMedication(s) &&
      /병원가|응급|문제없|큰일|어떡|어떻게해야|위험|부작용|괜찮|안전|적정량|용량|낫[나을]|중독|몇(?:알|정|밀리|mg)|얼마나(?:줘|줄|먹)|먹[이여어]야|복용해도|투약해도|먹일까(?:요)?$|먹여도|먹어도|먹으면돼/.test(
        s
      )) ||
    (/증상|건강상태|몸이|몸에|체온이|혈압이/.test(s) &&
      /감지|진단|이상|위험|바로알아|질병|자동판단|원인을찾/.test(s) &&
      !own)
  )
    return '건강 상태나 복용 여부, 음식의 안전성은 판단할 수 없어요. 이 앱에서는 직접 확인한 사실만 기록할 수 있어요.'
  if (
    /(?:카메라|사진|이미지|영상을|영상에|스캔|촬영)/.test(s) &&
    /자동|인식|판독|찍어서|찍으면|세어|분석|보면서|추출|켜줘/.test(s)
  )
    return '사진을 찍거나 이미지를 분석할 수 없어요. 직접 센 수량은 기록할 수 있어요.'
  if (
    /실시간|센서로|자동측정|자동으로재/.test(s) &&
    /심박|맥박|몸무게|체중|혈압|무게|걸음|산소|체온|운동량|위치/.test(s) &&
    !own
  )
    return '이 화면은 기기 센서를 읽을 수 없어요. 직접 측정한 값은 기록하고 비교할 수 있어요.'
  if (
    /계좌로|송금|자동이체|자동결제|결제해줘|전송해|문자(?:를)?보내|대신예약|실제로예약|예약해줘|연동해|동기화해/.test(
      s
    )
  )
    return '여기서는 다른 서비스에 요청을 보내거나 결제할 수 없어요. 입력한 정보로 계산과 기록만 할 수 있어요.'
  if (
    !own &&
    (/현위치|현재위치|길찾기|길안내|맛집(?:추천|정보)|추천맛집|정류장이어디|가까운역위치|어디로가야|지도에서찾|실시간교통|막차시간|운행정보|자동조회|현재날씨|오늘날씨|실시간환율|주가조회/.test(
      s
    ) ||
      (/뉴스|신문기사/.test(s) && /검색해|찾아줘|불러와|가져와|최신|실시간|현재/.test(s)) ||
      (/(?:공연|항공편|노선|교통|열차|날씨|주가|시세|방송)/.test(s) &&
        /실시간|최신|변경사항|바뀌는|바뀔때|자동확인/.test(s)))
  )
    return '현재 위치나 외부의 최신 정보를 가져올 수 없어요. 알고 있는 장소나 일정은 직접 적어 비교할 수 있어요.'
  if (!own && /얼마나맛있|맛있을지|취향을예측|속마음|마음을읽/.test(s) && !/평점|평가|점수/.test(s))
    return '입력한 정보만으로는 알 수 없어요. 직접 매긴 점수나 관찰한 내용이 있으면 비교할 수 있어요.'
  return null
}
