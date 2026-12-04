import React from 'react';
import { X, Copy, Check, Wifi, Tv, Shield, Users, ExternalLink } from 'lucide-react';
import { NetworkInfo, RoomState } from '../types';

interface QRShareModalProps {
  open: boolean;
  room: RoomState;
  onClose: () => void;
}

export const QRShareModal: React.FC<QRShareModalProps> = ({ open, room, onClose }) => {
  const [netInfo, setNetInfo] = React.useState<NetworkInfo | null>(null);
  const [activeTab, setActiveTab] = React.useState<'player' | 'admin' | 'display'>('player');
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');
  const [copied, setCopied] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((data: NetworkInfo) => setNetInfo(data))
      .catch(() => {});
  }, [open]);

  const baseUrl = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    if (netInfo?.publicUrl) {
      return netInfo.publicUrl;
    }
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      /^\d+\.\d+\.\d+\.\d+$/.test(window.location.hostname);
    if (isLocal && netInfo?.preferredBaseUrl) {
      return netInfo.preferredBaseUrl;
    }
    return window.location.origin;
  }, [netInfo]);

  const isOnlineHttps = baseUrl.startsWith('https://');

  const targetUrl = React.useMemo(() => {
    if (!baseUrl) return '';
    if (activeTab === 'player') return `${baseUrl}/?code=${encodeURIComponent(room.playerCode)}`;
    if (activeTab === 'admin') return `${baseUrl}/?code=${encodeURIComponent(room.adminCode)}`;
    return `${baseUrl}/?display=${encodeURIComponent(room.playerCode)}`;
  }, [baseUrl, activeTab, room.playerCode, room.adminCode]);

  React.useEffect(() => {
    if (!open || !targetUrl) return;
    fetch(`/api/qr?text=${encodeURIComponent(targetUrl)}`)
      .then((r) => r.json())
      .then((d) => setQrDataUrl(d.dataUrl || ''))
      .catch(() => setQrDataUrl(''));
  }, [open, targetUrl]);

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 overflow-y-auto">
      <div className="animate-pop-in w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-5 sm:p-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Wifi className="h-5 w-5 text-indigo-400" />
            <h3 className="text-lg font-black text-white">Conectar Dispositivos y Códigos</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Big Codes Overview */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="rounded-2xl border border-indigo-400/40 bg-indigo-950/50 p-3 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              Código Jugadores
            </div>
            <div className="mt-1 text-2xl sm:text-3xl font-black tracking-widest text-white font-mono">
              {room.playerCode}
            </div>
            <button
              type="button"
              onClick={() => copyText('playerCode', room.playerCode)}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-300 hover:text-white cursor-pointer"
            >
              {copied === 'playerCode' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied === 'playerCode' ? 'Copiado' : 'Copiar código'}
            </button>
          </div>

          <div className="rounded-2xl border border-amber-400/40 bg-amber-950/30 p-3 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Código Admin
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-black tracking-wider text-amber-200 font-mono">
              {room.adminCode}
            </div>
            <button
              type="button"
              onClick={() => copyText('adminCode', room.adminCode)}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-white cursor-pointer"
            >
              {copied === 'adminCode' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied === 'adminCode' ? 'Copiado' : 'Copiar código'}
            </button>
          </div>
        </div>

        {/* Tabs for QR */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-950 p-1 mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('player')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'player' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Jugadores
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'admin' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Co-Admin
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('display')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'display' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Tv className="h-3.5 w-3.5" />
            Pantalla TV
          </button>
        </div>

        {/* QR Display */}
        <div className="flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR de conexión"
              className="h-52 w-52 rounded-2xl bg-white p-2 shadow-lg"
            />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center rounded-2xl bg-slate-800 text-slate-400 text-sm">
              Generando QR...
            </div>
          )}

          <div
            className={`mt-3 rounded-xl border px-3 py-1.5 text-center text-[11px] font-bold ${
              isOnlineHttps
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            {isOnlineHttps
              ? '🌐 Modo Online HTTPS activo — Funciona en iOS, Android y datos móviles 4G/5G sin Wi-Fi'
              : '📶 Modo Wi-Fi local — Para jugar con datos móviles (4G/5G) o iPhone sin Wi-Fi, usa iniciar-online.bat o despliega en Render'}
          </div>

          <p className="mt-2.5 text-center text-xs text-slate-300">
            {activeTab === 'player' && 'Escanea desde cualquier móvil para entrar directo a elegir equipo.'}
            {activeTab === 'admin' && 'Escanea desde otro móvil o tablet para añadir un Co-Administrador en directo.'}
            {activeTab === 'display' && 'Abre este enlace en un proyector o televisor para mostrar el tablero sin respuestas.'}
          </p>

          <div className="mt-3 flex w-full items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
            <code className="flex-1 truncate text-xs text-indigo-300">{targetUrl}</code>
            <button
              type="button"
              onClick={() => copyText('url', targetUrl)}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-200 cursor-pointer"
              title="Copiar enlace"
            >
              {copied === 'url' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <a
              href={targetUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-200"
              title="Abrir en nueva pestaña"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
