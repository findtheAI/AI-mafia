import type { GameState, RoomStatus } from '@ai-mafia/shared';

export interface Player {
  id: number; // 방 안에서 1, 2, 3... 순서로 붙는 번호. 화면에서 "나"를 찾는 데만 쓴다. (추측 가능하므로 본인 확인용 아님)
  token: string; // 본인 확인용 비밀 값. REST 응답으로 본인에게만 주고, 방 정보(toPublicRoom)에는 절대 넣지 않는다.
  nickname: string;
  isHost: boolean;
  joinedAt: number;
  connections: number; // 지금 열려 있는 소켓 연결 수 (탭을 여러 개 열 수 있다)
  lastSeenAt: number; // 마지막으로 연결되거나 끊긴 시각
  announced: boolean; // room:playerJoined를 이미 보냈는지 (화면을 옮기며 재연결해도 알림이 겹치지 않게)
}

// AI는 players에 들어가지 않는다. (게임 시작 때 합류하고, 결과 공개 전에는 화면에 보내지 않는다)
export interface AiPlayer {
  nickname: string;
}

// 방 상태: waiting(대기실) -> playing(채팅·투표 진행) -> ended(결과 공개)
// 상태가 바뀌면 소켓으로 room:statusChanged를 보내서 화면을 옮기게 한다. (socket/roomHandlers.ts의 announceStatus)
export interface Room {
  code: string;
  status: RoomStatus;
  players: Player[];
  nextPlayerId: number;
  // 아래 두 값은 채팅/투표 담당 코드가 채운다. 결과 API는 이 값을 읽어서 계산만 한다.
  ai: AiPlayer | null;
  votes: Record<string, string>; // 투표한 닉네임 -> 투표 받은 닉네임
  chat: { sender: string; message: string }[]; // 이번 판 채팅 기록 (AI가 읽는다)
  aiCalls: number; // 이번 판에 LLM을 부른 횟수 (비용 제한)
  createdAt: number;
  lastActiveAt: number;
  theme: string;
  gameState: GameState;
}
