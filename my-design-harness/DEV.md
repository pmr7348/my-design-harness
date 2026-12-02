# 개발 중 로컬 연결

출처: Claude Code 공식 문서 — Create a plugin › Develop without a marketplace
(https://code.claude.com/docs/en/plugins/create)

## 연결 (설치 없이, 세션 한정)

테스트할 프로젝트 폴더에서 플러그인 루트 경로를 넘겨 실행한다.

```bash
claude --plugin-dir "C:/Users/user/Downloads/하네스구축 실험/my-design-harness"
```

- settings 에 아무것도 기록하지 않는다. 그 세션에서만 로드된다.
- 스킬 호출 이름: `/my-design-harness:status`

## 수정 반영 (재설치 없음)

세션 안에서 플러그인 파일을 고친 뒤:

```text
/reload-plugins
```

`Reloaded:` 줄이 나오면 반영된 것. 세션을 다시 열 필요 없다.

## 점검

```bash
claude plugin validate "C:/Users/user/Downloads/하네스구축 실험/my-design-harness"
claude --plugin-dir "C:/Users/user/Downloads/하네스구축 실험/my-design-harness" plugin list
```

- validate: manifest 와 모든 SKILL.md frontmatter 검사, `✔ Validation passed` 면 통과
- 세션 안 `/plugin` → Installed 탭(구성요소) · Errors 탭(로드 실패 원인)

## 주의

- `.claude-plugin/` 안에는 `plugin.json` 만 둔다. skills/ agents/ 등은 플러그인 루트에.
- `--plugin-dir` 은 플러그인 루트(`.claude-plugin/` 이 있는 폴더)를 가리켜야 한다.
