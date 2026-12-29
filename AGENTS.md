# AGENTS.md

프로젝트 구조·명령어·Git 컨벤션은 [README.md](./README.md)를 참고한다.

## 기본

- 게임 로직은 `backend`에만 둔다. `frontend`는 화면 표시와 입력만 담당한다.
- 패키지는 루트에서 `npm install <pkg> -w <workspace>`로 설치하고, 자기 `package.json`에 선언한 패키지만 import한다.
- 변경 후 `npm run typecheck`와 `npm test`로 확인한다. TypeScript는 6을 유지한다 (7은 Next.js와 비호환).

## 현재 상태 (리팩터링 진행 중)

아래 규칙은 **목표 상태**다. 새 코드는 규칙을 따르되, 다음은 아직 없으니 이미 있다고 가정하지 않는다. 끝난 항목은 이 목록에서 지운다.

- 계층: `Room` 클래스와 `safe()`가 없다. `game/rules.ts`와 `ai/aiPlayer.ts`가 `io`를 받아 직접 emit하고, `game/rules.ts`와 `socket/roomHandlers.ts`는 서로 import한다.
- 소켓 규약: `room:state`가 없다. `vote:ack` 이벤트와 payload의 `roomCode`·`voterNickname`이 남아 있다.
- 기존 소켓 이벤트 변경은 프론트와 백엔드를 같은 PR에서 함께 고친다.

## 백엔드 폴더 구조

```
backend/src/
├── index.ts     # 조립만 (서버 생성, 핸들러 등록, 종료 처리)
├── http/        # REST controller, 미들웨어
├── socket/      # 소켓 controller, 연결 검사, safe()
├── game/        # 게임 규칙·상태 (Room, rules, result)
├── ai/          # AI 참가자 (LLM 호출, 프롬프트)
├── rooms/       # 방 저장소 (registry: Map 생성·조회·만료)
└── dev/         # 개발용 도구 (ENABLE_DEV_TOOLS=1일 때만 등록)
```

- 파일 이름은 camelCase (`roomRoutes.ts`), 클래스 파일만 PascalCase (`Room.ts`).
- 테스트는 대상 파일 옆에 `*.test.ts` (node:test).

## 계층: controller와 로직을 나눈다

- **controller** (`http/`, `socket/`): 신원 확인, 입력 검증, 로직 호출, 결과 응답·emit만 한다. 게임 규칙을 넣지 않는다.
- **로직** (`game/`, `ai/`, `rooms/`): 규칙, 상태 변경, 타이머를 담당한다. `socket.io`와 `express`를 import하지 않는다. 상태가 바뀌면 이벤트를 내보내고, broadcast는 controller가 한다.
- 타이머와 AI도 사람과 같은 로직 함수를 거친다 (예: AI 채팅도 `room.chat()`).
- repository 계층은 만들지 않는다. 저장은 `rooms/registry.ts`의 Map으로 충분하다.
- `await`(LLM 호출 등) 뒤에는 방이 아직 있는지, 단계가 그대로인지 다시 확인한다.

## 타입 위치

1. **네트워크를 넘는 타입** (REST 요청·응답, 소켓 payload, 에러 코드)은 `shared/src/`에 둔다. payload는 이름 붙은 타입으로 정의하고 인라인 타입을 쓰지 않는다.
2. **서버 내부 도메인 타입** (Room, Player, 게임 상태)은 해당 기능 폴더의 `types.ts`에 둔다.
3. **한 파일에서만 쓰는 타입** (요청 body, 컴포넌트 props, 화면 상태)은 그 파일 안에 둔다.

- 서버 내부 정보(투표 내역, AI 정체, token)는 shared 타입과 응답에 넣지 않는다. 결과 공개 전에는 AI 정보를 절대 보내지 않는다.

## 소켓 통신 규약

- 이벤트 이름은 `도메인:동작` (`room:getState`, `chat:send`, `vote:submit`).
- 클라이언트 요청의 성공·실패는 ack 콜백(`SocketAck<T>`)으로 응답한다. 응답용 이벤트를 따로 만들지 않는다.
- 방 상태가 바뀌면 `room:state`로 `PublicRoom` 전체를 방에 보낸다. 쌓이는 데이터(채팅 메시지)만 별도 이벤트로 보낸다.
- 보낸 사람과 방은 `socket.data`(연결 때 token으로 확인한 값)에서만 가져온다. payload에 `roomCode`, `playerId`, `sender`를 넣지 않는다.
- 모든 소켓 핸들러는 `safe()`로 감싼다. 핸들러 예외로 프로세스가 죽으면 안 된다.

## 기타

- 주석은 한국어로 쓴다.
- 로그에는 `[room]`, `[game]`, `[ai]`처럼 영역 접두어를 붙인다.
- 로직을 바꾸면 해당 테스트도 함께 고친다.
- 파일 경로는 실행 위치 기준 상대경로(`./src/...`) 대신 `import.meta.url` 기준으로 잡는다.
- 비밀 값은 `backend/.env`, `frontend/.env.local`에만 두고 커밋하지 않는다.
