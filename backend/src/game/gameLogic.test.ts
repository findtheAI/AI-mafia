import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Server } from 'socket.io';
import { CHAT_TIME, VOTE_TIME } from '@ai-mafia/shared';
import { startGameLogic, submitVote } from './gameLogic.js';
import * as store from '../rooms/roomStore.js';
import { computeResult } from '../rooms/roomResult.js';

// 방 전체 알림만 기록하는 가짜 Socket.IO 서버
const sent: { event: string; payload: any }[] = [];
const io = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) } as unknown as Server;
const noAck = () => undefined;

beforeEach(() => {
  store.resetRoomsForTest();
  sent.length = 0;
  mock.timers.enable({ apis: ['setTimeout'] });
});
afterEach(() => mock.timers.reset());

// 3명이 있는 방을 게임 중 상태로 만들고 투표 단계까지 진행한다.
function startVoting() {
  const { room, player: a } = store.createRoom();
  const b = store.joinRoom(room.code).player;
  const c = store.joinRoom(room.code).player;
  room.status = 'playing';
  room.ai = { nickname: '봇' };
  startGameLogic(io, room);
  mock.timers.tick(CHAT_TIME * 1000);
  assert.equal(room.gameState.phase, 'vote');
  return { room, a, b, c };
}

test('모두 투표하면 게임이 끝나고, 결과에 투표가 반영된다', () => {
  const { room, a, b, c } = startVoting();
  submitVote(io, room.code, a.nickname, '봇', noAck);
  submitVote(io, room.code, b.nickname, '봇', noAck);
  submitVote(io, room.code, c.nickname, a.nickname, noAck);

  assert.equal(room.status, 'ended');
  assert.deepEqual(sent.at(-1), { event: 'room:statusChanged', payload: { status: 'ended' } });
  const result = computeResult(room);
  assert.equal(result.totalVotes, 3);
  assert.equal(result.winner, 'humans');
});

test('투표 시간이 끝나면 그때까지의 투표로 게임이 끝난다', () => {
  const { room, a } = startVoting();
  submitVote(io, room.code, a.nickname, '봇', noAck);
  mock.timers.tick(VOTE_TIME * 1000);

  assert.equal(room.status, 'ended');
  assert.equal(computeResult(room).totalVotes, 1);
});

test('다시 하기 후에는 지난 게임의 타이머와 투표가 남지 않는다', () => {
  const { room, a, b, c } = startVoting();
  for (const p of [a, b, c]) submitVote(io, room.code, p.nickname, '봇', noAck); // 일찍 끝남
  store.rematchRoom(room.code, a.id);
  assert.equal(room.status, 'waiting');
  assert.deepEqual(room.gameState, { phase: 'wait', phaseEndsAt: null, votes: {} });

  mock.timers.tick(VOTE_TIME * 1000); // 지난 게임의 투표 타이머가 남아 있었다면 여기서 ended가 된다
  assert.equal(room.status, 'waiting');
});

test('AI에게 투표할 수 있고, 후보가 아닌 이름에는 투표할 수 없다', () => {
  const { room, a } = startVoting();
  const acks: { success: boolean; error?: string }[] = [];
  submitVote(io, room.code, a.nickname, '없는 사람', (r) => acks.push(r));
  submitVote(io, room.code, a.nickname, '봇', (r) => acks.push(r));
  assert.deepEqual(acks, [{ success: false, error: 'Not a candidate.' }, { success: true }]);
  assert.deepEqual(room.gameState.votes, { [a.nickname]: '봇' });
});
