'use client';

// frontend/app/room/[code]/page.tsx
// Waiting room + chat. The server's room status decides which screen is shown.

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { MAX_CHAT_LENGTH } from '@ai-mafia/shared';
import type { GamePhase, PublicPlayer, PublicRoom, RoomStatus, ServerToClientEvents } from '@ai-mafia/shared';
import { describeCode } from '@/lib/api';
import { HOME_PATH, pathForStatus } from '@/lib/routes';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import type { Session } from '@/lib/session';
import { connectRoomSocket, disconnectRoomSocket } from '@/lib/socket';

type ChatMessage = Parameters<ServerToClientEvents['chat:receive']>[0];

const box = { border: '1px solid rgba(128,128,128,.4)', borderRadius: 8, padding: 12 };

export default function WaitPage() {
  const { code: rawCode } = useParams<{ code: string }>();
  const code = String(rawCode ?? '').toUpperCase();
  const router = useRouter();

  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [socket, setSocket] = useState<ReturnType<typeof connectRoomSocket> | null>(null);
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  //추가됨
  const [phase, setPhase] = useState<GamePhase | null>(null); 
  const [selectedNickname, setSelectedNickname] = useState<string | null>(null);
  const [voted, setVoted] = useState(false);

  const [phaseEndsAt, setPhaseEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  //

  const [unstable, setUnstable] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {setNow(Date.now());}, 250);
    return() => clearInterval(timer);
  }, []);

  useEffect(() => {
    const session = loadSession(code);
    // Opened without joining first (for example from an invite link): go join on the main page.
    if (!session || session.roomCode !== code) {
      router.replace(`/?code=${code}`);
      return;
    }
    sessionRef.current = session;

    const s = connectRoomSocket(session);

    // Apply a full room snapshot from the server.
    const applyRoom = (next: PublicRoom) => {
      const me = next.players.find((p) => p.id === session.playerId);
      if (!me) {
        // We are no longer in this room.
        clearSession(code);
        router.replace(HOME_PATH);
        return;
      }
      if (me.nickname !== sessionRef.current?.nickname) {
        const updated = { ...session, nickname: me.nickname };
        sessionRef.current = updated;
        saveSession(updated);
      }
      if (next.status === 'ended') {
        router.replace(pathForStatus(code, 'ended'));
        return;
      }
      setPhase(next.phase);
      setPhaseEndsAt(next.phaseEndsAt);
      setRoom(next);
    };

    // Ask the server for the current state. Runs on open and on every (re)connect,
    // so anything missed while disconnected or on another page is caught up.
    const syncState = () => {
      s.emit('room:getState', (res) => {
        if (res.success) applyRoom(res.room);
        else setError(res.error);
      });
    };

    const onConnect = () => {
      setUnstable(false);
      syncState();
    };
    const onDisconnect = () => setUnstable(true);
    const onConnectError = (err: Error) => {
      setError(describeCode(err.message));
    };

    const onChat = (data: ChatMessage) => setChatLog((prev) => [...prev, data]);

    //추가됨
    const onPhaseChanged = (data: {phase: GamePhase, phaseEndsAt: number|null;}) => {
      setPhase(data.phase);
      setPhaseEndsAt(data.phaseEndsAt);
      if (data.phase === 'vote') {
        setSelectedNickname(null);
        setVoted(false);
      }
    };

    const onVoteAck = (data: {
      success: boolean;
      error?: string;
    }) => {
      if (data.success) {
        setVoted(true);
        setError('');}
      else {
        setError(data.error || '투표에 실패했습니다.');}
    };
    //

    // waiting / playing / ended. Re-sync instead of trusting only the status,
    // because the theme and players may have changed when the game started.
    const onStatus = ({ status }: { status: RoomStatus }) => {
      if (status === 'ended') router.replace(pathForStatus(code, 'ended'));
      else syncState();
    };

    const onPlayerJoined = ({ nickname, players }: { nickname: string; players: PublicPlayer[] }) => {
      setRoom((prev) => (prev ? { ...prev, players, playerCount: players.length } : prev));
      setNotice(`${nickname}님이 입장했어요.`);
    };

    const onPlayerLeft = ({ nickname, players }: { nickname: string; players: PublicPlayer[] }) => {
      setRoom((prev) => (prev ? { ...prev, players, playerCount: players.length } : prev));
      setNotice(`${nickname}님이 나갔어요.`);
    };

    const onReset = ({ players }: { players: PublicPlayer[] }) => {
      const me = players.find((p) => p.id === session.playerId);
      if (me && sessionRef.current) {
        const updated = { ...sessionRef.current, nickname: me.nickname };
        sessionRef.current = updated;
        saveSession(updated);
      }
      syncState();
    };

    const onThemeUpdated = ({ newTheme }: { newTheme: string }) => {
      setRoom((prev) => (prev ? { ...prev, theme: newTheme } : prev));
    };

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('connect_error', onConnectError);
    s.on('chat:receive', onChat);
    //추가됨
    s.on('game:phaseChanged', onPhaseChanged);
    s.on('vote:ack', onVoteAck)
    //
    s.on('room:statusChanged', onStatus);
    s.on('room:playerJoined', onPlayerJoined);
    s.on('room:playerLeft', onPlayerLeft);
    s.on('room:reset', onReset);
    s.on('theme:updateAll', onThemeUpdated);
    setSocket(s);
    if (s.connected) syncState();

    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('connect_error', onConnectError);
      s.off('chat:receive', onChat);
      //추가됨
      s.off('game:phaseChanged',onPhaseChanged);
      s.off('vote:ack', onVoteAck)
      //
      s.off('room:statusChanged', onStatus);
      s.off('room:playerJoined', onPlayerJoined);
      s.off('room:playerLeft', onPlayerLeft);
      s.off('room:reset', onReset);
      s.off('theme:updateAll', onThemeUpdated);
    };
  }, [code, router]);

  // Keep the newest message in view.
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'end' });
  }, [chatLog]);

  const session = sessionRef.current;
  const me = room?.players.find((p) => p.id === session?.playerId);
  const isHost = me?.isHost ?? false;
  const enoughPlayers = room ? room.playerCount >= room.minPlayersToStart : false;

  const secondsLeft = phaseEndsAt === null
    ? null
    : Math.max(0, Math.ceil((phaseEndsAt - now) / 1000));
  
  const displayTime = secondsLeft === null
    ? '--:--'
    : `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;

  // The server changes the status and announces it with room:statusChanged; nothing moves locally.
  const startGame = () => {
    if (!socket || !session || !isHost) return;
    socket.emit('game:start', { roomCode: session.roomCode });
  };

  const refreshTheme = () => {
    if (!socket || !session || !isHost) return;
    socket.emit('theme:refresh', { roomCode: session.roomCode });
  };

  const copyCode = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = code;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      setError('클립보드 복사에 실패했어요. 방 코드를 직접 복사해주세요.');
    }
  };

  const leaveRoom = () => {
    const finish = () => {
      disconnectRoomSocket();
      clearSession(code);
      router.replace(HOME_PATH);
    };
    if (!socket) {
      finish();
      return;
    }
    socket.emit('room:leave', finish);
    setTimeout(finish, 1500);
  };

  const sendChat = (event: SyntheticEvent) => {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message || !socket || !session) return;
    socket.emit('chat:send', { message });
    setChatInput('');
  };

  //추가됨
  const submitVote = () => {
    const session = sessionRef.current;
    if (!socket || !session || !selectedNickname || voted){
      return;}
    socket.emit('vote:submit',{
      roomCode: session.roomCode,
      voterNickname: session.nickname,
      targetPlayerNickname: selectedNickname
    });
  };
  //

  const banner = unstable && <p role="status">연결이 불안정해요. 다시 연결하는 중이에요.</p>;
  const errorText = error && <p role="alert">{error}</p>;

  if (!room) {
    return (
      <main style={{ maxWidth: 360, margin: '0 auto', padding: 24 }}>
        <p role="status">불러오는 중이에요…</p>
        {banner}
        {errorText}
      </main>
    );
  }

  if (room.status === 'waiting') {
    return (
      <main style={{ maxWidth: 360, margin: '0 auto', padding: 24, display: 'grid', gap: 16 }}>
        <h1>대기실</h1>
        {banner}
        <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>
            방 코드: <strong>{code}</strong>
          </span>
          <button type="button" onClick={copyCode}>
            {copied ? '복사됨!' : '코드 복사'}
          </button>
        </p>
        <div style={{ ...box, textAlign: 'center' }}>
          <small>오늘의 주제</small>
          <p style={{ margin: '4px 0 8px', fontWeight: 700 }}>{room.theme || '불러오는 중…'}</p>
          {isHost && (
            <button type="button" onClick={refreshTheme} disabled={!socket}>
              주제 새로고침
            </button>
          )}
        </div>
        <div style={box}>
          <small>
            참가자 {room.playerCount}/{room.maxPlayers}
          </small>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {room.players.map((p) => (
              <li key={p.id}>
                {p.nickname}
                {p.isHost && ' 👑'}
                {p.id === session?.playerId && ' (나)'}
              </li>
            ))}
          </ul>
        </div>
        {notice && <small role="status">{notice}</small>}
        <button type="button" onClick={startGame} disabled={!socket || !isHost || !enoughPlayers}>
          게임 시작
        </button>
        <button type="button" onClick={leaveRoom}>
          나가기
        </button>
        {!isHost && <small>방장이 게임을 시작해요.</small>}
        {isHost && !enoughPlayers && <small>최소 {room.minPlayersToStart}명이 필요해요.</small>}
        {errorText}
      </main>
    );
  }

  //추가됨
  if (room.status === 'playing' && phase === 'vote') {
    return (
      <main style={{maxWidth: 360, margin: '0 auto', padding: 24, display: 'grid', gap: 16}}>
        <h1>투표</h1>
        {banner}
        <p>AI라고 생각하는 플레이어를 선택하세요.</p>
        <div style={{ display: 'grid', gap: 10 }}>
          {/* 후보는 사람 + AI (서버가 순서를 섞어서 보낸다). 나는 뺀다. */}
          {room.candidates
            .filter((nickname) => nickname !== me?.nickname)
            .map((nickname) => (
              <button
                key={nickname}
                type="button"
                onClick={() => setSelectedNickname(nickname)}
                disabled={voted}
                style={{
                  padding: 16,
                  border: selectedNickname === nickname
                    ? '2px solid #333'
                    : '1px solid #ccc',
                  background: selectedNickname === nickname
                    ? '#eee'
                    : 'white',
                  borderRadius: 8
                }}
              >
                {nickname}
                {selectedNickname === nickname && ' ✓'}
              </button>
            ))}
        </div>

        <button
          type="button"
          onClick={submitVote}
          disabled={!socket || !selectedNickname || voted}
          style={{ padding: 12 }}
        >
          {voted ? '투표 완료' : '투표하기'}
        </button>

        {voted && <p>다른 플레이어의 투표를 기다리는 중입니다.</p>}

        {errorText}
      </main>
    );
  }

  if (room.status === 'playing' && phase !== 'chat') {
  return (
    <main style={{ maxWidth: 360, margin: '0 auto', padding: 24 }}>
      <p>현재 게임 단계를 확인하는 중입니다.</p>
      {banner}
      {errorText}
    </main>
  );
  }

  //

  // status === 'playing'
  return (
    <main style={{ maxWidth: 360, margin: '0 auto', padding: 24, display: 'grid', gap: 12 }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <h1 style={{ margin: 0 }}>채팅</h1>
        <strong style={{ fontSize: 22 }}>{displayTime}</strong>
      </div>  
      {banner}
      <div style={{ ...box, textAlign: 'center' }}>
        <small>오늘의 주제</small>
        <p style={{ margin: '4px 0 8px', fontWeight: 700 }}>{room.theme || '불러오는 중…'}</p>
        {isHost && (
          <button type="button" onClick={refreshTheme} disabled={!socket}>
            주제 새로고침
          </button>
        )}
      </div>
      <div style={{
        ...box,
        height: 300,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12
      }}>
        {chatLog.map((m, i) => {
          const isMine = m.sender === session?.nickname;

          return (
            <div
              key={`${m.timestamp}-${i}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isMine ? 'flex-end' : 'flex-start'
              }}
            >
              <small style={{ color: '#777', marginBottom: 4 }}>
                {isMine ? '나' : m.sender}
              </small>

              <div style={{
                background: isMine ? '#d9d9d9' : '#f1f1f1',
                padding: '10px 14px',
                borderRadius: 10,
                maxWidth: '80%',
                overflowWrap: 'anywhere'
              }}>
                {m.message}
              </div>
            </div>
          );
        })}
        <div ref={logEnd} />
      </div>
      <form onSubmit={sendChat} style={{ display: 'flex', gap: 8 }}>
        <input
          style={{ flex: 1 }}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="메시지를 입력하세요"
          autoComplete="off"
          maxLength={MAX_CHAT_LENGTH}
        />
        <button type="submit">전송</button>
      </form>
      {errorText}
    </main>
  );
}