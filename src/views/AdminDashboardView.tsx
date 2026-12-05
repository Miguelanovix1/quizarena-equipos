import React from 'react';
import {
  Shield,
  PlusCircle,
  FolderOpen,
  Copy,
  Trash2,
  Download,
  Upload,
  LogOut,
  ArrowLeft,
  Loader2,
  Lock,
  Layers,
  Users,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { GamePhase } from '../types';

export interface SavedRoomMeta {
  id: string;
  name: string;
  playerCode: string;
  adminCode: string;
  phase: GamePhase;
  createdAt: number;
  teamCount: number;
  playerCount: number;
  categoryCount: number;
  cardCount: number;
}

interface AdminDashboardViewProps {
  adminToken: string | null;
  onTokenChange: (token: string | null) => void;
  onOpenRoomAsAdmin: (adminCode: string) => Promise<string | null>;
  onBackHome: () => void;
}

const PHASE_LABEL: Record<GamePhase, { text: string; cls: string }> = {
  lobby: { text: 'En preparación', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40' },
  board_idle: { text: 'En juego', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
  buzz_countdown: { text: 'En juego', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  buzz_open: { text: 'En juego', cls: 'bg-red-500/20 text-red-300 border-red-400/40' },
  selecting_card: { text: 'En juego', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
  card_active: { text: 'En juego', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  finished: { text: 'Finalizada', cls: 'bg-slate-700/60 text-slate-300 border-slate-600' },
};

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  adminToken,
  onTokenChange,
  onOpenRoomAsAdmin,
  onBackHome,
}) => {
  const [checking, setChecking] = React.useState(true);
  const [configured, setConfigured] = React.useState(true);
  const [cloudDb, setCloudDb] = React.useState(false);
  const [username, setUsername] = React.useState('');
  const [loggedUser, setLoggedUser] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState('');
  const [confirmPass, setConfirmPass] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [rooms, setRooms] = React.useState<SavedRoomMeta[]>([]);
  const [newRoomName, setNewRoomName] = React.useState('');
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const authHeaders = React.useCallback(
    (token: string | null): Record<string, string> =>
      token ? { Authorization: `Bearer ${token}` } : {},
    []
  );

  const loadRooms = React.useCallback(
    async (token: string) => {
      const res = await fetch('/api/admin/rooms', { headers: authHeaders(token) });
      if (res.status === 401) {
        onTokenChange(null);
        setLoggedUser(null);
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.rooms)) {
        setRooms(data.rooms);
      }
    },
    [authHeaders, onTokenChange]
  );

  React.useEffect(() => {
    let active = true;
    setChecking(true);
    fetch('/api/admin/auth/status', { headers: authHeaders(adminToken) })
      .then((r) => r.json())
      .then(async (data) => {
        if (!active) return;
        setConfigured(Boolean(data.configured));
        setCloudDb(Boolean(data.cloudDb));
        if (data.authenticated && adminToken) {
          setLoggedUser(data.username || 'Admin');
          await loadRooms(adminToken);
        } else {
          setLoggedUser(null);
          if (adminToken) onTokenChange(null);
        }
      })
      .catch(() => {
        if (active) setError('No se pudo contactar con el servidor.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [adminToken, authHeaders, loadRooms, onTokenChange]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!configured && password !== confirmPass) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        setError(data.error || 'Error de autenticación.');
        setSubmitting(false);
        return;
      }
      onTokenChange(data.token);
      setLoggedUser(data.username);
      setConfigured(true);
      setPassword('');
      setConfirmPass('');
      await loadRooms(data.token);
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: authHeaders(adminToken),
      }).catch(() => {});
    }
    onTokenChange(null);
    setLoggedUser(null);
    setRooms([]);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(adminToken) },
        body: JSON.stringify({ name: newRoomName.trim() || 'Nueva Partida por Equipos' }),
      });
      const data = await res.json();
      if (!res.ok || !data.adminCode) {
        setError(data.error || 'No se pudo crear la partida.');
      } else {
        setNewRoomName('');
        await onOpenRoomAsAdmin(data.adminCode);
      }
    } catch {
      setError('Error al crear la partida.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicate = async (room: SavedRoomMeta) => {
    if (!adminToken) return;
    setBusyId(room.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(room.id)}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(adminToken) },
        body: JSON.stringify({ name: `${room.name} (Copia)` }),
      });
      if (res.ok) {
        await loadRooms(adminToken);
        setInfoMsg(`✅ Partida "${room.name}" duplicada.`);
        setTimeout(() => setInfoMsg(null), 3000);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (room: SavedRoomMeta) => {
    if (!adminToken) return;
    if (!confirm(`¿Eliminar definitivamente la partida "${room.name}" y todas sus preguntas?`)) return;
    setBusyId(room.id);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(room.id)}`, {
        method: 'DELETE',
        headers: authHeaders(adminToken),
      });
      if (res.ok) {
        await loadRooms(adminToken);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleExportRoom = async (room: SavedRoomMeta) => {
    if (!adminToken) return;
    setBusyId(room.id);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(room.id)}/export`, {
        headers: authHeaders(adminToken),
      });
      if (!res.ok) {
        setError('No se pudo exportar la partida.');
        return;
      }
      const json = await res.json();
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = room.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'partida';
      a.download = `quizarena-${slug}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setInfoMsg('✅ Backup completo descargado (incluye equipos, preguntas e imágenes).');
      setTimeout(() => setInfoMsg(null), 4000);
    } finally {
      setBusyId(null);
    }
  };

  const handleImportRoomFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/admin/rooms/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(adminToken) },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo importar la partida.');
      } else {
        await loadRooms(adminToken);
        setInfoMsg(`✅ Partida "${data.room?.name}" importada con todas sus preguntas e imágenes.`);
        setTimeout(() => setInfoMsg(null), 4000);
      }
    } catch {
      setError('El archivo seleccionado no es un backup JSON válido.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
      </div>
    );
  }

  // AUTH SCREEN (Setup or Login)
  if (!loggedUser || !adminToken) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver al inicio
            </button>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-black text-amber-300">
              <Lock className="h-3 w-3" />
              ORGANIZADOR
            </span>
          </div>

          <div className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300">
              <Shield className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-black text-white">
              {configured ? 'Iniciar Sesión de Administrador' : 'Crear Cuenta de Administrador'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              {configured
                ? 'Accede a tus partidas preconfiguradas, edita preguntas e imágenes y genera los QR el día del evento.'
                : 'Configura tu usuario y contraseña una sola vez para guardar y gestionar todas tus partidas.'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-sm font-semibold text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                Usuario
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ej. miguel"
                required
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                Contraseña
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 4 caracteres"
                required
                minLength={4}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            {!configured && (
              <div>
                <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
                  Repite la Contraseña
                </label>
                <input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="Repite tu contraseña"
                  required
                  minLength={4}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 px-5 py-3 text-sm font-black text-slate-950 shadow-lg transition cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : configured ? (
                'Entrar a Mis Partidas'
              ) : (
                'Crear Cuenta y Entrar'
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // LOGGED-IN ORGANIZER DASHBOARD
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/95 backdrop-blur-lg px-4 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 p-2 text-slate-300 cursor-pointer"
              title="Volver al inicio"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">Mis Partidas Guardadas</h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>
                  Sesión: <span className="font-bold text-amber-300">{loggedUser}</span>
                </span>
                <span>•</span>
                <span
                  className={
                    cloudDb
                      ? 'font-bold text-emerald-300'
                      : 'text-slate-400'
                  }
                >
                  {cloudDb
                    ? '☁️ Base de datos en la nube (guardado permanente)'
                    : '💾 Almacenamiento local'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-rose-950/70 hover:text-rose-200 px-3.5 py-2 text-xs font-bold text-slate-300 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 space-y-5">
        {error && (
          <div className="rounded-2xl border border-rose-500/50 bg-rose-500/15 px-4 py-3 text-sm font-bold text-rose-200">
            {error}
          </div>
        )}
        {infoMsg && (
          <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Create New Room + Import Full Backup */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-indigo-300">
            Preparar nueva partida
          </div>
          <form onSubmit={handleCreateRoom} className="flex flex-wrap gap-2.5">
            <input
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="Ej. Comida de Empresa, Cumpleaños Laura..."
              maxLength={60}
              className="flex-1 min-w-[220px] rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm font-bold text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 px-5 py-3 text-sm font-black text-white shadow-lg cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
              Crear y Preconfigurar
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <p className="text-xs text-slate-400">
              💡 Puedes descargar un respaldo completo (.json) con preguntas, equipos e imágenes para llevarlo a cualquier servidor.
            </p>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar Partida Completa (.json)
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportRoomFile}
              className="hidden"
            />
          </div>
        </div>

        {/* Saved Rooms List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-300">
              Partidas Guardadas ({rooms.length})
            </h2>
          </div>

          {rooms.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center space-y-2">
              <Sparkles className="h-10 w-10 mx-auto text-slate-600" />
              <div className="font-bold text-slate-300">Todavía no tienes partidas guardadas</div>
              <p className="text-xs text-slate-500">
                Crea tu primera partida arriba para preparar equipos, categorías, preguntas e imágenes.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rooms.map((r) => {
                const phaseMeta = PHASE_LABEL[r.phase] ?? PHASE_LABEL.lobby;
                const isBusy = busyId === r.id;
                return (
                  <div
                    key={r.id}
                    className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 flex flex-col justify-between gap-4 hover:border-indigo-500/40 transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-lg font-black text-white leading-tight">{r.name}</h3>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${phaseMeta.cls}`}
                        >
                          {phaseMeta.text}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-indigo-400" />
                          {r.categoryCount} cat. / {r.cardCount} tarjetas
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-emerald-400" />
                          {r.teamCount} equipos ({r.playerCount} jug.)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                        <span className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1 font-mono text-indigo-300">
                          Jugadores: <strong>{r.playerCode}</strong>
                        </span>
                        <span className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1 font-mono text-amber-300">
                          Admin: <strong>{r.adminCode}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-800/80">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onOpenRoomAsAdmin(r.adminCode)}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs sm:text-sm font-black text-white transition cursor-pointer"
                      >
                        <FolderOpen className="h-4 w-4" />
                        Abrir / Configurar / QR
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDuplicate(r)}
                        title="Duplicar partida"
                        className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 p-2.5 text-slate-200 cursor-pointer"
                      >
                        <Copy className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleExportRoom(r)}
                        title="Descargar Backup Completo (.json)"
                        className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 p-2.5 text-emerald-300 cursor-pointer"
                      >
                        <Download className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(r)}
                        title="Eliminar partida"
                        className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-rose-600 p-2.5 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
