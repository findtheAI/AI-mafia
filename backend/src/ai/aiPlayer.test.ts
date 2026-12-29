import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_AI_CALLS, buildTranscript, canSpeak, parseReply, typingDelay } from './aiPlayer.js';
import { createRoom } from '../rooms/roomStore.js';

test('PASS나 빈 답이면 말하지 않는다', () => {
  assert.equal(parseReply('PASS', '봇'), null);
  assert.equal(parseReply('봇: Pass.', '봇'), null);
  assert.equal(parseReply('  \n', '봇'), null);
});

test('모델이 닉네임을 붙여 답하면 떼어낸다', () => {
  assert.equal(parseReply('봇: ㅋㅋ 그거 나도 봄', '봇'), 'ㅋㅋ 그거 나도 봄');
  assert.equal(parseReply(' 아 진짜? ', '봇'), '아 진짜?');
  assert.equal(parseReply('너: 몰라\nㅋㅋ', '봇'), '몰라 ㅋㅋ');
});

test('채팅 기록은 최근 40개만 보낸다', () => {
  const { room } = createRoom();
  room.ai = { nickname: '봇' };
  for (let i = 0; i < 50; i++) room.chat.push({ sender: 'a', message: `m${i}` });
  const transcript = buildTranscript(room);
  assert.equal(transcript.includes('a: m9\n'), false);
  assert.equal(transcript.includes('a: m10\n'), true);
  assert.equal(transcript.includes('a: m49\n'), true);
});

test('AI는 채팅 단계에서만, 한 판의 호출 한도 안에서만 말한다', () => {
  const { room } = createRoom();
  assert.equal(canSpeak(room), false); // 게임 시작 전
  room.ai = { nickname: '봇' };
  room.status = 'playing';
  room.gameState.phase = 'chat';
  assert.equal(canSpeak(room), true);
  room.aiCalls = MAX_AI_CALLS;
  assert.equal(canSpeak(room), false);
  room.aiCalls = 0;
  room.gameState.phase = 'vote';
  assert.equal(canSpeak(room), false);
});

test('타이핑 시간은 흔들리되 8초를 넘지 않는다', () => {
  assert.ok(typingDelay(10, 0) < typingDelay(10, 1));
  assert.equal(typingDelay(200, 1), 8000);
});
