# Handy Writer

**긴 글을 쓰는 사람을 위한 로컬 우선 글쓰기 앱.** 글은 내가 고른 폴더의 마크다운(`.md`) 파일로 저장돼서 Obsidian, git과 그대로 같이 쓸 수 있어요. AI는 선택이에요.

[English](README.md) · [소개 페이지](https://handywriter.handykang.com/) · [다운로드](https://github.com/gyeongseokKang/handy-writer/releases/latest) · [기능 레퍼런스](docs/reference.md)

<p align="center"><img src="src/renderer/src/shared/assets/help/overview.webp" alt="Handy Writer 화면: 폴더 트리, 탭, 속성, 본문, 오른쪽 연결 패널" /></p>

## 왜 만들었나

- **파일은 내 것.** 글은 폴더 안의 `.md` 파일이에요. 손대지 않은 부분은 원문 그대로 저장해서 git 변경 기록이 깔끔해요.
- **긴 글을 위한 도구.** 폴더를 장으로 묶는 원고, A4 쪽 수와 쪽 나눔, 오늘 쓴 양과 연속 기록, 글자·원고지 목표 분량.
- **되돌릴 수 있게.** git 커밋마다 버전을 카드로 넘겨 보고, 저장 실패나 바깥 변경 충돌에서도 글을 지켜요.
- **AI는 원할 때만.** 내 Claude Code 로그인, Anthropic API 키, Ollama 같은 OpenAI 호환 로컬 모델 중에서 골라요. 내가 누를 때만 움직여요.

## 기능

- **글쓰기**: 슬래시 메뉴, 콜아웃, 표, 문법 색이 있는 코드블록, 각주, 찾기·바꾸기, 분할 화면, 탭, 목차, 집중 모드, 타자기 스크롤, 소리 내어 읽기.
- **연결**: `[[위키링크]]`, 백링크, 태그와 태그 추천, 그래프, 다른 글 끼워 넣기(`![[글#소제목]]`).
- **이미지**: 삽입, 자르기, 나란히 놓기, 글의 첨부를 zip으로 받기.
- **내보내기**: 마크다운, HTML, PDF, Word(.docx), 서식 있는 복사. 종이·글자 크기·여백·쪽 번호를 골라요.
- **템플릿**: 자주 쓰는 블록을 한 번 정의해 슬래시 메뉴나 AI 탭에서 불러요.
- **화면 언어**: 한국어 · English · 日本語 · 简体中文.
- **한국어 글쓰기 도구**(화면 언어가 한국어일 때만 보여요): 맞춤법, 문장 다듬기, 표기 통일, 원고지 매수.

모든 기능과 단축키, 동작 방식은 [기능 레퍼런스](docs/reference.md)에 있어요.

## 설치

[Releases](https://github.com/gyeongseokKang/handy-writer/releases/latest)에서 맥(Apple Silicon)용 설치 파일을 받아요. 설치한 뒤에는 앱이 알아서 업데이트해요.

공증이 없는 앱이라 '손상되었기 때문에 열 수 없습니다'가 뜨면 `/Applications`로 옮긴 뒤 터미널에서 실행해요.

```bash
xattr -cr "/Applications/Handy Writer.app"
```

Windows·Linux 빌드 설정(`pnpm build:win`, `pnpm build:linux`)은 있지만 아직 배포·검증하지 않았어요. 써 보고 싶다면 소스에서 빌드하세요.

## AI 연결

AI 탭의 **AI 연결**에서 골라요.

| 연결 | 필요한 것 | 비고 |
| --- | --- | --- |
| Claude Code (내 컴퓨터) | 로그인된 `claude` CLI | 기본값. 웹 검색·프로젝트 폴더 읽기 가능 |
| Anthropic API 키 | API 키 | 사용한 만큼 과금 |
| OpenAI 호환 | 서버 주소, 모델 이름, 키(선택) | Ollama·LM Studio·OpenAI. 로컬 모델이면 글이 내 컴퓨터 밖으로 나가지 않아요 |

API 키는 운영체제 키체인(Electron `safeStorage`)으로 암호화해 글 폴더 밖에 저장하고, 화면으로 돌려보내지 않아요.

## 개발

```bash
pnpm install
pnpm dev          # 앱 실행
pnpm typecheck    # 타입 검사
pnpm test         # 단위 테스트
pnpm build        # 프로덕션 빌드
```

Node 22와 pnpm이 필요해요. E2E 테스트는 Playwright로 진짜 앱을 띄워요(`pnpm test:e2e:*`, 리눅스에서는 `xvfb-run -a`로 실행). 구조·스크립트·번역·릴리스 방법은 [레퍼런스](docs/reference.md#개발)에 있어요.

## 기여

제가 매일 쓰는 도구라서 쓰면서 계속 고치고 있어요. 이슈와 PR은 환영하지만 답이 늦을 수 있어요. 테스트가 있는 작고 집중된 변경이 가장 받아들이기 쉬워요.

## 라이선스

[MIT](LICENSE)
