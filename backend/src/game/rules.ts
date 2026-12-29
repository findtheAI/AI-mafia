import type { Server } from 'socket.io';
import { CHAT_TIME, VOTE_TIME } from '@ai-mafia/shared';
import type { ClientToServerEvents, ServerToClientEvents } from '@ai-mafia/shared';
import { getRoom, voteCandidates } from '../rooms/registry.js';
import { announceStatus } from '../socket/roomHandlers.js';
import type { Room } from './types.js';

const allTimers = new Map<string, ReturnType<typeof setTimeout>>();

function deleteRoomTimer(
    roomCode: string
){
    const timer = allTimers.get(roomCode);
    if (timer === undefined) {
        return false;
    }

    clearTimeout(timer);
    return allTimers.delete(roomCode);
}

// 게임 종료: 결과 계산(computeResult)은 room.votes를 읽으므로 투표를 옮기고 모두에게 알린다.
// 남은 타이머도 지워서, 다시 하기 후 새 게임이 이전 게임의 타이머로 끝나지 않게 한다.
function finishGame(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    room: Room,
){
    deleteRoomTimer(room.code);
    if (room.status === 'ended') return; // 이미 끝났으면 송출 안함
    room.votes = { ...room.gameState.votes };
    room.status = 'ended';
    announceStatus(io, room);
}

function startVoteTimer(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    room: Room,
){
    const timer = setTimeout(() => finishGame(io, room), VOTE_TIME * 1000);
    allTimers.set(room.code, timer)
}

export function submitVote(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    roomCode: string,
    voterNickname: string,
    targetNickname: string,
    sendAck: (data: {success: boolean; error?: string}) => void, // 추가함
){
    const room = getRoom(roomCode);
    if (!room) {
        sendAck({
            success: false,
            error: 'Room does not exist'
        });
        return;
    }
    // 투표 단계인지 확인
    if (room.gameState.phase !== 'vote') {
        sendAck({
            success: false,
            error: 'Voting is not available'
        });
        return;
    }
    // 투표 시간 지났는지 확인
    if (room.gameState.phase != 'vote') {
        //finishVoting(io, data.roomCode);
        sendAck({
            success: false,
            error: 'Voting time has ended.'
        });
        return;
    }
    // 자기 자신에게 투표했는지 확인
    if (voterNickname === targetNickname) {
        sendAck({
            success: false,
            error: 'Cannot vote yourself.'
        });
        return;
    }
    // 후보(사람 + AI)에게만 투표할 수 있다
    if (!voteCandidates(room).includes(targetNickname)) {
        sendAck({
            success: false,
            error: 'Not a candidate.'
        });
        return;
    }
    // 이미 투표했는지 확인
    if (room.gameState.votes[voterNickname] !== undefined) {
        sendAck({
            success: false,
            error: 'You already voted.'
        });
        return;
    }
    // 누가 누구에게 투표했는지 저장
    room.gameState.votes[voterNickname] = targetNickname;
    sendAck({
        success: true
    });
    console.log(`Player ${voterNickname} voted for ${targetNickname}`);
    // 모든 플레이어가 투표했는지 확인
    const totalVotes = Object.keys(room.gameState.votes).length;
    
    if(totalVotes === room.players.length) {
        finishGame(io, room);
    }
}

export function startGameLogic(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    room: Room,
) {
    room.gameState.phase = 'chat';
    room.gameState.phaseEndsAt = Date.now() + CHAT_TIME * 1000;
    io.to(room.code).emit('game:phaseChanged', { phase: 'chat', phaseEndsAt: room.gameState.phaseEndsAt});
    const timer = setTimeout(() => {
        room.gameState.phase = 'vote';
        room.gameState.phaseEndsAt = Date.now() + VOTE_TIME * 1000;
        io.to(room.code).emit('game:phaseChanged', { phase: 'vote', phaseEndsAt: room.gameState.phaseEndsAt});
        startVoteTimer(io, room);
    }, CHAT_TIME * 1000);
    allTimers.set(room.code, timer);
}
