import React from 'react';
import { getSocket } from './socket';
import { Card, Category, ClientRole, GameSettings, RoomState, SavedSession } from './types';
import { HomeView } from './views/HomeView';
import { PlayerView } from './views/PlayerView';
import { AdminActions, AdminView } from './views/AdminView';
import { DisplayView } from './views/DisplayView';
import { AdminDashboardView } from './views/AdminDashboardView';

const SESSION_KEY = 'qa_session_v1';
const ADMIN_TOKEN_KEY = 'qa_admin_token_v1';

function loadAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

function saveAdminToken(token: string | null): void {
  try {
    if (!token) localStorage.removeItem(ADMIN_TOKEN_KEY);
    else localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedSession;
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function App() {
  const [role, setRole] = React.useState<ClientRole | null>(null);
  const [room, setRoom] = React.useState<RoomState | null>(null);
  const [playerId, setPlayerId] = React.useState<string>('');
  const [connected, setConnected] = React.useState<boolean>(false);
  const [serverOffsetMs, setServerOffsetMs] = React.useState<number>(0);
  const [globalBanner, setGlobalBanner] = React.useState<string | null>(null);
  const [adminToken, setAdminTokenState] = React.useState<string | null>(loadAdminToken);
  const [showAdminDashboard, setShowAdminDashboard] = React.useState<boolean>(false);

  const handleAdminTokenChange = React.useCallback((token: string | null) => {
    setAdminTokenState(token);
    saveAdminToken(token);
  }, []);

  const urlParams = React.useMemo(() => {
    if (typeof window === 'undefined') return { code: '', display: '' };
    const sp = new URLSearchParams(window.location.search);
    return {
      code: (sp.get('code') || '').trim().toUpperCase(),
      display: (sp.get('display') || '').trim().toUpperCase(),
    };
  }, []);

  const sessionRef = React.useRef<SavedSession | null>(loadSession());

  const applyRoomState = React.useCallback((nextState: RoomState) => {
    if (nextState.serverTime) {
      setServerOffsetMs(nextState.serverTime - Date.now());
    }
    setRoom(nextState);
  }, []);

  const joinAsPlayer = React.useCallback(
    (playerCode: string, name: string, teamId: string, existingPlayerId?: string): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit(
          'player:join',
          { playerCode, name, teamId, playerId: existingPlayerId },
          (res: { ok?: boolean; error?: string; player?: { id: string; name: string; teamId: string }; state?: RoomState }) => {
            if (!res?.ok || !res.state || !res.player) {
              resolve(res?.error || 'No se pudo entrar a la sala.');
              return;
            }
            const nextSession: SavedSession = {
              role: 'player',
              code: playerCode,
              playerId: res.player.id,
              playerName: res.player.name,
              teamId: res.player.teamId,
            };
            sessionRef.current = nextSession;
            saveSession(nextSession);
            setPlayerId(res.player.id);
            setRole('player');
            applyRoomState(res.state);
            resolve(null);
          }
        );
      });
    },
    [applyRoomState]
  );

  const joinAsAdmin = React.useCallback(
    (adminCode: string): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit(
          'admin:join',
          { adminCode },
          (res: { ok?: boolean; error?: string; state?: RoomState }) => {
            if (!res?.ok || !res.state) {
              resolve(res?.error || 'Código de administrador incorrecto.');
              return;
            }
            const nextSession: SavedSession = {
              role: 'admin',
              code: adminCode,
            };
            sessionRef.current = nextSession;
            saveSession(nextSession);
            setShowAdminDashboard(false);
            setRole('admin');
            applyRoomState(res.state);
            resolve(null);
          }
        );
      });
    },
    [applyRoomState]
  );

  const joinAsDisplay = React.useCallback(
    (playerCode: string): Promise<string | null> => {
      return new Promise((resolve) => {
        const socket = getSocket();
        socket.emit(
          'display:join',
          { playerCode },
          (res: { ok?: boolean; error?: string; state?: RoomState }) => {
            if (!res?.ok || !res.state) {
              resolve(res?.error || 'Sala no encontrada.');
              return;
            }
            const nextSession: SavedSession = {
              role: 'display',
              code: playerCode,
            };
            sessionRef.current = nextSession;
            saveSession(nextSession);
            setRole('display');
            applyRoomState(res.state);
            resolve(null);
          }
        );
      });
    },
    [applyRoomState]
  );

  const createRoom = React.useCallback(
    async (roomName: string): Promise<string | null> => {
      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: roomName }),
        });
        const data = await res.json();
        if (!res.ok || !data.adminCode) {
          return data.error || 'No se pudo crear la sala.';
        }
        return await joinAsAdmin(data.adminCode);
      } catch {
        return 'Error de conexión al crear la sala.';
      }
    },
    [joinAsAdmin]
  );

  const handleLeave = React.useCallback(() => {
    sessionRef.current = null;
    saveSession(null);
    setRole(null);
    setRoom(null);
    setPlayerId('');
    // Clear query params cleanly
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    // Reconnect fresh socket so server cleans up room subscriptions
    const socket = getSocket();
    socket.disconnect();
    socket.connect();
  }, []);

  // Socket lifecycle & auto-rejoin on reconnect
  React.useEffect(() => {
    const socket = getSocket();

    const rejoinIfSaved = async () => {
      // Priority 1: URL ?display=CODE
      if (!sessionRef.current && urlParams.display) {
        await joinAsDisplay(urlParams.display);
        return;
      }
      // Priority 2: URL ?code=CODE (if different from saved session, let HomeView handle it)
      if (urlParams.code && sessionRef.current?.code !== urlParams.code) {
        return;
      }
      const saved = sessionRef.current;
      if (!saved) return;

      if (saved.role === 'admin') {
        const err = await joinAsAdmin(saved.code);
        if (err) {
          saveSession(null);
          sessionRef.current = null;
        }
      } else if (saved.role === 'display') {
        const err = await joinAsDisplay(saved.code);
        if (err) {
          saveSession(null);
          sessionRef.current = null;
        }
      } else if (saved.role === 'player' && saved.playerName && saved.teamId !== undefined) {
        const err = await joinAsPlayer(saved.code, saved.playerName, saved.teamId, saved.playerId);
        if (err) {
          saveSession(null);
          sessionRef.current = null;
        }
      }
    };

    const onConnect = () => {
      setConnected(true);
      rejoinIfSaved();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onRoomState = (nextState: RoomState) => {
      applyRoomState(nextState);
    };

    const onKicked = (msg: string) => {
      setGlobalBanner(msg || 'Has sido expulsado de la sala.');
      handleLeave();
      setTimeout(() => setGlobalBanner(null), 5000);
    };

    const onRoomError = (msg: string) => {
      setGlobalBanner(msg);
      setTimeout(() => setGlobalBanner(null), 4000);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('player:kicked', onKicked);
    socket.on('room:error', onRoomError);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('player:kicked', onKicked);
      socket.off('room:error', onRoomError);
    };
  }, [applyRoomState, handleLeave, joinAsAdmin, joinAsDisplay, joinAsPlayer, urlParams.code, urlParams.display]);

  // Keep cloud server awake (Render/Railway) while a room is open
  React.useEffect(() => {
    if (!room) return;
    const id = setInterval(() => {
      fetch('/api/health').catch(() => {});
    }, 4 * 60 * 1000);
    return () => clearInterval(id);
  }, [room]);

  const adminActions: AdminActions = React.useMemo(() => {
    const s = getSocket();
    return {
      startGame: () => s.emit('admin:startGame'),
      finishGame: () => s.emit('admin:finishGame'),
      resetGame: () => s.emit('admin:resetGame'),
      startBuzz: (purpose, allowedTeamIds) =>
        s.emit('admin:startBuzz', { purpose, allowedTeamIds }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      cancelBuzz: () => s.emit('admin:cancelBuzz'),
      skipBuzzReveal: () => s.emit('admin:skipBuzzReveal'),
      assignSelector: (teamId) =>
        s.emit('admin:assignSelector', { teamId }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      openCard: (categoryId, cardId, battle) =>
        s.emit('admin:openCard', { categoryId, cardId, battle }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      setAnsweringTeam: (teamId) => s.emit('admin:setAnsweringTeam', { teamId }),
      toggleHint: () => s.emit('admin:toggleHint'),
      toggleAnswer: () => s.emit('admin:toggleAnswer'),
      clearMetricSubmission: (teamId) => s.emit('admin:clearMetricSubmission', { teamId }),
      submitMultipleChoice: (optionIndex) =>
        s.emit('admin:submitMultipleChoice', { optionIndex }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      clearOrderingSubmission: (teamId) => s.emit('admin:clearOrderingSubmission', { teamId }),
      shuffleTeams: () => s.emit('admin:shuffleTeams'),
      timerControl: (action, seconds) => s.emit('admin:timer', { action, seconds }),
      judgeCorrect: (teamId) =>
        s.emit('admin:judgeCorrect', { teamId }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      judgeWrongRebound: (autoLaunchCountdown) =>
        s.emit('admin:judgeWrongRebound', { autoLaunchCountdown }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      resolveBattle: (winnerTeamId) =>
        s.emit('admin:resolveBattle', { winnerTeamId }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      closeCard: (restoreToHidden) => s.emit('admin:closeCard', { restoreToHidden }),
      toggleLeaderboard: (show) => s.emit('admin:toggleLeaderboard', { show }),
      adjustScore: (teamId, delta, reason) =>
        s.emit('admin:adjustScore', { teamId, delta, reason }),
      addTeam: (data) => s.emit('admin:addTeam', data),
      updateTeam: (teamId, patch) => s.emit('admin:updateTeam', { teamId, patch }),
      deleteTeam: (teamId) =>
        s.emit('admin:deleteTeam', { teamId }, (res: { error?: string }) => {
          if (res?.error) {
            setGlobalBanner(res.error);
            setTimeout(() => setGlobalBanner(null), 3500);
          }
        }),
      movePlayer: (pid, newTeamId) => s.emit('admin:movePlayer', { playerId: pid, newTeamId }),
      kickPlayer: (pid) => s.emit('admin:kickPlayer', { playerId: pid }),
      updateRoomName: (name) => s.emit('admin:updateRoomName', { name }),
      updateSettings: (patch: Partial<GameSettings>) => s.emit('admin:updateSettings', patch),
      addCategory: (data) => s.emit('admin:addCategory', data),
      updateCategory: (categoryId, patch) => s.emit('admin:updateCategory', { categoryId, patch }),
      deleteCategory: (categoryId) => s.emit('admin:deleteCategory', { categoryId }),
      reorderCategories: (orderedCategoryIds) =>
        s.emit('admin:reorderCategories', { orderedCategoryIds }),
      addCard: (categoryId, card: Partial<Card>) => s.emit('admin:addCard', { categoryId, card }),
      updateCard: (categoryId, cardId, patch) =>
        s.emit('admin:updateCard', { categoryId, cardId, patch }),
      deleteCard: (categoryId, cardId) => s.emit('admin:deleteCard', { categoryId, cardId }),
      resetCard: (categoryId, cardId) => s.emit('admin:resetCard', { categoryId, cardId }),
      importCategories: (categories: Category[]) =>
        new Promise((resolve) => {
          s.emit('admin:importCategories', { categories }, (res: { error?: string }) => {
            resolve(res?.error || null);
          });
        }),
    };
  }, []);

  return (
    <>
      {globalBanner && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-rose-400/60 bg-rose-950/95 px-4 py-2.5 text-sm font-bold text-rose-100 shadow-2xl">
          {globalBanner}
        </div>
      )}

      {!role || !room ? (
        showAdminDashboard ? (
          <AdminDashboardView
            adminToken={adminToken}
            onTokenChange={handleAdminTokenChange}
            onOpenRoomAsAdmin={joinAsAdmin}
            onBackHome={() => setShowAdminDashboard(false)}
          />
        ) : (
          <HomeView
            initialCode={urlParams.code}
            hasAdminSession={Boolean(adminToken)}
            onJoinAsPlayer={(c, n, t) => joinAsPlayer(c, n, t)}
            onJoinAsAdmin={joinAsAdmin}
            onJoinAsDisplay={joinAsDisplay}
            onCreateRoom={createRoom}
            onOpenAdminDashboard={() => setShowAdminDashboard(true)}
          />
        )
      ) : role === 'admin' ? (
        <AdminView
          room={room}
          serverOffsetMs={serverOffsetMs}
          adminToken={adminToken}
          actions={adminActions}
          onOpenDashboard={() => {
            handleLeave();
            setShowAdminDashboard(true);
          }}
          onLeave={handleLeave}
        />
      ) : role === 'display' ? (
        <DisplayView
          room={room}
          serverOffsetMs={serverOffsetMs}
          onLeave={handleLeave}
        />
      ) : (
        <PlayerView
          room={room}
          playerId={playerId}
          serverOffsetMs={serverOffsetMs}
          connected={connected}
          onBuzz={() => getSocket().emit('player:buzz')}
          onSetBattleMode={(armed, targetTeamId) =>
            getSocket().emit('player:setBattleMode', { armed, targetTeamId })
          }
          onSelectCard={(categoryId, cardId) =>
            getSocket().emit('player:selectCard', { categoryId, cardId }, (res: { error?: string }) => {
              if (res?.error) {
                setGlobalBanner(res.error);
                setTimeout(() => setGlobalBanner(null), 3500);
              }
            })
          }
          onSubmitMetric={(values) =>
            getSocket().emit('player:submitMetric', { values }, (res: { error?: string }) => {
              if (res?.error) {
                setGlobalBanner(res.error);
                setTimeout(() => setGlobalBanner(null), 3500);
              }
            })
          }
          onSubmitMultipleChoice={(optionIndex) =>
            getSocket().emit(
              'player:submitMultipleChoice',
              { optionIndex },
              (res: { error?: string }) => {
                if (res?.error) {
                  setGlobalBanner(res.error);
                  setTimeout(() => setGlobalBanner(null), 3500);
                }
              }
            )
          }
          onSubmitOrdering={(orderedIds) =>
            getSocket().emit('player:submitOrdering', { orderedIds }, (res: { error?: string }) => {
              if (res?.error) {
                setGlobalBanner(res.error);
                setTimeout(() => setGlobalBanner(null), 3500);
              }
            })
          }
          onLeave={handleLeave}
        />
      )}
    </>
  );
}

export default App;
