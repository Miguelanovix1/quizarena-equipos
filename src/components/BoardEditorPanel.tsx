import React from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Download,
  Upload,
  Check,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Save,
  TrendingUp,
  ArrowUp,
  ArrowDown,
  ListChecks,
  ArrowUpDown,
} from 'lucide-react';
import {
  Card,
  CardType,
  Category,
  MetricConfig,
  MultipleChoiceConfig,
  OrderingConfig,
  RoomState,
} from '../types';
import { normalizeExternalImageUrl, uploadLocalCardImage } from '../utils/imageUpload';
import { MetricChart } from './MetricChart';

function createDefaultMultipleChoiceConfig(): MultipleChoiceConfig {
  return {
    options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'],
    correctIndex: 0,
  };
}

function createDefaultOrderingConfig(): OrderingConfig {
  return {
    direction: 'desc',
    unit: 'pts',
    items: [
      { id: 'ord-1', name: 'Empresa Alpha', value: 95 },
      { id: 'ord-2', name: 'Empresa Beta', value: 82 },
      { id: 'ord-3', name: 'Empresa Gamma', value: 64 },
      { id: 'ord-4', name: 'Empresa Delta', value: 48 },
      { id: 'ord-5', name: 'Empresa Épsilon', value: 30 },
    ],
  };
}

function createDefaultMetricConfig(): MetricConfig {
  return {
    unit: '$',
    passThreshold: 70,
    revealCount: 5,
    yMin: 0,
    yMax: 110000,
    points: [
      { label: '2017', value: 14000 },
      { label: '2018', value: 3800 },
      { label: '2019', value: 7200 },
      { label: '2020', value: 29000 },
      { label: '2021', value: 47000 },
      { label: '2022', value: 16500 },
      { label: '2023', value: 42000 },
      { label: '2024', value: 94000 },
      { label: '2025', value: 88000 },
    ],
  };
}

interface BoardEditorPanelProps {
  room: RoomState;
  adminToken?: string | null;
  onUpdateRoomName: (name: string) => void;
  onAddCategory: (data: { name: string; icon: string; color: string; rowPoints?: number[] }) => void;
  onUpdateCategory: (categoryId: string, patch: { name?: string; icon?: string; color?: string }) => void;
  onDeleteCategory: (categoryId: string) => void;
  onReorderCategories: (orderedCategoryIds: string[]) => void;
  onAddCard: (categoryId: string, card: Partial<Card>) => void;
  onUpdateCard: (categoryId: string, cardId: string, patch: Partial<Card>) => void;
  onDeleteCard: (categoryId: string, cardId: string) => void;
  onResetCard: (categoryId: string, cardId: string) => void;
  onImportCategories: (categories: Category[]) => Promise<string | null>;
}

const COLOR_PRESETS = ['#3b82f6', '#a855f7', '#ec4899', '#f59e0b', '#10b981', '#ef4444', '#06b6d4', '#6366f1'];
const ICON_PRESETS = ['🌍', '🧩', '🎯', '🎬', '🤝', '🧪', '🎵', '⚽', '🧠', '🔥', '🎲', '🎨'];
const CARD_TYPES: { value: CardType; label: string }[] = [
  { value: 'question', label: '❓ Pregunta' },
  { value: 'multiple_choice', label: '🔘 Pregunta con opciones (A/B/C/D)' },
  { value: 'ordering', label: '↕️ Ordenar (Todos los equipos)' },
  { value: 'metric', label: '📈 Métrica (Dibujar gráfica)' },
  { value: 'riddle', label: '🧩 Acertijo' },
  { value: 'challenge', label: '🎯 Miniprueba' },
  { value: 'speed', label: '⚡ Rapidez' },
  { value: 'creative', label: '🎭 Creatividad' },
];

export const BoardEditorPanel: React.FC<BoardEditorPanelProps> = ({
  room,
  adminToken,
  onUpdateRoomName,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onReorderCategories,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onResetCard,
  onImportCategories,
}) => {
  const [roomTitle, setRoomTitle] = React.useState(room.name);
  const [expandedCatId, setExpandedCatId] = React.useState<string | null>(
    room.categories[0]?.id ?? null
  );
  const [newCatName, setNewCatName] = React.useState('');
  const [newCatIcon, setNewCatIcon] = React.useState('🧠');
  const [newCatColor, setNewCatColor] = React.useState('#6366f1');
  const [newCatPoints, setNewCatPoints] = React.useState('100,200,300,400,500');
  const [editingCard, setEditingCard] = React.useState<{ categoryId: string; card: Card } | null>(null);
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [importMsg, setImportMsg] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cardImageInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setRoomTitle(room.name);
  }, [room.name]);

  const handleExport = async () => {
    try {
      const headers: Record<string, string> = {};
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      if (room.adminCode) headers['x-admin-code'] = room.adminCode;
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(room.id)}/export`, { headers });
      if (res.ok) {
        const fullBackup = await res.json();
        const blob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const slug = room.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || room.playerCode;
        a.download = `quizarena-${slug}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setImportMsg('✅ Backup completo descargado (incluye preguntas, equipos e imágenes).');
        setTimeout(() => setImportMsg(null), 4000);
        return;
      }
    } catch {
      // fallback to simple categories export
    }
    const dataStr = JSON.stringify(room.categories, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tablero-${room.playerCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const cats = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.categories) ? parsed.categories : null;
      if (!cats) {
        setImportMsg('Error: El JSON no contiene categorías válidas.');
      } else {
        const err = await onImportCategories(cats);
        setImportMsg(err ? `Error: ${err}` : '✅ Tablero e imágenes importados correctamente.');
      }
    } catch {
      setImportMsg('Error: El archivo no es un JSON válido.');
    }
    e.target.value = '';
    setTimeout(() => setImportMsg(null), 4000);
  };

  const handleLocalImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingCard) return;
    setUploadingImage(true);
    setUploadError(null);
    try {
      const url = await uploadLocalCardImage(file, {
        adminToken,
        adminCode: room.adminCode,
      });
      setEditingCard((prev) =>
        prev ? { ...prev, card: { ...prev.card, imageUrl: url } } : null
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error al subir la imagen.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const pts = newCatPoints
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    onAddCategory({
      name: newCatName.trim(),
      icon: newCatIcon,
      color: newCatColor,
      rowPoints: pts.length > 0 ? pts : [100, 200, 300, 400, 500],
    });
    setNewCatName('');
  };

  const handleSaveCardEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard) return;
    const rawUrl = editingCard.card.imageUrl?.trim() || '';
    const finalUrl = rawUrl.startsWith('/uploads/') || rawUrl.startsWith('data:')
      ? rawUrl
      : normalizeExternalImageUrl(rawUrl);

    onUpdateCard(editingCard.categoryId, editingCard.card.id, {
      title: editingCard.card.title,
      prompt: editingCard.card.prompt,
      hint: editingCard.card.hint,
      answer: editingCard.card.answer,
      points: Number(editingCard.card.points) || 100,
      type: editingCard.card.type,
      timeLimitSeconds: Number(editingCard.card.timeLimitSeconds) || 0,
      imageUrl: finalUrl || '',
      metricConfig:
        editingCard.card.type === 'metric'
          ? editingCard.card.metricConfig || createDefaultMetricConfig()
          : undefined,
      multipleChoiceConfig:
        editingCard.card.type === 'multiple_choice'
          ? editingCard.card.multipleChoiceConfig || createDefaultMultipleChoiceConfig()
          : undefined,
      orderingConfig:
        editingCard.card.type === 'ordering'
          ? editingCard.card.orderingConfig || createDefaultOrderingConfig()
          : undefined,
    });
    setUploadError(null);
    setEditingCard(null);
  };

  return (
    <div className="space-y-5">
      {/* Room Name + Import/Export */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-extrabold uppercase text-slate-400 mb-1">
              Nombre de la Partida
            </label>
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => onUpdateRoomName(roomTitle)}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-bold text-white cursor-pointer"
          >
            Guardar título
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-bold text-slate-200 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-emerald-400" />
            Exportar Backup Completo (JSON + Imágenes)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-bold text-slate-200 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar Tablero (JSON)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          {importMsg && <span className="text-xs font-bold text-amber-300">{importMsg}</span>}
        </div>
      </div>

      {/* Add Category Form */}
      <form
        onSubmit={handleCreateCategory}
        className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3"
      >
        <div className="text-xs font-black uppercase tracking-wider text-indigo-300">
          + Añadir Nueva Columna / Categoría
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Ej. Deportes, Ciencia..."
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="text"
            value={newCatPoints}
            onChange={(e) => setNewCatPoints(e.target.value)}
            placeholder="Puntos: 100,200,300,400,500"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newCatName.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-2 text-sm font-extrabold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Crear Categoría
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 flex-wrap">
            {ICON_PRESETS.map((ic) => (
              <button
                key={ic}
                type="button"
                onClick={() => setNewCatIcon(ic)}
                className={`h-8 w-8 rounded-lg text-base flex items-center justify-center cursor-pointer border ${
                  newCatIcon === ic ? 'border-white bg-indigo-600/40' : 'border-slate-800 bg-slate-950'
                }`}
              >
                {ic}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {COLOR_PRESETS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setNewCatColor(col)}
                className={`h-6 w-6 rounded-full cursor-pointer border-2 ${
                  newCatColor === col ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>
        </div>
      </form>

      {/* Categories & Cards Accordion */}
      <div className="space-y-3">
        {room.categories.map((cat, catIdx) => {
          const isOpen = expandedCatId === cat.id;
          const moveCategory = (delta: -1 | 1) => {
            const targetIdx = catIdx + delta;
            if (targetIdx < 0 || targetIdx >= room.categories.length) return;
            const ids = room.categories.map((c) => c.id);
            const [moved] = ids.splice(catIdx, 1);
            ids.splice(targetIdx, 0, moved);
            onReorderCategories(ids);
          };
          return (
            <div
              key={cat.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden"
            >
              <div
                className="flex items-center justify-between gap-2 px-4 py-3 cursor-pointer hover:bg-slate-800/40 transition"
                onClick={() => setExpandedCatId(isOpen ? null : cat.id)}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[11px] font-mono font-black text-slate-500 w-5 text-center shrink-0">
                    #{catIdx + 1}
                  </span>
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg"
                    style={{ backgroundColor: `${cat.color}44`, border: `1.5px solid ${cat.color}` }}
                  >
                    {cat.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-white truncate">{cat.name}</div>
                    <div className="text-xs text-slate-400">{cat.cards.length} tarjetas</div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {room.categories.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={catIdx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveCategory(-1);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-25 cursor-pointer"
                        title="Mover categoría antes (izquierda en el tablero)"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={catIdx === room.categories.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveCategory(1);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-25 cursor-pointer"
                        title="Mover categoría después (derecha en el tablero)"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`¿Eliminar la categoría "${cat.name}" y todas sus tarjetas?`)) {
                          onDeleteCategory(cat.id);
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                      title="Eliminar categoría"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    </>
                  )}
                  {isOpen ? (
                    <ChevronUp className="h-5 w-5 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-slate-400" />
                  )}
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-slate-800 p-4 space-y-3 bg-slate-950/50">
                  {/* Category inline name/color edit */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={cat.name}
                      onChange={(e) => onUpdateCategory(cat.id, { name: e.target.value })}
                      className="flex-1 min-w-[160px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-white"
                    />
                    <input
                      type="text"
                      value={cat.icon}
                      onChange={(e) => onUpdateCategory(cat.id, { icon: e.target.value })}
                      className="w-14 text-center rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
                    />
                    <input
                      type="color"
                      value={cat.color}
                      onChange={(e) => onUpdateCategory(cat.id, { color: e.target.value })}
                      className="h-9 w-11 rounded-lg border border-slate-700 bg-slate-900 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => onAddCard(cat.id, {})}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Añadir Tarjeta
                    </button>
                  </div>

                  {/* Cards List */}
                  <div className="space-y-2">
                    {cat.cards.map((card) => (
                      <div
                        key={card.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 font-mono text-xs font-black text-amber-300">
                              {card.points} pts
                            </span>
                            <span className="font-bold text-sm text-white truncate">
                              {card.title}
                            </span>
                            {card.type === 'metric' && (
                              <span
                                title="Tarjeta de gráfica interactiva"
                                className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300"
                              >
                                <TrendingUp className="h-3 w-3" />
                                Métrica
                              </span>
                            )}
                            {card.type === 'multiple_choice' && (
                              <span
                                title="Pregunta con 4 opciones A/B/C/D"
                                className="inline-flex items-center gap-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300"
                              >
                                <ListChecks className="h-3 w-3" />
                                Opciones
                              </span>
                            )}
                            {card.type === 'ordering' && (
                              <span
                                title="Ordenar tarjetas (todos los equipos)"
                                className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 border border-violet-400/40 px-1.5 py-0.5 text-[10px] font-bold text-violet-300"
                              >
                                <ArrowUpDown className="h-3 w-3" />
                                Ordenar
                              </span>
                            )}
                            {card.imageUrl && (
                              <span
                                title="Esta tarjeta tiene imagen"
                                className="inline-flex items-center gap-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300"
                              >
                                <ImageIcon className="h-3 w-3" />
                                Img
                              </span>
                            )}
                            {card.status !== 'hidden' && (
                              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-400">
                                {card.status}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-400 line-clamp-2">{card.prompt}</p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {card.status !== 'hidden' && (
                            <button
                              type="button"
                              onClick={() => onResetCard(cat.id, card.id)}
                              className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-amber-300 cursor-pointer"
                              title="Volver a ocultar tarjeta"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingCard({ categoryId: cat.id, card: { ...card } })}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white transition cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCard(cat.id, card.id)}
                            className="rounded-lg bg-slate-800 hover:bg-rose-600 p-2 text-slate-400 hover:text-white transition cursor-pointer"
                            title="Eliminar tarjeta"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Card Edit Modal */}
      {editingCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveCardEdit}
            className="animate-pop-in w-full max-w-2xl rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3.5 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white">Editar Tarjeta</h3>
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Puntos
                </label>
                <input
                  type="number"
                  min={10}
                  step={10}
                  value={editingCard.card.points}
                  onChange={(e) =>
                    setEditingCard({
                      ...editingCard,
                      card: { ...editingCard.card, points: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono font-bold text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Tipo
                </label>
                <select
                  value={editingCard.card.type}
                  onChange={(e) => {
                    const nextType = e.target.value as CardType;
                    setEditingCard({
                      ...editingCard,
                      card: {
                        ...editingCard.card,
                        type: nextType,
                        metricConfig:
                          nextType === 'metric'
                            ? editingCard.card.metricConfig || createDefaultMetricConfig()
                            : editingCard.card.metricConfig,
                        multipleChoiceConfig:
                          nextType === 'multiple_choice'
                            ? editingCard.card.multipleChoiceConfig || createDefaultMultipleChoiceConfig()
                            : editingCard.card.multipleChoiceConfig,
                        orderingConfig:
                          nextType === 'ordering'
                            ? editingCard.card.orderingConfig || createDefaultOrderingConfig()
                            : editingCard.card.orderingConfig,
                      },
                    });
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                >
                  {CARD_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Tiempo (seg)
                </label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={editingCard.card.timeLimitSeconds ?? 45}
                  onChange={(e) =>
                    setEditingCard({
                      ...editingCard,
                      card: { ...editingCard.card, timeLimitSeconds: Number(e.target.value) },
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Título corto
              </label>
              <input
                type="text"
                value={editingCard.card.title}
                onChange={(e) =>
                  setEditingCard({
                    ...editingCard,
                    card: { ...editingCard.card, title: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Enunciado / Miniprueba / Acertijo (Visible al abrir)
              </label>
              <textarea
                rows={3}
                value={editingCard.card.prompt}
                onChange={(e) =>
                  setEditingCard({
                    ...editingCard,
                    card: { ...editingCard.card, prompt: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            {/* MULTIPLE CHOICE CONFIGURATOR (A, B, C, D) */}
            {editingCard.card.type === 'multiple_choice' && (() => {
              const mc: MultipleChoiceConfig =
                editingCard.card.multipleChoiceConfig || createDefaultMultipleChoiceConfig();
              const letters = ['A', 'B', 'C', 'D'];
              const updateOpt = (idx: number, val: string) => {
                const nextOpts = [...mc.options] as [string, string, string, string];
                nextOpts[idx] = val;
                setEditingCard((prev) =>
                  prev
                    ? {
                        ...prev,
                        card: {
                          ...prev.card,
                          multipleChoiceConfig: { ...mc, options: nextOpts },
                        },
                      }
                    : null
                );
              };
              const setCorrect = (idx: number) => {
                setEditingCard((prev) =>
                  prev
                    ? {
                        ...prev,
                        card: {
                          ...prev.card,
                          multipleChoiceConfig: { ...mc, correctIndex: idx },
                        },
                      }
                    : null
                );
              };
              return (
                <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                      <ListChecks className="h-4 w-4" />
                      4 Opciones (Marca cuál es la correcta)
                    </span>
                    <span className="text-[11px] font-bold text-emerald-300">
                      Correcta: {letters[mc.correctIndex]}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {[0, 1, 2, 3].map((idx) => {
                      const isRight = mc.correctIndex === idx;
                      return (
                        <div
                          key={idx}
                          className={`flex items-center gap-2 rounded-xl border p-1.5 ${
                            isRight
                              ? 'border-emerald-400/70 bg-emerald-950/40'
                              : 'border-slate-800 bg-slate-950/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setCorrect(idx)}
                            className={`h-8 w-8 shrink-0 rounded-lg text-xs font-black transition cursor-pointer ${
                              isRight
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                            title="Marcar como opción correcta"
                          >
                            {letters[idx]}
                          </button>
                          <input
                            type="text"
                            value={mc.options[idx] || ''}
                            onChange={(e) => updateOpt(idx, e.target.value)}
                            placeholder={`Texto de la opción ${letters[idx]}...`}
                            className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs sm:text-sm font-semibold text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setCorrect(idx)}
                            className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase cursor-pointer ${
                              isRight
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : 'bg-slate-800/80 text-slate-400 hover:text-white'
                            }`}
                          >
                            {isRight ? '✅ Correcta' : 'Elegir'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Si un equipo falla, la opción queda tachada y puedes rebotar a otro equipo a mitad de puntos hasta que queden 2 opciones (50%).
                  </p>
                </div>
              );
            })()}

            {/* ORDERING CONFIGURATOR (All teams sort items asc/desc by hidden points) */}
            {editingCard.card.type === 'ordering' && (() => {
              const oc: OrderingConfig =
                editingCard.card.orderingConfig || createDefaultOrderingConfig();
              const updateOc = (patch: Partial<OrderingConfig>) => {
                setEditingCard((prev) =>
                  prev
                    ? {
                        ...prev,
                        card: {
                          ...prev.card,
                          orderingConfig: { ...oc, ...patch },
                        },
                      }
                    : null
                );
              };
              const updateItem = (idx: number, field: 'name' | 'value', raw: string) => {
                const nextItems = oc.items.map((it, i) =>
                  i === idx
                    ? { ...it, [field]: field === 'name' ? raw : raw === '' ? 0 : Number(raw) }
                    : it
                );
                updateOc({ items: nextItems });
              };
              const addItem = () => {
                updateOc({
                  items: [
                    ...oc.items,
                    {
                      id: `ord-${Date.now().toString(36)}-${oc.items.length}`,
                      name: `Elemento ${oc.items.length + 1}`,
                      value: 50,
                    },
                  ],
                });
              };
              const removeItem = (idx: number) => {
                if (oc.items.length <= 2) return;
                updateOc({ items: oc.items.filter((_, i) => i !== idx) });
              };

              return (
                <div className="rounded-2xl border border-violet-500/40 bg-violet-950/20 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                      <ArrowUpDown className="h-4 w-4" />
                      Lista a Ordenar (Todos los equipos a la vez)
                    </span>
                    <button
                      type="button"
                      onClick={() => updateOc(createDefaultOrderingConfig())}
                      className="rounded-lg border border-violet-500/40 bg-violet-950/70 hover:bg-violet-900/70 px-2.5 py-1 text-[11px] font-bold text-violet-200 cursor-pointer"
                    >
                      Cargar ejemplo Empresas
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Sentido del orden
                      </label>
                      <select
                        value={oc.direction}
                        onChange={(e) =>
                          updateOc({ direction: e.target.value === 'asc' ? 'asc' : 'desc' })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        <option value="asc">⬆️ Ascendente (de menor a mayor)</option>
                        <option value="desc">⬇️ Descendente (de mayor a menor)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Unidad al revelar (ej. pts, M€, años)
                      </label>
                      <input
                        type="text"
                        value={oc.unit || ''}
                        onChange={(e) => updateOc({ unit: e.target.value })}
                        placeholder="pts"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-400">
                        Nombre (visible) → Puntuación real (oculta hasta revelar)
                      </span>
                      <button
                        type="button"
                        onClick={addItem}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Añadir elemento
                      </button>
                    </div>

                    <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                      {oc.items.map((it, idx) => (
                        <div
                          key={it.id}
                          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1.5"
                        >
                          <span className="w-5 text-center text-[11px] font-mono text-slate-500 shrink-0">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={it.name}
                            onChange={(e) => updateItem(idx, 'name', e.target.value)}
                            placeholder="Nombre (ej. Apple, Zara...)"
                            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white"
                          />
                          <input
                            type="number"
                            step="any"
                            value={it.value ?? 0}
                            onChange={(e) => updateItem(idx, 'value', e.target.value)}
                            placeholder="Puntos"
                            className="w-24 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono font-bold text-amber-300"
                          />
                          {oc.items.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeItem(idx)}
                              className="rounded p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                              title="Eliminar elemento"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400">
                    Los jugadores solo verán los nombres barajados aleatoriamente y tendrán que ordenarlos. Al revelar, se muestran las puntuaciones reales y el ranking de todos los equipos.
                  </p>
                </div>
              );
            })()}

            {/* METRIC GRAPH CONFIGURATOR (only shown when type === 'metric') */}
            {editingCard.card.type === 'metric' && (() => {
              const mc: MetricConfig = editingCard.card.metricConfig || createDefaultMetricConfig();
              const updateMc = (patch: Partial<MetricConfig>) => {
                setEditingCard((prev) =>
                  prev
                    ? {
                        ...prev,
                        card: {
                          ...prev.card,
                          metricConfig: { ...mc, ...patch },
                        },
                      }
                    : null
                );
              };
              const updatePoint = (idx: number, field: 'label' | 'value', raw: string) => {
                const nextPts = mc.points.map((pt, i) =>
                  i === idx
                    ? {
                        ...pt,
                        [field]: field === 'label' ? raw : raw === '' ? 0 : Number(raw),
                      }
                    : pt
                );
                updateMc({ points: nextPts });
              };
              const addPoint = () => {
                const last = mc.points[mc.points.length - 1];
                const lastNum = Number(last?.label);
                const nextLabel = Number.isFinite(lastNum) && last?.label.trim() !== ''
                  ? String(lastNum + 1)
                  : `P${mc.points.length + 1}`;
                updateMc({
                  points: [...mc.points, { label: nextLabel, value: Number(last?.value ?? 50) }],
                });
              };
              const removePoint = (idx: number) => {
                if (mc.points.length <= 3) return;
                const nextPts = mc.points.filter((_, i) => i !== idx);
                const nextReveal = Math.min(mc.revealCount, nextPts.length - 1);
                updateMc({ points: nextPts, revealCount: Math.max(1, nextReveal) });
              };

              return (
                <div className="rounded-2xl border border-cyan-500/40 bg-cyan-950/20 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4" />
                      Configuración de Gráfica (Métrica)
                    </div>
                    <button
                      type="button"
                      onClick={() => updateMc(createDefaultMetricConfig())}
                      className="rounded-lg border border-cyan-500/40 bg-cyan-950/70 hover:bg-cyan-900/70 px-2.5 py-1 text-[11px] font-bold text-cyan-200 cursor-pointer"
                    >
                      Cargar ejemplo Bitcoin
                    </button>
                  </div>

                  {/* Settings row: Unit, Threshold %, YMin, YMax */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Unidad (ej. $, %, M)
                      </label>
                      <input
                        type="text"
                        value={mc.unit || ''}
                        onChange={(e) => updateMc({ unit: e.target.value })}
                        placeholder="$"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Exactitud mín. (%)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={mc.passThreshold ?? 70}
                        onChange={(e) => updateMc({ passThreshold: Number(e.target.value) || 70 })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Eje Y Mín (opc.)
                      </label>
                      <input
                        type="number"
                        placeholder="Auto"
                        value={mc.yMin ?? ''}
                        onChange={(e) =>
                          updateMc({ yMin: e.target.value === '' ? null : Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Eje Y Máx (opc.)
                      </label>
                      <input
                        type="number"
                        placeholder="Auto"
                        value={mc.yMax ?? ''}
                        onChange={(e) =>
                          updateMc({ yMax: e.target.value === '' ? null : Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  </div>

                  {/* Reveal split slider */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-slate-300">
                        Visible para el jugador hasta:{' '}
                        <strong className="text-amber-300">
                          {mc.points[mc.revealCount - 1]?.label ?? ''}
                        </strong>{' '}
                        ({mc.revealCount} visibles / {mc.points.length - mc.revealCount} a dibujar)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, mc.points.length - 1)}
                      value={mc.revealCount}
                      onChange={(e) => updateMc({ revealCount: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  {/* Data points table */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-400">
                        Valores reales por periodo (Eje X → Valor Y)
                      </span>
                      <button
                        type="button"
                        onClick={addPoint}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Añadir año/punto
                      </button>
                    </div>

                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                      {mc.points.map((pt, idx) => {
                        const isVisible = idx < mc.revealCount;
                        return (
                          <div
                            key={idx}
                            className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${
                              isVisible
                                ? 'border-cyan-500/30 bg-cyan-950/30'
                                : 'border-amber-500/30 bg-amber-950/20'
                            }`}
                          >
                            <span
                              className={`w-16 shrink-0 text-[10px] font-extrabold uppercase ${
                                isVisible ? 'text-cyan-300' : 'text-amber-300'
                              }`}
                            >
                              {isVisible ? 'Visible' : 'A dibujar'}
                            </span>
                            <input
                              type="text"
                              value={pt.label}
                              onChange={(e) => updatePoint(idx, 'label', e.target.value)}
                              placeholder="Año"
                              className="w-24 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white"
                            />
                            <input
                              type="number"
                              step="any"
                              value={pt.value ?? 0}
                              onChange={(e) => updatePoint(idx, 'value', e.target.value)}
                              placeholder="Valor real"
                              className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono font-bold text-emerald-300"
                            />
                            {mc.points.length > 3 && (
                              <button
                                type="button"
                                onClick={() => removePoint(idx)}
                                className="rounded p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                                title="Eliminar punto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Preview Chart */}
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Vista previa (Azul = visible · Verde punteado = real que deberán adivinar)
                    </div>
                    <MetricChart config={mc} previewOnly={true} />
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="block text-[11px] font-bold uppercase text-emerald-300 mb-1">
                Respuesta / Notas del Admin (Secreta hasta revelarla)
              </label>
              <textarea
                rows={2}
                value={editingCard.card.answer}
                onChange={(e) =>
                  setEditingCard({
                    ...editingCard,
                    card: { ...editingCard.card, answer: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-emerald-500/40 bg-slate-950 px-3 py-2 text-sm text-emerald-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Pista (Opcional)
              </label>
              <input
                type="text"
                value={editingCard.card.hint || ''}
                onChange={(e) =>
                  setEditingCard({
                    ...editingCard,
                    card: { ...editingCard.card, hint: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>

            {/* Local Image Upload + Preview + Optional URL */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase text-indigo-300 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  Imagen de la Tarjeta (Opcional)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => cardImageInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                  >
                    {uploadingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {uploadingImage ? 'Subiendo...' : 'Subir desde mi equipo / móvil'}
                  </button>
                  {editingCard.card.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCard({
                          ...editingCard,
                          card: { ...editingCard.card, imageUrl: '' },
                        })
                      }
                      className="rounded-lg bg-rose-950/80 hover:bg-rose-800 border border-rose-500/40 px-2.5 py-1.5 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
                <input
                  ref={cardImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLocalImagePicked}
                  className="hidden"
                />
              </div>

              {uploadError && (
                <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-xs font-semibold text-rose-200">
                  {uploadError}
                </div>
              )}

              {editingCard.card.imageUrl && (
                <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 flex justify-center max-h-44">
                  <img
                    src={
                      editingCard.card.imageUrl.startsWith('/uploads/') ||
                      editingCard.card.imageUrl.startsWith('data:')
                        ? editingCard.card.imageUrl
                        : normalizeExternalImageUrl(editingCard.card.imageUrl)
                    }
                    alt="Vista previa"
                    className="max-h-44 object-contain"
                  />
                </div>
              )}

              <div>
                <input
                  type="text"
                  placeholder="O pega una URL externa (Google Drive soportado automáticamente)"
                  value={editingCard.card.imageUrl || ''}
                  onChange={(e) =>
                    setEditingCard({
                      ...editingCard,
                      card: { ...editingCard.card, imageUrl: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 placeholder:text-slate-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-2 text-xs font-black text-white cursor-pointer"
              >
                <Check className="h-4 w-4" />
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
