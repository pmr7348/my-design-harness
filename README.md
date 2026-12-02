# my-design-harness 1.0v

PRD부터 SEED 기반 코드 프로토타입 · UX 검수까지 이어주는 UI/UX 디자인 하네스 (Claude Code 플러그인).

## 구성
- `my-design-harness/` — 플러그인 본체 (agents · skills · hooks · scripts · template · guides)
- `*.pptx` — 설명서 (처음 시작 가이드 · 워크플로우 · 인수인계 · FAQ)

## 시작하기
1. 이 저장소를 받습니다: `git clone https://github.com/pmr7348/my-design-harness.git`
2. 플러그인을 불러와 Claude Code를 실행합니다:
   `claude --plugin-dir "<받은 경로>/my-design-harness/my-design-harness"`
3. 자세한 사용법은 `하네스_처음시작가이드.pptx` 와 `my-design-harness/RUNBOOK.md` 를 참고하세요.

요구 사항: Node.js 20 이상

## 보안 — 토큰 · 키 다루는 법
이 저장소에는 토큰 · API 키 · 비밀번호가 들어 있지 않아요. 하네스로 만든 프로젝트를 공개할 때도 아래를 지켜 주세요.

1. **코드에 직접 쓰지 않기** — 토큰은 `.env` 파일에만 두고, 코드는 `import.meta.env.VITE_xxx` 처럼 읽어요.
2. **`.env` 는 깃에 올리지 않기** — 하네스가 만드는 `.gitignore` 에 이미 들어 있어요. 대신 값이 빈 `.env.example` 만 올려 어떤 키가 필요한지 알려요.
   ```
   # .env.example
   VITE_API_BASE_URL=
   VITE_MAP_API_KEY=
   ```
3. **배포는 GitHub Secrets** — 저장소 Settings → Secrets and variables → Actions 에 값을 넣고, GitHub Actions 에서 `${{ secrets.MAP_API_KEY }}` 로 꺼내 써요.
4. **AI 에게 실제 값 주지 않기** — Claude 에게는 "자리(변수 이름)만 만들어 줘" 라고 하고, 실제 값은 직접 `.env` 나 Secrets 에 넣어요.
5. **프론트엔드 키는 공개된다고 생각하기** — `VITE_` 로 시작하는 값은 빌드된 화면 코드에 그대로 들어가요. 백엔드 비밀 키는 프론트에 두지 말고 서버 쪽에서만 써요.
6. **실수로 올렸다면** — 커밋을 지우는 것보다 **그 토큰을 먼저 폐기 · 재발급**하는 게 우선이에요. 한 번 공개된 값은 이미 복사됐다고 봐야 해요.
