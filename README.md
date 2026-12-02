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
