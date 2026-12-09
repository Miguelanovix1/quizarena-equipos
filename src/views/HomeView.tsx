import React from 'react';
import {
  Sparkles,
  ArrowRight,
  PlusCircle,
  Shield,
  Users,
  Tv,
  Loader2,
  ArrowLeft,
  Gamepad2,
} from 'lucide-react';
import { PublicRoomSummary } from '../types';

interface HomeViewProps {
  initialCode?: string;
  hasAdminSession?: boolean;
  onJoinAsPlayer: (playerCode: string, name: string, teamId: string) => Promise<string | null>;
  onJoinAsAdmin: (adminCode: string) => Promise<string | null>;
  onJoinAsDisplay: (playerCode: string) => Promise<string | null>;
  onCreateRoom: (roomName: string) => Promise<string | null>;
  onOpenAdminDashboard: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  initialCode = '',
  hasAdminSession = false,
  onJoinAsPlayer,
  onJoinAsAdmin,
  onJoinAsDisplay,
  onCreateRoom,
  onOpenAdminDashboard,
}) => {
  const [code, setCode] = React.useState(initialCode);
  const [step, setStep] = React.useState<'enter_code' | 'pick_team'>('enter_code');
  const [summary, setSummary] = React.useState<PublicRoomSummary | null>(null);
  const [playerName, setPlayerName] = React.useState('');
  const [selectedTeamId, setSelectedTeamId] = React.useState<string>('');
  const [newRoomName, setNewRoomName] = React.useState('');
  const [showCreateBox, setShowCreateBox] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const lookupCode = React.useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim().toUpperCase();
      if (!clean) {
        setError('Introduce un código de sala.');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/rooms/lookup/${encodeURIComponent(clean)}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Código no encontrado.');
          setLoading(false);
          return;
        }
        if (data.role === 'admin') {
          const err = await onJoinAsAdmin(clean);
          if (err) setError(err);
          setLoading(false);
          return;
        }
        // Player code found -> show team picker
        const roomSummary: PublicRoomSummary = data.summary;
        setSummary(roomSummary);
        setSelectedTeamId(roomSummary.teams[0]?.id || '');
        setStep('pick_team');
      } catch {
        setError('No se pudo conectar con el servidor.');
      } finally {
        setLoading(false);
      }
    },
    [onJoinAsAdmin]
  );

  // Auto-lookup if opened via QR link (?code=...)
  const autoLookedUpRef = React.useRef(false);
  React.useEffect(() => {
    if (initialCode && !autoLookedUpRef.current) {
      autoLookedUpRef.current = true;
      lookupCode(initialCode);
    }
  }, [initialCode, lookupCode]);

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    lookupCode(code);
  };

  const handleConfirmJoinPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    if (!playerName.trim()) {
      setError('Escribe tu nombre o apodo.');
      return;
    }
    const isRandom = Boolean(summary.randomTeamAssignment);
    if (!isRandom && !selectedTeamId) {
      setError('Selecciona un equipo.');
      return;
    }
    setLoading(true);
    setError(null);
    const err = await onJoinAsPlayer(
      summary.playerCode,
      playerName.trim(),
      isRandom ? '' : selectedTeamId
    );
    if (err) setError(err);
    setLoading(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await onCreateRoom(newRoomName.trim() || 'Gran Torneo por Equipos');
    if (err) setError(err);
    setLoading(false);
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-8">
      {/* Brand Header */}
      <div className="text-center mb-8 max-w-md">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 shadow-xl shadow-indigo-500/30">
          <Gamepad2 className="h-9 w-9 text-white" />
        </div>
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
          Quiz<span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-amber-300">Arena</span>
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Plataforma de juegos cooperativos, pulsador en directo y batallas por equipos
        </p>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/90 backdrop-blur-xl p-6 shadow-2xl">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-sm font-semibold text-rose-200">
            {error}
          </div>
        )}

        {step === 'enter_code' ? (
          <div className="space-y-5">
            <form onSubmit={handleSubmitCode} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                  Código de partida (Jugador o Admin)
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="Ej. 482910 ó ADM-7X2P"
                  autoComplete="off"
                  className="w-full rounded-2xl border-2 border-slate-700 bg-slate-950 px-4 py-3.5 text-center font-mono text-2xl font-black tracking-widest text-white placeholder:text-slate-600 placeholder:text-base placeholder:tracking-normal focus:border-indigo-500 focus:outline-none transition"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !code.trim()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-45 px-5 py-3.5 text-base font-black text-white shadow-lg shadow-indigo-900/40 transition active:scale-95 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <span>Entrar a la Sala</span>
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </button>
            </form>

            {/* Quick TV Display option */}
            {code.trim().length >= 4 && !code.trim().startsWith('ADM') && (
              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  setError(null);
                  const err = await onJoinAsDisplay(code.trim());
                  if (err) setError(err);
                  setLoading(false);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-300 transition cursor-pointer"
              >
                <Tv className="h-4 w-4 text-emerald-400" />
                Abrir este código en Modo Pantalla Grande / Proyector
              </button>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-800" />
              <span className="mx-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                ¿Organizas el juego?
              </span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onOpenAdminDashboard}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-orange-500/15 hover:from-amber-500/30 hover:to-orange-500/25 px-4 py-3.5 text-sm font-black text-amber-200 transition cursor-pointer"
              >
                <Shield className="h-5 w-5 text-amber-400" />
                {hasAdminSession
                  ? 'Abrir Mis Partidas Guardadas (Admin)'
                  : 'Iniciar Sesión Admin (Preconfigurar Partidas)'}
              </button>

              {!showCreateBox ? (
                <button
                  type="button"
                  onClick={() => setShowCreateBox(true)}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 hover:bg-slate-800/70 px-4 py-2.5 text-xs font-bold text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  <PlusCircle className="h-4 w-4 text-slate-400" />
                  O crear una partida rápida sin cuenta
                </button>
              ) : (
                <form onSubmit={handleCreate} className="space-y-3 rounded-2xl border border-amber-400/30 bg-slate-950/70 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    <Shield className="h-4 w-4" />
                    Nueva Sala Rápida
                  </div>
                  <input
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Nombre del evento (ej. Noche de Juegos)"
                    maxLength={55}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateBox(false)}
                      className="rounded-xl border border-slate-700 px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition cursor-pointer"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      Crear Sala y Generar Códigos
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : (
          /* STEP 2: PLAYER NAME + TEAM SELECTION */
          <form onSubmit={handleConfirmJoinPlayer} className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setStep('enter_code');
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                Cambiar código
              </button>
              <span className="rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-0.5 font-mono text-xs font-bold text-indigo-300">
                Sala #{summary?.playerCode}
              </span>
            </div>

            <div>
              <h2 className="text-xl font-black text-white">{summary?.name}</h2>
              <p className="text-xs text-slate-400">
                {summary?.randomTeamAssignment
                  ? 'Escribe tu nombre para entrar al sorteo aleatorio de equipos'
                  : 'Escribe tu nombre y únete a tu equipo'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                Tu Nombre
              </label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Ej. Miguel, Laura, Alex..."
                maxLength={28}
                autoFocus
                className="w-full rounded-xl border-2 border-slate-700 bg-slate-950 px-4 py-3 text-base font-bold text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {summary?.randomTeamAssignment ? (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-center space-y-1.5">
                <div className="text-2xl">🎲</div>
                <div className="text-sm font-black text-amber-200">
                  Equipos sorpresa (Asignación aleatoria)
                </div>
                <p className="text-xs text-slate-300">
                  Cuando todos estéis dentro y el administrador inicie la partida, se os repartirá automáticamente de forma aleatoria y equitativa entre los {summary.teams.length} equipos.
                </p>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Elige tu Equipo
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {summary?.teams.map((t) => {
                    const active = selectedTeamId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTeamId(t.id)}
                        className={`flex items-center justify-between rounded-2xl border-2 p-3 text-left transition cursor-pointer ${
                          active
                            ? 'scale-[1.01] shadow-lg'
                            : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                        }`}
                        style={
                          active
                            ? {
                                borderColor: t.color,
                                backgroundColor: `${t.color}22`,
                              }
                            : undefined
                        }
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                            style={{ backgroundColor: `${t.color}33`, border: `1.5px solid ${t.color}` }}
                          >
                            {t.emoji}
                          </span>
                          <span className="font-extrabold text-white">{t.name}</span>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/90 px-2.5 py-1 text-xs font-bold text-slate-300">
                          <Users className="h-3.5 w-3.5" />
                          {t.playerCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 px-5 py-3.5 text-base font-black text-white shadow-lg transition active:scale-95 cursor-pointer"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : '¡Unirme a la Partida!'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
