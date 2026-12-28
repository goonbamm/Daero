"""Only run AFTER the candidate freeze. No repository examples in context."""
import sys, json
from llama_cpp import Llama
model=Llama(model_path=sys.argv[1],n_ctx=2048,n_threads=4,verbose=False)
prompt="""한국어를 쓰는 서로 다른 여섯 사람이 휴대폰에서 바로 쓰고 싶은 작은 앱을 하나씩 부탁한다고 상상해. 각자 자기 상황과 하고 싶은 일만 일상 말투로 한두 문장에 담아. 분야와 목적, 말투가 서로 겹치지 않게 해. 앱 화면이나 구현 방법을 지시하지 마. 외부 서비스 연결 없이 사용자가 직접 값을 넣고 한 자리에서 쓸 수 있는 요청이어야 해. 번호, 설명, 제목 없이 요청 여섯 개를 한 줄에 하나씩 출력해."""
with open(sys.argv[2],'x') as f:
    for seed in [61,377,932,1501]:
        s=model.create_chat_completion(messages=[dict(role='user',content=prompt)],temperature=0.95,top_p=0.95,seed=seed,max_tokens=650)['choices'][0]['message']['content']
        print(json.dumps(dict(seed=seed,text=s),ensure_ascii=False),file=f,flush=True)
