# Daero on GitHub Pages

[Playground](https://goonbamm.github.io/realtime-genapp/) · [How it was built](https://goonbamm.github.io/realtime-genapp/#process) · [Glassware app](https://goonbamm.github.io/realtime-genapp/#glass) · [Speech replay](https://goonbamm.github.io/realtime-genapp/#listen) · [한국어](#한국어)

GitHub Pages serves a self-contained `index.html` from the root of `gh-pages`. The [build](../scripts/build.js) bundles the planner, styles, renderer, icon, example data and audio. The same bytes ship as `Daero.html` inside [Daero.zip](../demo/Daero.zip?raw=true). There are no server routes or API keys in the deployment. Microphone support depends on the browser and its speech provider. [Security](../SECURITY.md)

## Build and verify

Use Node.js 22 or newer and npm. Set `CHROMIUM_PATH` to use an existing Chromium installation, or install it with `npx playwright install chromium` after `npm ci`.

```sh
npm ci
npm run build
node tests/process-browser.js
node tests/design-browser.js
```

The [walkthrough test](../tests/process-browser.js) checks both the development server and the offline document under a repository subpath. The [layout test](../tests/design-browser.js) exercises every example at five widths.

## Publish an update

Keep the source checkout on `main`. To track an existing deployment, run these commands once in a fresh clone.

```sh
git fetch origin gh-pages
git worktree add --track -b gh-pages ../daero-pages origin/gh-pages
```

For a fork with no Pages branch, use `git worktree add --orphan -b gh-pages ../daero-pages` instead with a recent Git version. In the repository’s **Settings → Pages**, use **Deploy from a branch**, **gh-pages**, **/ (root)** after the first push.

After checking the build, publish just the entry point and license alongside an empty `.nojekyll` file. Keep credentials and server code out of this worktree.

```sh
cp dist/index.html LICENSE ../daero-pages/
touch ../daero-pages/.nojekyll
git -C ../daero-pages add index.html LICENSE .nojekyll
git -C ../daero-pages commit -m "Publish Daero from $(git rev-parse --short HEAD)"
git -C ../daero-pages push -u origin gh-pages
```

Wait for **pages build and deployment** to succeed. Verify the deployed bytes with your own Pages URL, then check the links above. A push to `main` alone leaves the live site unchanged.

```sh
curl -fsSL https://goonbamm.github.io/realtime-genapp/ -o dist/deployed.html
cmp dist/index.html dist/deployed.html
```

## 한국어

[웹 데모](https://goonbamm.github.io/realtime-genapp/)는 `gh-pages` 브랜치 루트의 `index.html` 한 파일로 동작합니다. [오프라인 ZIP](../demo/Daero.zip?raw=true)의 HTML과 내용이 같습니다. [생성 과정](https://goonbamm.github.io/realtime-genapp/#process)과 [유리 공예 실행 화면](https://goonbamm.github.io/realtime-genapp/#glass)을 각각 열 수 있습니다.

위 명령으로 빌드와 브라우저 검사를 마친 뒤 전용 작업 폴더에 `index.html`, `LICENSE`, `.nojekyll`만 올리세요. 처음 설정할 때는 **Settings → Pages**에서 **Deploy from a branch**와 **gh-pages / (root)**를 선택합니다. `main`만 바꾸면 사이트는 이전 버전을 유지합니다. 배포 작업이 끝나면 실제 주소에서 HTML을 받아 `cmp`로 비교하세요.
