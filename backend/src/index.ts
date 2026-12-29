import { createServer } from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import type {ClientToServerEvents, ServerToClientEvents} from '@ai-mafia/shared';
import { pickProvider } from './ai/aiPlayer.js';
import { setupRooms } from './http/setup.js';
import { registerRoomSocket } from './socket/roomHandlers.js';
import type { RoomSocketData } from './socket/types.js';

// backend/.env를 읽는다 (없으면 기본값 사용). 실행 위치와 무관하게 이 파일 기준 경로로 찾는다.
try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {
  // .env 없음
}

const ai = pickProvider();
if (ai) {
  console.log(`[ai] ${ai.model} 사용 (${ai.keyName})`);
} else {
  console.warn('[ai] 쓸 수 있는 API 키가 없어서 AI가 채팅하지 않습니다. backend/.env의 키와 AI_MODEL을 확인하세요.');
}

const PORT = Number(process.env.PORT ?? 8000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:3000';

const app = express();
setupRooms(app, { clientOrigin: CLIENT_ORIGIN }); // 방 생성 / 입장 REST API

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const httpServer = createServer(app);

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  RoomSocketData
>(httpServer, {
  cors: { origin: CLIENT_ORIGIN },
});

// 방 입장 검사, 방 안의 소식(room:*), 결과 조회(result:get)를 소켓에 연결한다.
// connection 핸들러는 여러 개를 등록할 수 있어서, 아래의 기존 hello/ping이나 이후 채팅 핸들러도 그대로 동작한다.
// (roomCode 없이 연결해도 되지만, roomCode를 보냈는데 참가자가 아니면 연결이 거절된다)
registerRoomSocket(io);

io.on('connection', (socket) => {
  console.log(`[socket] connected: ${socket.id}`);
  
  socket.on('disconnect', () => {
    console.log(`[socket] disconnected: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
