import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@ai-mafia/shared';

// 소켓 하나(= 연결 하나)에 붙여두는 정보: 이 연결이 어느 방의 누구인지
export interface RoomSocketData {
  roomCode?: string;
  playerId?: number;
}

// index.ts에서 만드는 Socket.IO 서버의 타입. (기존 이벤트 + 방 이벤트)
export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  RoomSocketData
>;
