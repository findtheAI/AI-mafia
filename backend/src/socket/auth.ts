import { RoomError } from '../errors.js';
import { resolveMember } from '../rooms/registry.js';
import type { AppServer } from './types.js';

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

export function registerRoomAuth(io: AppServer): void {
  // 연결 검사: ?roomCode=...&token=... 가 이 방의 참가자인지 확인한다.
  // 실패하면 클라이언트는 connect_error를 받고, error.message가 에러 코드(ROOM_NOT_FOUND 등)다.
  // roomCode 없이 연결하는 소켓(연결 상태 확인용 ping 등)은 방과 무관하므로 그대로 통과시킨다.
  io.use((socket, next) => {
    try {
      const query = socket.handshake.query;
      if (first(query.roomCode) === undefined) {
        next();
        return;
      }
      const { room, player } = resolveMember(first(query.roomCode), first(query.token));
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;
      next();
    } catch (error) {
      next(new Error(error instanceof RoomError ? error.code : 'INTERNAL'));
    }
  });
}
