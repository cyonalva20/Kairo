import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  Droplets,
  Footprints,
  ImagePlus,
  MessageSquareText,
  Moon,
  Pencil,
  Plus,
  Shirt,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Wallet,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ProgressBar } from '../../components/ui/ProgressBar';
import type {
  DailyHabitLog,
  FinanceTx,
  FinanceTxType,
  UserProfileRecord,
  WardrobeItem,
} from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import {
  createId,
  formatCurrency,
  getCurrentYearMonth,
  getTodayIso,
} from '../../data/services/dateUtils';
import { fileToResizedBase64, isGeminiConfigured } from '../../data/services/geminiClient';
import {
  GROOMING_DISCLAIMER,
  loadSavedGroomingState,
  resolveGroomingPhotoUrl,
  saveGroomingState,
  type GroomingPlanResult,
  type GroomingProfile,
} from '../../data/services/groomingAgent';
import {
  computeLocalFinanceAlerts,
  FINANCE_DISCLAIMER,
  loadFinanceAgentState,
} from '../../data/services/financeAgent';
import type { DetectedGarment, StylistProfileResult } from '../../data/services/stylistAgent';
import { FinanceChatSheet } from './FinanceChatSheet';
import { GroomingChatSheet } from './GroomingChatSheet';
import { StylistChatSheet } from './StylistChatSheet';

export type HubSection = 'moda' | 'grooming' | 'finanzas';

interface HubScreenProps {
  profile: UserProfileRecord;
  habits: DailyHabitLog;
  authUserId: string | null;
  initialSection?: HubSection;
  wardrobe: WardrobeItem[];
  financeTxs: FinanceTx[];
  onOpenProfileGemini: () => void;
  onRefresh: () => Promise<void>;
}

const EXPENSE_CATEGORIES = [
  'Comida',
  'Salidas',
  'Ropa',
  'Gym',
  'Transporte',
  'Otros',
] as const;

const INCOME_CATEGORIES = ['Ingreso principal', 'Freelance', 'Otros'] as const;

type LiquidityState = 'verde' | 'ambar' | 'rojo';

function computeLiquidity(presupuesto: number, gastosMes: number, yearMonth: string) {
  const [y, m] = yearMonth.split('-').map(Number);
  const now = new Date();
  const daysInMonth = new Date(y, m, 0).getDate();
  const isCurrentMonth = yearMonth === getCurrentYearMonth();
  const isPastMonth = yearMonth < getCurrentYearMonth();

  const currentDay = isCurrentMonth ? now.getDate() : isPastMonth ? daysInMonth : 1;
  const remainingDays = isPastMonth ? 1 : Math.max(1, daysInMonth - currentDay + 1);

  const restante = presupuesto - gastosMes;
  const margenDiario = Math.max(0, restante) / remainingDays;
  const idealDiario = presupuesto > 0 ? presupuesto / daysInMonth : 0;

  let estado: LiquidityState = 'verde';
  let label = 'Holgado';
  let detalle = 'Tu ritmo de gasto está controlado respecto a los días que quedan del mes.';

  if (presupuesto <= 0) {
    estado = 'ambar';
    label = 'Sin presupuesto';
    detalle = 'Configura tu presupuesto mensual para activar el semáforo.';
  } else if (restante <= 0) {
    estado = 'rojo';
    label = 'Freno de gasto';
    detalle = `Superaste el presupuesto mensual por ${formatCurrency(Math.abs(restante))}.`;
  } else if (margenDiario < idealDiario * 0.5) {
    estado = 'rojo';
    label = 'Freno de gasto';
    detalle = 'El margen diario restante cayó por debajo del 50% de tu ritmo ideal.';
  } else if (margenDiario < idealDiario * 0.9) {
    estado = 'ambar';
    label = 'Ritmo alto';
    detalle = 'Vas algo acelerado: modera gastos variables para cerrar el mes cómodo.';
  }

  return {
    daysInMonth,
    remainingDays,
    restante,
    margenDiario,
    idealDiario,
    estado,
    label,
    detalle,
  };
}

const LIGHT_COLOR: Record<LiquidityState, { hex: string; soft: string; border: string }> = {
  verde: {
    hex: 'var(--accent-income)',
    soft: 'var(--accent-income-soft)',
    border: 'rgba(74, 222, 128, 0.3)',
  },
  ambar: {
    hex: 'var(--accent-warning)',
    soft: 'var(--accent-warning-soft)',
    border: 'rgba(251, 191, 36, 0.32)',
  },
  rojo: {
    hex: 'var(--accent-expense)',
    soft: 'var(--accent-expense-soft)',
    border: 'rgba(248, 113, 113, 0.34)',
  },
};

export function HubScreen({
  profile,
  habits,
  authUserId,
  initialSection = 'moda',
  wardrobe,
  financeTxs,
  onOpenProfileGemini,
  onRefresh,
}: HubScreenProps) {
  const [section, setSection] = useState<HubSection>(initialSection);
  const [statusFlash, setStatusFlash] = useState<string | null>(null);

  // Grooming state (aislado por userId)
  const [groomingOpen, setGroomingOpen] = useState(false);
  const [groomingState, setGroomingState] = useState(() => loadSavedGroomingState(authUserId));
  const [groomingPhotoUrl, setGroomingPhotoUrl] = useState<string>('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const loaded = loadSavedGroomingState(authUserId);
    setGroomingState(loaded);
  }, [authUserId]);

  useEffect(() => {
    let active = true;
    const path = groomingState.plan?.fotoPath;
    if (!path) {
      setGroomingPhotoUrl('');
      return;
    }
    void resolveGroomingPhotoUrl(path).then((url) => {
      if (active) setGroomingPhotoUrl(url);
    });
    return () => {
      active = false;
    };
  }, [groomingState.plan?.fotoPath]);

  const patchHabits = async (patch: Partial<DailyHabitLog>) => {
    await kairoRepos.habits.upsert({ ...habits, ...patch });
    await onRefresh();
  };

  // Moda state
  const [stylistOpen, setStylistOpen] = useState(false);
  const [stylistMode, setStylistMode] = useState<'chat' | 'onboarding'>('chat');
  const [wardrobeSheetOpen, setWardrobeSheetOpen] = useState(false);
  const [selectedGarment, setSelectedGarment] = useState<WardrobeItem | null>(null);
  const [wardrobeFilter, setWardrobeFilter] = useState<string>('Todas');

  // Wardrobe form
  const [nombrePrenda, setNombrePrenda] = useState('');
  const [tipoPrenda, setTipoPrenda] = useState('Camiseta');
  const [colorPrenda, setColorPrenda] = useState('');
  const [cortePrenda, setCortePrenda] = useState('Relaxed');
  const [ocasionPrenda, setOcasionPrenda] = useState('Casual');
  const [notasEstilo, setNotasEstilo] = useState('');
  const [fotoPrenda, setFotoPrenda] = useState('');
  const garmentCameraRef = useRef<HTMLInputElement | null>(null);
  const garmentGalleryRef = useRef<HTMLInputElement | null>(null);

  // Finance state
  const [financeChatOpen, setFinanceChatOpen] = useState(false);
  const [financeAgentVersion, setFinanceAgentVersion] = useState(0);
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [budgetSheetOpen, setBudgetSheetOpen] = useState(false);
  const [budgetInput, setBudgetInput] = useState(String(profile.presupuestoMensual));
  const [selectedMonth, setSelectedMonth] = useState(getCurrentYearMonth());
  const [typeFilter, setTypeFilter] = useState<'todos' | FinanceTxType>('todos');

  // Finance form
  const [txTipo, setTxTipo] = useState<FinanceTxType>('gasto');
  const [txMonto, setTxMonto] = useState('');
  const [txCategoria, setTxCategoria] = useState<string>('Comida');
  const [txNota, setTxNota] = useState('');

  const aiActive = isGeminiConfigured();

  const flash = (msg: string) => {
    setStatusFlash(msg);
    window.setTimeout(() => {
      setStatusFlash((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Filtros de armario
  const wardrobeTypes = useMemo(() => {
    const unique = Array.from(new Set(wardrobe.map((w) => w.tipo))).sort();
    return ['Todas', ...unique];
  }, [wardrobe]);

  const filteredWardrobe = useMemo(
    () =>
      wardrobeFilter === 'Todas'
        ? wardrobe
        : wardrobe.filter((w) => w.tipo === wardrobeFilter),
    [wardrobe, wardrobeFilter]
  );

  // Cálculos financieros
  const availableBalance = useMemo(
    () =>
      financeTxs.reduce((acc, tx) => (tx.tipo === 'ingreso' ? acc + tx.monto : acc - tx.monto), 0),
    [financeTxs]
  );

  const monthTxs = useMemo(
    () => financeTxs.filter((tx) => tx.fecha.startsWith(selectedMonth)),
    [financeTxs, selectedMonth]
  );

  const filteredTxs = useMemo(
    () => (typeFilter === 'todos' ? monthTxs : monthTxs.filter((t) => t.tipo === typeFilter)),
    [monthTxs, typeFilter]
  );

  const monthIngresos = monthTxs
    .filter((t) => t.tipo === 'ingreso')
    .reduce((s, t) => s + t.monto, 0);
  const monthGastos = monthTxs
    .filter((t) => t.tipo === 'gasto')
    .reduce((s, t) => s + t.monto, 0);

  const liquidity = computeLiquidity(profile.presupuestoMensual, monthGastos, selectedMonth);
  const lightTheme = LIGHT_COLOR[liquidity.estado];

  const financeSummary = useMemo(() => {
    const saved = loadFinanceAgentState(authUserId);
    return computeLocalFinanceAlerts({
      txs: financeTxs,
      presupuestoMensual: profile.presupuestoMensual,
      goal: saved.goal,
      yearMonth: selectedMonth,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [financeTxs, profile.presupuestoMensual, selectedMonth, authUserId, financeAgentVersion]);

  // Handlers de Moda
  const handleGarmentPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await fileToResizedBase64(file, 720, 0.76);
      setFotoPrenda(compressed.previewDataUrl);
    } catch {
      flash('No se pudo procesar la foto.');
    }
  };

  const handleAddWardrobe = async (e: FormEvent) => {
    e.preventDefault();
    if (!nombrePrenda.trim()) return;
    await kairoRepos.wardrobe.upsert({
      id: createId('wd'),
      nombre: nombrePrenda.trim(),
      tipo: tipoPrenda.trim() || 'Prenda',
      color: colorPrenda.trim() || 'Negro',
      corte: cortePrenda.trim() || 'Regular',
      ocasion: ocasionPrenda.trim() || 'Casual',
      notasEstilo: notasEstilo.trim(),
      fotoBase64: fotoPrenda,
      fechaGuardado: getTodayIso(),
    });
    setNombrePrenda('');
    setColorPrenda('');
    setNotasEstilo('');
    setFotoPrenda('');
    setWardrobeSheetOpen(false);
    await onRefresh();
    flash('Prenda guardada en Mi Armario');
  };

  const handleSaveGarmentFromAI = async (garment: DetectedGarment, fotoBase64: string) => {
    await kairoRepos.wardrobe.upsert({
      id: createId('wd'),
      nombre: garment.nombre,
      tipo: garment.tipo,
      color: garment.color,
      corte: garment.corte,
      ocasion: garment.ocasion,
      notasEstilo: [garment.textura ? `Textura: ${garment.textura}.` : '', garment.notasEstilo]
        .filter(Boolean)
        .join(' '),
      fotoBase64,
      fechaGuardado: getTodayIso(),
    });
    await onRefresh();
    flash(`"${garment.nombre}" guardada en memoria`);
  };

  const handleApplyStyleProfile = async (perfil: StylistProfileResult) => {
    await kairoRepos.profile.update({
      estiloModa: perfil.estiloModa,
      paletaColores: perfil.paletaColores,
    });
    await onRefresh();
    flash('Perfil de estilo actualizado');
  };

  // Handlers de Finanzas
  const handleAddTx = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(txMonto);
    if (!amount || amount <= 0) return;
    await kairoRepos.finance.add({
      id: createId('tx'),
      fecha: getTodayIso(),
      tipo: txTipo,
      monto: amount,
      categoria: txCategoria.trim() || 'Otros',
      nota: txNota.trim(),
    });
    setTxMonto('');
    setTxNota('');
    setSelectedMonth(getCurrentYearMonth());
    setTxSheetOpen(false);
    await onRefresh();
    flash(txTipo === 'ingreso' ? 'Ingreso registrado' : 'Gasto registrado');
  };

  const handleSaveBudget = async (e: FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Number(budgetInput) || 0);
    await kairoRepos.profile.update({ presupuestoMensual: val });
    setBudgetSheetOpen(false);
    await onRefresh();
    flash('Presupuesto mensual actualizado');
  };

  return (
    <div className="kairo-screen-enter">
      {/* Cabecera */}
      <div className="kairo-section-head">
        <div className="kairo-stack-xs" style={{ gap: 2 }}>
          <span className="kairo-eyebrow">Más</span>
          <h1 className="kairo-title-lg">Hub</h1>
        </div>
        <div className="kairo-row" style={{ gap: 6 }}>
          {section === 'moda' && (
            <>
              <button
                type="button"
                className="kairo-btn kairo-btn-accent kairo-btn-sm"
                onClick={() => {
                  setStylistMode('chat');
                  setStylistOpen(true);
                }}
              >
                <MessageSquareText size={14} /> Estilista IA
              </button>
              <button
                type="button"
                className="kairo-btn kairo-btn-primary kairo-btn-sm"
                onClick={() => setWardrobeSheetOpen(true)}
              >
                <Plus size={15} /> Prenda
              </button>
            </>
          )}
          {section === 'grooming' && (
            <button
              type="button"
              className="kairo-btn kairo-btn-accent kairo-btn-sm"
              onClick={() => setGroomingOpen(true)}
            >
              <Sparkles size={14} /> Grooming IA
            </button>
          )}
          {section === 'finanzas' && (
            <>
              <button
                type="button"
                className="kairo-btn kairo-btn-accent kairo-btn-sm"
                onClick={() => setFinanceChatOpen(true)}
              >
                <Sparkles size={14} /> Asesor IA
              </button>
              <button
                type="button"
                className="kairo-btn kairo-btn-primary kairo-btn-sm"
                onClick={() => setTxSheetOpen(true)}
              >
                <Plus size={15} /> Movimiento
              </button>
            </>
          )}
        </div>
      </div>

      {statusFlash && (
        <div
          className="kairo-badge"
          style={{
            alignSelf: 'flex-start',
            color: 'var(--accent-food)',
            background: 'var(--accent-food-soft)',
            borderColor: 'rgba(52, 211, 153, 0.28)',
          }}
        >
          {statusFlash}
        </div>
      )}

      {/* Selector Moda / Grooming / Finanzas */}
      <div className="kairo-segmented" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={section === 'moda'}
          onClick={() => setSection('moda')}
          style={{ fontSize: 12.5 }}
        >
          <Shirt size={14} /> Moda
        </button>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={section === 'grooming'}
          onClick={() => setSection('grooming')}
          style={{ fontSize: 12.5 }}
        >
          <Sparkles size={14} /> Grooming
        </button>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={section === 'finanzas'}
          onClick={() => setSection('finanzas')}
          style={{ fontSize: 12.5 }}
        >
          <Wallet size={14} /> Finanzas
        </button>
      </div>

      {section === 'moda' ? (
        <>
          {/* Perfil de estilo */}
          <section className="kairo-card kairo-card-hero">
            <div className="kairo-row-between">
              <span className="kairo-eyebrow">Perfil de estilo</span>
              <span
                className="kairo-badge"
                style={{
                  padding: '2px 8px',
                  fontSize: 10,
                  color: aiActive ? 'var(--accent-primary)' : 'var(--accent-warning)',
                  background: aiActive ? 'var(--accent-primary-soft)' : 'var(--accent-warning-soft)',
                  borderColor: 'transparent',
                }}
              >
                {aiActive ? 'Gemini activo' : 'Demo'}
              </span>
            </div>
            <h2 className="kairo-title-md">{profile.estiloModa}</h2>
            <div className="kairo-row" style={{ gap: 8 }}>
              {profile.paletaColores.map((hex, i) => (
                <span
                  key={`${hex}-${i}`}
                  title={hex}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: hex,
                    border: '1px solid rgba(255,255,255,0.22)',
                  }}
                />
              ))}
              <span className="kairo-sub tabular" style={{ marginLeft: 'auto' }}>
                {wardrobe.length} prendas
              </span>
            </div>
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              style={{ width: '100%' }}
              onClick={() => {
                setStylistMode('onboarding');
                setStylistOpen(true);
              }}
            >
              <Wand2 size={14} color="var(--accent-primary)" />
              Entrevista de estilo y paleta IA
            </button>
          </section>

          {/* Filtros de Mi Armario */}
          <div className="kairo-section-head">
            <span className="kairo-eyebrow">Mi Armario</span>
          </div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {wardrobeTypes.map((tipo) => {
              const active = wardrobeFilter === tipo;
              return (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => setWardrobeFilter(tipo)}
                  className="kairo-badge"
                  style={{
                    minHeight: 32,
                    padding: '4px 12px',
                    background: active ? 'var(--text-primary)' : 'var(--bg-card)',
                    color: active ? '#09090b' : 'var(--text-secondary)',
                    borderColor: active ? 'var(--text-primary)' : 'var(--border-subtle)',
                  }}
                >
                  {tipo}
                </button>
              );
            })}
          </div>

          {/* Cuadrícula 2 columnas de Mi Armario */}
          {filteredWardrobe.length === 0 ? (
            <div className="kairo-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
              <p className="kairo-sub">No hay prendas en esta categoría.</p>
            </div>
          ) : (
            <div className="kairo-grid-2">
              {filteredWardrobe.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedGarment(item)}
                  className="kairo-card kairo-card-compact"
                  style={{ textAlign: 'left', padding: 10, gap: 8 }}
                >
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '4 / 3',
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {item.fotoBase64 ? (
                      <img
                        src={item.fotoBase64}
                        alt={item.nombre}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <Shirt size={26} color="var(--text-tertiary)" strokeWidth={1.5} />
                    )}
                  </div>

                  <div className="kairo-stack-xs" style={{ gap: 4 }}>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        lineHeight: 1.25,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.nombre}
                    </span>
                    <div className="kairo-row" style={{ flexWrap: 'wrap', gap: 4 }}>
                      <span className="kairo-badge" style={{ fontSize: 10, padding: '2px 6px' }}>
                        {item.tipo}
                      </span>
                      <span className="kairo-badge" style={{ fontSize: 10, padding: '2px 6px' }}>
                        {item.color}
                      </span>
                      <span className="kairo-badge" style={{ fontSize: 10, padding: '2px 6px' }}>
                        {item.corte}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : section === 'grooming' ? (
        <>
          {/* Skincare, Agua y Micro-hábitos sincronizados con habit_logs */}
          <section className="kairo-card kairo-card-hero">
            <div className="kairo-row-between">
              <div className="kairo-stack-xs" style={{ gap: 2 }}>
                <span className="kairo-eyebrow">Skincare, Agua y Hábitos</span>
                <span className="kairo-sub tabular">
                  Sincronizado con tu registro diario
                </span>
              </div>
              <span className="kairo-badge tabular" style={{ color: 'var(--accent-water)' }}>
                {habits.aguaMl} / {habits.aguaMetaMl} ml
              </span>
            </div>

            <div className="kairo-grid-2">
              <button
                type="button"
                className="kairo-card kairo-card-compact"
                onClick={() => patchHabits({ skincareAM: !habits.skincareAM })}
                style={{
                  textAlign: 'left',
                  background: habits.skincareAM ? 'var(--accent-primary-soft)' : 'var(--bg-elevated)',
                  borderColor: habits.skincareAM
                    ? 'rgba(226, 241, 99, 0.35)'
                    : 'var(--border-subtle)',
                }}
              >
                <div className="kairo-row-between">
                  <Sun
                    size={16}
                    color={habits.skincareAM ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
                  />
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: habits.skincareAM ? 'var(--accent-primary)' : 'transparent',
                      border: habits.skincareAM ? 'none' : '1px solid var(--border-strong)',
                      color: '#09090b',
                    }}
                  >
                    {habits.skincareAM && <Check size={13} strokeWidth={3} />}
                  </span>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Skincare AM</span>
              </button>

              <button
                type="button"
                className="kairo-card kairo-card-compact"
                onClick={() => patchHabits({ skincarePM: !habits.skincarePM })}
                style={{
                  textAlign: 'left',
                  background: habits.skincarePM ? 'var(--accent-sleep-soft)' : 'var(--bg-elevated)',
                  borderColor: habits.skincarePM
                    ? 'rgba(167, 139, 250, 0.35)'
                    : 'var(--border-subtle)',
                }}
              >
                <div className="kairo-row-between">
                  <Moon
                    size={16}
                    color={habits.skincarePM ? 'var(--accent-sleep)' : 'var(--text-tertiary)'}
                  />
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: habits.skincarePM ? 'var(--accent-sleep)' : 'transparent',
                      border: habits.skincarePM ? 'none' : '1px solid var(--border-strong)',
                      color: '#09090b',
                    }}
                  >
                    {habits.skincarePM && <Check size={13} strokeWidth={3} />}
                  </span>
                </div>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Skincare PM</span>
              </button>
            </div>

            <div className="kairo-stack-xs" style={{ gap: 7 }}>
              <div className="kairo-row-between">
                <div className="kairo-row" style={{ gap: 6 }}>
                  <Droplets size={15} color="var(--accent-water)" />
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Agua diaria</span>
                </div>
                <span className="tabular" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {(habits.aguaMl / 1000).toFixed(2)} / {(habits.aguaMetaMl / 1000).toFixed(2)} L
                </span>
              </div>
              <ProgressBar
                value={habits.aguaMl}
                max={habits.aguaMetaMl}
                color="var(--accent-water)"
              />
              <div className="kairo-row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => patchHabits({ aguaMl: Math.max(0, habits.aguaMl - 250) })}
                >
                  −250 ml
                </button>
                <button
                  type="button"
                  className="kairo-btn kairo-btn-primary kairo-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => patchHabits({ aguaMl: habits.aguaMl + 250 })}
                >
                  +250 ml
                </button>
                <button
                  type="button"
                  className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => patchHabits({ aguaMl: habits.aguaMl + 500 })}
                >
                  +500 ml
                </button>
              </div>
            </div>

            <div className="kairo-grid-2">
              <div className="kairo-card kairo-card-compact" style={{ background: 'var(--bg-elevated)' }}>
                <div className="kairo-row-between">
                  <Footprints size={14} color="var(--text-secondary)" />
                  <button
                    type="button"
                    className="kairo-badge tabular"
                    onClick={() => patchHabits({ pasos: habits.pasos + 1000 })}
                  >
                    +1k
                  </button>
                </div>
                <span className="tabular" style={{ fontSize: 17, fontWeight: 700 }}>
                  {habits.pasos.toLocaleString('es-ES')}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  Meta {habits.pasosMeta.toLocaleString('es-ES')} pasos
                </span>
              </div>

              <div className="kairo-card kairo-card-compact" style={{ background: 'var(--bg-elevated)' }}>
                <div className="kairo-row-between">
                  <Timer size={14} color="var(--accent-food)" />
                  <button
                    type="button"
                    className="kairo-badge tabular"
                    onClick={() => patchHabits({ cardioMin: habits.cardioMin + 10 })}
                  >
                    +10m
                  </button>
                </div>
                <span className="tabular" style={{ fontSize: 17, fontWeight: 700 }}>
                  {habits.cardioMin} min
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  Cardio diario
                </span>
              </div>
            </div>
          </section>

          {/* Tarjeta del Agente de Grooming */}
          <section className="kairo-card">
            <div className="kairo-row-between">
              <div className="kairo-stack-xs" style={{ gap: 2 }}>
                <span className="kairo-eyebrow">Agente de Grooming IA</span>
                <h2 className="kairo-title-md">Rostro, piel, aseo y cabello</h2>
              </div>
              <span
                className="kairo-badge"
                style={{
                  color: aiActive ? 'var(--accent-primary)' : 'var(--accent-warning)',
                  background: aiActive ? 'var(--accent-primary-soft)' : 'var(--accent-warning-soft)',
                  borderColor: 'transparent',
                }}
              >
                {aiActive ? 'Gemini activo' : 'Requiere key'}
              </span>
            </div>

            {groomingPhotoUrl && (
              <img
                src={groomingPhotoUrl}
                alt="Referencia privada de grooming"
                style={{
                  width: '100%',
                  maxHeight: 160,
                  objectFit: 'cover',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            )}

            <div className="kairo-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span className="kairo-badge">Piel: {groomingState.profile.tipoPiel}</span>
              <span className="kairo-badge">Brotes: {groomingState.profile.tendenciaBrotes}</span>
              <span className="kairo-badge">Rostro: {groomingState.profile.formaRostro}</span>
              <span className="kairo-badge">Cabello: {groomingState.profile.tipoCabello}</span>
            </div>

            {groomingState.plan ? (
              <div className="kairo-stack-xs" style={{ gap: 6 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-primary)', fontWeight: 600 }}>
                  Rutina guardada ({groomingState.plan.rutinaSkincare.am.length} pasos AM ·{' '}
                  {groomingState.plan.rutinaSkincare.pm.length} pasos PM)
                </span>
                {groomingState.plan.resumenRostroCabello && (
                  <p className="kairo-sub">{groomingState.plan.resumenRostroCabello}</p>
                )}
              </div>
            ) : (
              <p className="kairo-sub">
                Responde el cuestionario o envía una foto (solo en memoria por defecto) para crear
                tu rutina de skincare, cortes de cabello, aseo y barba.
              </p>
            )}

            <p style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.35 }}>
              {GROOMING_DISCLAIMER}
            </p>

            <button
              type="button"
              className="kairo-btn kairo-btn-accent"
              onClick={() => setGroomingOpen(true)}
            >
              <Sparkles size={15} />
              {groomingState.plan ? 'Ver / ajustar plan de Grooming' : 'Abrir Agente de Grooming'}
            </button>
          </section>
        </>
      ) : (
        <>
          {/* Semáforo de Liquidez */}
          <section
            className="kairo-card kairo-card-hero"
            style={{ borderColor: lightTheme.border }}
          >
            <div className="kairo-row-between">
              <div className="kairo-row" style={{ gap: 8 }}>
                {/* Indicador visual semáforo */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 7px',
                    borderRadius: 999,
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid var(--border-subtle)',
                  }}
                  aria-label={`Semáforo de liquidez: ${liquidity.label}`}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background:
                        liquidity.estado === 'rojo'
                          ? 'var(--accent-expense)'
                          : 'rgba(248,113,113,0.18)',
                    }}
                  />
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background:
                        liquidity.estado === 'ambar'
                          ? 'var(--accent-warning)'
                          : 'rgba(251,191,36,0.18)',
                    }}
                  />
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background:
                        liquidity.estado === 'verde'
                          ? 'var(--accent-income)'
                          : 'rgba(74,222,128,0.18)',
                    }}
                  />
                </div>
                <span
                  className="kairo-badge"
                  style={{
                    color: lightTheme.hex,
                    background: lightTheme.soft,
                    borderColor: 'transparent',
                  }}
                >
                  {liquidity.label}
                </span>
              </div>

              <button
                type="button"
                className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                onClick={() => {
                  setBudgetInput(String(profile.presupuestoMensual));
                  setBudgetSheetOpen(true);
                }}
              >
                <Pencil size={12} /> Presupuesto
              </button>
            </div>

            <div className="kairo-grid-2" style={{ marginTop: 2 }}>
              <div className="kairo-stack-xs" style={{ gap: 2 }}>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  Margen diario sugerido
                </span>
                <div
                  className="tabular"
                  style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1, color: lightTheme.hex }}
                >
                  {formatCurrency(liquidity.margenDiario)}
                </div>
                <span className="tabular" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {liquidity.remainingDays} días restantes
                </span>
              </div>

              <div className="kairo-stack-xs" style={{ gap: 2, textAlign: 'right' }}>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  Saldo disponible actual
                </span>
                <div className="tabular" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.15 }}>
                  {formatCurrency(availableBalance)}
                </div>
                <span className="tabular" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  +{formatCurrency(monthIngresos)} / −{formatCurrency(monthGastos)}
                </span>
              </div>
            </div>

            <div className="kairo-stack-xs" style={{ marginTop: 4 }}>
              <div className="kairo-row-between" style={{ fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Presupuesto del mes</span>
                <span className="tabular">
                  {formatCurrency(monthGastos)} / {formatCurrency(profile.presupuestoMensual)}
                </span>
              </div>
              <ProgressBar
                value={monthGastos}
                max={profile.presupuestoMensual}
                color={lightTheme.hex}
              />
            </div>

            <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
              {liquidity.detalle}
            </p>
          </section>

          {/* Tarjeta compacta de Alertas de la semana (datos reales de finance_tx) */}
          <section className="kairo-card kairo-card-compact" style={{ gap: 9 }}>
            <div className="kairo-row-between">
              <div className="kairo-row" style={{ gap: 6 }}>
                <AlertTriangle size={14} color="var(--accent-warning)" />
                <span className="kairo-eyebrow">Alertas de la semana</span>
              </div>
              <button
                type="button"
                className="kairo-badge"
                onClick={() => setFinanceChatOpen(true)}
                style={{
                  color: 'var(--accent-primary)',
                  background: 'var(--accent-primary-soft)',
                  borderColor: 'rgba(226, 241, 99, 0.24)',
                }}
              >
                <Sparkles size={11} /> Coach Financiero
              </button>
            </div>

            {financeSummary.alertas.length === 0 ? (
              <p className="kairo-sub" style={{ fontSize: 12 }}>
                Sin alertas por ahora. Registra tus movimientos en soles (S/) para detectar gastos
                hormiga o desvíos de ritmo.
              </p>
            ) : (
              <div className="kairo-stack-xs" style={{ gap: 6 }}>
                {financeSummary.alertas.slice(0, 3).map((alert) => {
                  const color =
                    alert.severity === 'danger'
                      ? 'var(--accent-expense)'
                      : alert.severity === 'warning'
                        ? 'var(--accent-warning)'
                        : 'var(--accent-food)';
                  const bg =
                    alert.severity === 'danger'
                      ? 'var(--accent-expense-soft)'
                      : alert.severity === 'warning'
                        ? 'var(--accent-warning-soft)'
                        : 'var(--accent-food-soft)';
                  return (
                    <div
                      key={alert.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: bg,
                        fontSize: 12,
                        lineHeight: 1.35,
                      }}
                    >
                      <strong style={{ color }}>{alert.titulo}: </strong>
                      <span style={{ color: 'var(--text-primary)' }}>{alert.detalle}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)', lineHeight: 1.3 }}>
              {FINANCE_DISCLAIMER}
            </span>
          </section>

          {/* Filtros de mes y tipo */}
          <div className="kairo-row" style={{ gap: 8 }}>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || getCurrentYearMonth())}
              aria-label="Filtrar por mes"
              style={{ width: 150, padding: '8px 10px', fontSize: 13 }}
            />
            <div
              className="kairo-segmented"
              style={{ flex: 1, gridTemplateColumns: 'repeat(3, 1fr)', padding: 3 }}
            >
              {(['todos', 'gasto', 'ingreso'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="kairo-segmented-btn"
                  data-active={typeFilter === t}
                  style={{ minHeight: 32, fontSize: 11.5 }}
                  onClick={() => setTypeFilter(t)}
                >
                  {t === 'todos' ? 'Todos' : t === 'gasto' ? 'Gastos' : 'Ingresos'}
                </button>
              ))}
            </div>
          </div>

          {/* Lista de movimientos */}
          <div className="kairo-stack-sm">
            {filteredTxs.length === 0 ? (
              <div className="kairo-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
                <p className="kairo-sub">Sin movimientos para este filtro.</p>
              </div>
            ) : (
              filteredTxs.map((tx) => {
                const isIncome = tx.tipo === 'ingreso';
                return (
                  <article key={tx.id} className="kairo-card kairo-card-compact">
                    <div className="kairo-row-between">
                      <div className="kairo-row" style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 12,
                            flexShrink: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: isIncome
                              ? 'var(--accent-income-soft)'
                              : 'var(--accent-expense-soft)',
                          }}
                        >
                          {isIncome ? (
                            <ArrowDownLeft size={16} color="var(--accent-income)" />
                          ) : (
                            <ArrowUpRight size={16} color="var(--accent-expense)" />
                          )}
                        </div>
                        <div className="kairo-stack-xs" style={{ gap: 2, minWidth: 0 }}>
                          <span style={{ fontSize: 14, fontWeight: 600 }}>{tx.categoria}</span>
                          <span
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-tertiary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {tx.nota ? `${tx.nota} · ${tx.fecha}` : tx.fecha}
                          </span>
                        </div>
                      </div>

                      <div className="kairo-row" style={{ gap: 6 }}>
                        <span
                          className="tabular"
                          style={{
                            fontSize: 14.5,
                            fontWeight: 700,
                            color: isIncome ? 'var(--accent-income)' : 'var(--text-primary)',
                          }}
                        >
                          {isIncome ? '+' : '−'}
                          {formatCurrency(tx.monto)}
                        </span>
                        <button
                          type="button"
                          aria-label="Eliminar movimiento"
                          onClick={async () => {
                            await kairoRepos.finance.remove(tx.id);
                            await onRefresh();
                          }}
                          style={{ color: 'var(--text-tertiary)', padding: 4 }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Sheet detalle de prenda */}
      <BottomSheet
        open={Boolean(selectedGarment)}
        title={selectedGarment?.nombre ?? 'Detalle de prenda'}
        onClose={() => setSelectedGarment(null)}
      >
        {selectedGarment && (
          <div className="kairo-stack-sm" style={{ gap: 12 }}>
            {selectedGarment.fotoBase64 ? (
              <img
                src={selectedGarment.fotoBase64}
                alt={selectedGarment.nombre}
                style={{
                  width: '100%',
                  maxHeight: 240,
                  objectFit: 'cover',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  height: 120,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Shirt size={36} color="var(--text-tertiary)" />
              </div>
            )}

            <div className="kairo-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span className="kairo-badge">{selectedGarment.tipo}</span>
              <span className="kairo-badge">{selectedGarment.color}</span>
              <span className="kairo-badge">{selectedGarment.corte}</span>
              <span className="kairo-badge">{selectedGarment.ocasion}</span>
              <span className="kairo-badge tabular">{selectedGarment.fechaGuardado}</span>
            </div>

            {selectedGarment.notasEstilo && (
              <div
                className="kairo-card kairo-card-compact"
                style={{ background: 'var(--bg-elevated)' }}
              >
                <span className="kairo-eyebrow">Notas de estilo</span>
                <p className="kairo-sub" style={{ color: 'var(--text-primary)' }}>
                  {selectedGarment.notasEstilo}
                </p>
              </div>
            )}

            <button
              type="button"
              className="kairo-btn kairo-btn-danger"
              onClick={async () => {
                await kairoRepos.wardrobe.remove(selectedGarment.id);
                setSelectedGarment(null);
                await onRefresh();
                flash('Prenda eliminada');
              }}
            >
              <Trash2 size={15} /> Eliminar prenda
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Sheet nueva prenda manual (con foto comprimida opcional) */}
      <BottomSheet
        open={wardrobeSheetOpen}
        title="Guardar prenda"
        onClose={() => setWardrobeSheetOpen(false)}
      >
        <form onSubmit={handleAddWardrobe} className="kairo-stack-sm" style={{ gap: 12 }}>
          <input
            ref={garmentCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={handleGarmentPhoto}
          />
          <input
            ref={garmentGalleryRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleGarmentPhoto}
          />

          {fotoPrenda && (
            <img
              src={fotoPrenda}
              alt="Vista previa"
              style={{
                width: '100%',
                maxHeight: 160,
                objectFit: 'cover',
                borderRadius: 'var(--radius-sm)',
              }}
            />
          )}

          <div className="kairo-grid-2">
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              onClick={() => garmentCameraRef.current?.click()}
            >
              <Camera size={14} /> Foto
            </button>
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              onClick={() => garmentGalleryRef.current?.click()}
            >
              <ImagePlus size={14} /> Galería
            </button>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Nombre</span>
            <input
              value={nombrePrenda}
              onChange={(e) => setNombrePrenda(e.target.value)}
              placeholder="Ej. Blazer minimalista negro"
              required
            />
          </label>
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Tipo</span>
              <input value={tipoPrenda} onChange={(e) => setTipoPrenda(e.target.value)} />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Color</span>
              <input
                value={colorPrenda}
                onChange={(e) => setColorPrenda(e.target.value)}
                placeholder="Negro"
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Corte</span>
              <input value={cortePrenda} onChange={(e) => setCortePrenda(e.target.value)} />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Ocasión</span>
              <input value={ocasionPrenda} onChange={(e) => setOcasionPrenda(e.target.value)} />
            </label>
          </div>
          <label className="kairo-field">
            <span className="kairo-label">Notas de estilo</span>
            <textarea
              rows={2}
              value={notasEstilo}
              onChange={(e) => setNotasEstilo(e.target.value)}
              placeholder="Cómo combinarla"
            />
          </label>
          <button type="submit" className="kairo-btn kairo-btn-primary">
            Guardar en armario
          </button>
        </form>
      </BottomSheet>

      {/* Sheet presupuesto mensual */}
      <BottomSheet
        open={budgetSheetOpen}
        title="Presupuesto mensual"
        onClose={() => setBudgetSheetOpen(false)}
      >
        <form onSubmit={handleSaveBudget} className="kairo-stack-sm" style={{ gap: 12 }}>
          <label className="kairo-field">
            <span className="kairo-label">Tope de gasto mensual (S/)</span>
            <input
              type="number"
              min="0"
              step="10"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              required
            />
          </label>
          <span className="kairo-sub">
            El semáforo de liquidez comparará tu presupuesto restante con los días que faltan para
            cerrar el mes.
          </span>
          <button type="submit" className="kairo-btn kairo-btn-accent">
            Guardar presupuesto
          </button>
        </form>
      </BottomSheet>

      {/* Sheet nuevo movimiento */}
      <BottomSheet
        open={txSheetOpen}
        title="Registrar movimiento"
        onClose={() => setTxSheetOpen(false)}
      >
        <form onSubmit={handleAddTx} className="kairo-stack-sm" style={{ gap: 12 }}>
          <div className="kairo-segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <button
              type="button"
              className="kairo-segmented-btn"
              data-active={txTipo === 'gasto'}
              onClick={() => {
                setTxTipo('gasto');
                setTxCategoria('Comida');
              }}
            >
              Gasto
            </button>
            <button
              type="button"
              className="kairo-segmented-btn"
              data-active={txTipo === 'ingreso'}
              onClick={() => {
                setTxTipo('ingreso');
                setTxCategoria('Ingreso principal');
              }}
            >
              Ingreso
            </button>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Monto (S/)</span>
            <input
              type="number"
              step="0.01"
              value={txMonto}
              onChange={(e) => setTxMonto(e.target.value)}
              required
            />
          </label>

          <div className="kairo-field">
            <span className="kairo-label">Categoría</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(txTipo === 'gasto' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((cat) => {
                const active = txCategoria === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    className="kairo-badge"
                    onClick={() => setTxCategoria(cat)}
                    style={{
                      minHeight: 34,
                      padding: '4px 11px',
                      background: active ? 'var(--text-primary)' : 'var(--bg-elevated)',
                      color: active ? '#09090b' : 'var(--text-secondary)',
                      borderColor: active ? 'var(--text-primary)' : 'var(--border-subtle)',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Nota</span>
            <input
              value={txNota}
              onChange={(e) => setTxNota(e.target.value)}
              placeholder="Detalle opcional"
            />
          </label>
          <button type="submit" className="kairo-btn kairo-btn-primary">
            Guardar movimiento
          </button>
        </form>
      </BottomSheet>

      {/* Chat con Estilista IA */}
      <StylistChatSheet
        open={stylistOpen}
        initialMode={stylistMode}
        profile={profile}
        wardrobe={wardrobe}
        onClose={() => setStylistOpen(false)}
        onApplyStyleProfile={handleApplyStyleProfile}
        onSaveGarment={handleSaveGarmentFromAI}
      />

      {/* Agente de Grooming IA */}
      <GroomingChatSheet
        open={groomingOpen}
        authUserId={authUserId}
        initialProfile={groomingState.profile}
        initialPlan={groomingState.plan}
        onClose={() => setGroomingOpen(false)}
        onOpenProfileGemini={onOpenProfileGemini}
        onSavePlan={async (nextProfile: GroomingProfile, nextPlan: GroomingPlanResult) => {
          const next = { profile: nextProfile, plan: nextPlan };
          setGroomingState(next);
          saveGroomingState(authUserId, next);
        }}
        onCreateScheduleBlocks={async (horaAM, horaPM) => {
          await kairoRepos.schedule.syncGroomingBlocks(horaAM, horaPM);
          await onRefresh();
          flash('Bloques Grooming AM/PM sincronizados en Horario');
        }}
        onSaveHabitReminder={async (note) => {
          await patchHabits({ notas: note });
          flash('Recordatorio guardado en hábitos de hoy');
        }}
      />

      {/* Coach Financiero IA */}
      <FinanceChatSheet
        open={financeChatOpen}
        authUserId={authUserId}
        txs={financeTxs}
        presupuestoMensual={profile.presupuestoMensual}
        onClose={() => setFinanceChatOpen(false)}
        onOpenProfileGemini={onOpenProfileGemini}
        onStateChanged={() => setFinanceAgentVersion((v) => v + 1)}
      />
    </div>
  );
}
