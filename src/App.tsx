import type { User } from '@supabase/supabase-js';
import { Loader2, UploadCloud, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  dismissGeminiOnboardingForSession,
  GeminiOnboardingModal,
  isGeminiOnboardingDismissed,
} from './components/ai/GeminiSetupGuide';
import { AuthScreen, AuthSheet } from './components/auth/AuthSheet';
import { AppHeader } from './components/layout/AppHeader';
import { BottomNav } from './components/layout/BottomNav';
import { ProfileSheet } from './components/layout/ProfileSheet';
import type {
  AppTab,
  DailyHabitLog,
  ExerciseLog,
  FinanceTx,
  MealLog,
  MealPlanSlot,
  ScheduleBlock,
  SleepLog,
  UserProfileRecord,
  WardrobeItem,
  WorkoutSplit,
} from './data/models/types';
import {
  clearCurrentUserCache,
  ensureKairoDatabaseReady,
  kairoRepos,
  setActiveSupabaseUser,
} from './data/repositories';
import { getMondayBasedDayIndex, getTodayIso } from './data/services/dateUtils';
import { isGeminiConfigured } from './data/services/geminiClient';
import { isSupabaseConfigured, supabase } from './data/supabase/client';
import {
  getLocalDataSummary,
  hasMigratedForUser,
  markMigratedForUser,
  migrateLocalDataToSupabase,
} from './data/supabase/migration';
import { markSyncOfflineCache, setSyncing } from './data/supabase/syncStatus';
import { GymScreen } from './features/gym/GymScreen';
import { HorarioScreen } from './features/horario/HorarioScreen';
import { HoyScreen } from './features/hoy/HoyScreen';
import { HubScreen, type HubSection } from './features/hub/HubScreen';
import { MacrosScreen } from './features/macros/MacrosScreen';

interface KairoSnapshot {
  profile: UserProfileRecord;
  habits: DailyHabitLog;
  sleepLog: SleepLog | null;
  allBlocks: ScheduleBlock[];
  splits: WorkoutSplit[];
  todayExerciseLogs: ExerciseLog[];
  allExerciseLogs: ExerciseLog[];
  mealSlots: MealPlanSlot[];
  todayMeals: MealLog[];
  wardrobe: WardrobeItem[];
  financeTxs: FinanceTx[];
}

function getInitialTabFromUrl(): AppTab {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tab');
  if (t === 'hoy' || t === 'horario' || t === 'gym' || t === 'macros' || t === 'hub') {
    return t;
  }
  return 'hoy';
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTabFromUrl);
  const [hubSection, setHubSection] = useState<HubSection>('moda');
  const [profileOpen, setProfileOpen] = useState(false);
  const [focusGeminiOnOpen, setFocusGeminiOnOpen] = useState(false);
  const [geminiOnboardingOpen, setGeminiOnboardingOpen] = useState(false);
  const geminiPromptCheckedRef = useRef<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [showMigrateBanner, setShowMigrateBanner] = useState(false);
  const [hasLocalData, setHasLocalData] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [data, setData] = useState<KairoSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const checkMigrationOffer = useCallback(async (user: User | null) => {
    if (!user) {
      setHasLocalData(false);
      setShowMigrateBanner(false);
      return;
    }
    const summary = await getLocalDataSummary();
    const pending = summary.hasData && !hasMigratedForUser(user.id);
    setHasLocalData(pending);
    setShowMigrateBanner(pending);
  }, []);

  const loadSnapshot = useCallback(async () => {
    // Cuando Supabase está configurado y no hay sesión activa, no se carga ni se muestra data principal
    if (isSupabaseConfigured && !authUser) {
      setData(null);
      setError(null);
      return;
    }

    try {
      await ensureKairoDatabaseReady();
      if (isSupabaseConfigured && authUser) {
        setSyncing();
      }
      const today = getTodayIso();
      const [
        profile,
        habits,
        sleepLog,
        allBlocks,
        splits,
        todayExerciseLogs,
        allExerciseLogs,
        mealSlots,
        todayMeals,
        wardrobe,
        financeTxs,
      ] = await Promise.all([
        kairoRepos.profile.get(),
        kairoRepos.habits.getOrCreate(today),
        kairoRepos.sleep.getByDate(today),
        kairoRepos.schedule.listAll(),
        kairoRepos.workout.listSplits(),
        kairoRepos.workout.listLogsByDate(today),
        kairoRepos.workout.listAllLogs(60),
        kairoRepos.nutrition.listSlots(),
        kairoRepos.nutrition.listMealsByDate(today),
        kairoRepos.wardrobe.listAll(),
        kairoRepos.finance.listAll(),
      ]);

      if (!profile) {
        throw new Error(
          isSupabaseConfigured
            ? 'No se pudo cargar tu perfil desde Supabase ni desde la caché local.'
            : 'No se pudo cargar UserProfile desde IndexedDB.'
        );
      }

      setData({
        profile,
        habits,
        sleepLog,
        allBlocks,
        splits,
        todayExerciseLogs,
        allExerciseLogs,
        mealSlots,
        todayMeals,
        wardrobe,
        financeTxs,
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inicializando almacenamiento.');
    }
  }, [authUser]);

  // Inicializa la sesión de Supabase y aísla/purga cachés al cambiar de cuenta o cerrar sesión
  useEffect(() => {
    if (!supabase) {
      void setActiveSupabaseUser(null);
      setAuthReady(true);
      return;
    }

    let mounted = true;

    const applySessionUser = async (user: User | null) => {
      await setActiveSupabaseUser(user?.id ?? null);
      if (!mounted) return;
      setAuthUser(user);
      if (!user) {
        setData(null);
        setError(null);
      }
      await checkMigrationOffer(user);
    };

    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      await applySessionUser(session?.user ?? null);
      if (mounted) setAuthReady(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      void applySessionUser(nextUser);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [checkMigrationOffer]);

  // Refresca el estado de sync al perder/recuperar conexión
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const onOffline = () => markSyncOfflineCache(false);
    const onOnline = () => {
      if (authUser) {
        void loadSnapshot();
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [authUser, loadSnapshot]);

  useEffect(() => {
    if (!authReady) return;
    if (isSupabaseConfigured && !authUser) return;
    void loadSnapshot();
  }, [authReady, authUser, loadSnapshot]);

  // Aviso + mini-tutorial de Gemini API al iniciar sesión (una sola vez por sesión/usuario si no hay key)
  useEffect(() => {
    if (!authReady || !data) return;
    if (isSupabaseConfigured && !authUser) return;
    const sessionKey = authUser?.id ?? 'local';
    if (geminiPromptCheckedRef.current === sessionKey) return;
    geminiPromptCheckedRef.current = sessionKey;
    if (!isGeminiConfigured() && !isGeminiOnboardingDismissed()) {
      setGeminiOnboardingOpen(true);
    }
  }, [authReady, authUser, data]);

  const openProfileForGemini = () => {
    setGeminiOnboardingOpen(false);
    setFocusGeminiOnOpen(true);
    setProfileOpen(true);
  };

  const handleMigrateLocal = async () => {
    if (!authUser || migrating) return;
    setMigrating(true);
    try {
      const { migratedCount } = await migrateLocalDataToSupabase(authUser.id);
      setShowMigrateBanner(false);
      setHasLocalData(false);
      await loadSnapshot();
      showToast(`Migración completa: ${migratedCount} registros sincronizados.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo migrar los datos locales.');
    } finally {
      setMigrating(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await clearCurrentUserCache();
    await supabase.auth.signOut();
    await setActiveSupabaseUser(null);
    setAuthUser(null);
    setData(null);
    setShowMigrateBanner(false);
    setHasLocalData(false);
    setProfileOpen(false);
    geminiPromptCheckedRef.current = null;
  };

  const handleTabChange = (tab: AppTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // Esperando estado inicial de autenticación
  if (!authReady) {
    return (
      <div className="kairo-viewport">
        <div
          className="kairo-shell"
          style={{ alignItems: 'center', justifyContent: 'center', gap: 10 }}
        >
          <div className="kairo-brand-row">
            <span className="kairo-wordmark" style={{ fontSize: 24 }}>
              Kairo
            </span>
            <span className="kairo-dot" />
          </div>
          <span className="kairo-sub" style={{ fontSize: 12.5 }}>
            Verificando sesión…
          </span>
        </div>
      </div>
    );
  }

  // Gate obligatorio: con Supabase configurado y sin sesión activa se bloquea la app principal
  if (isSupabaseConfigured && !authUser) {
    return (
      <AuthScreen
        onAuthSuccess={async () => {
          showToast('Sesión iniciada.');
        }}
      />
    );
  }

  if (error) {
    return (
      <div className="kairo-viewport">
        <div className="kairo-shell" style={{ justifyContent: 'center', padding: 24, gap: 12 }}>
          <div className="kairo-card">
            <h1 className="kairo-title-md">Error de sincronización</h1>
            <p className="kairo-sub">{error}</p>
            <button type="button" className="kairo-btn kairo-btn-primary" onClick={loadSnapshot}>
              Reintentar
            </button>
            {authUser && (
              <button type="button" className="kairo-btn kairo-btn-danger" onClick={handleSignOut}>
                Cerrar sesión
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="kairo-viewport">
        <div
          className="kairo-shell"
          style={{ alignItems: 'center', justifyContent: 'center', gap: 10 }}
        >
          <div className="kairo-brand-row">
            <span className="kairo-wordmark" style={{ fontSize: 24 }}>
              Kairo
            </span>
            <span className="kairo-dot" />
          </div>
          <span className="kairo-sub" style={{ fontSize: 12.5 }}>
            {authUser ? 'Sincronizando con Supabase…' : 'Preparando base local…'}
          </span>
        </div>
      </div>
    );
  }

  const todayBlocks = data.allBlocks.filter(
    (b) => b.diaSemana === getMondayBasedDayIndex(new Date())
  );

  return (
    <div className="kairo-viewport">
      <div className="kairo-shell">
        <AppHeader
          fechaInicioCiclo={data.profile.fechaInicioCiclo}
          onOpenProfile={() => {
            setFocusGeminiOnOpen(false);
            setProfileOpen(true);
          }}
        />

        <main className="kairo-main">
          {toast && (
            <div
              className="kairo-badge"
              style={{
                alignSelf: 'flex-start',
                color: 'var(--accent-primary)',
                background: 'var(--accent-primary-soft)',
                borderColor: 'rgba(226, 241, 99, 0.28)',
                whiteSpace: 'normal',
                lineHeight: 1.3,
              }}
            >
              {toast}
            </div>
          )}

          {/* Oferta opcional solo si existen datos locales legacy pendientes para este usuario */}
          {authUser && showMigrateBanner && hasLocalData && (
            <div
              className="kairo-card kairo-card-compact"
              style={{
                background: 'rgba(226, 241, 99, 0.06)',
                borderColor: 'rgba(226, 241, 99, 0.3)',
                gap: 10,
              }}
            >
              <div className="kairo-row-between" style={{ alignItems: 'flex-start' }}>
                <div className="kairo-stack-xs" style={{ gap: 2 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                    Detectamos datos locales previos en este dispositivo
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    ¿Quieres migrarlos a tu cuenta ({authUser.email})?
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Descartar aviso"
                  onClick={() => {
                    markMigratedForUser(authUser.id);
                    setShowMigrateBanner(false);
                    setHasLocalData(false);
                  }}
                  style={{ color: 'var(--text-tertiary)', padding: 4 }}
                >
                  <X size={15} />
                </button>
              </div>
              <button
                type="button"
                className="kairo-btn kairo-btn-accent kairo-btn-sm"
                disabled={migrating}
                onClick={handleMigrateLocal}
              >
                {migrating ? (
                  <>
                    <Loader2 size={14} className="kairo-spin" /> Migrando datos…
                  </>
                ) : (
                  <>
                    <UploadCloud size={14} /> Migrar mis datos locales a mi cuenta
                  </>
                )}
              </button>
            </div>
          )}

          {activeTab === 'hoy' && (
            <HoyScreen
              profile={data.profile}
              habits={data.habits}
              sleepLog={data.sleepLog}
              todayMeals={data.todayMeals}
              todayBlocks={todayBlocks}
              onOpenGrooming={() => {
                setHubSection('grooming');
                setActiveTab('hub');
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
              }}
              onRefresh={loadSnapshot}
            />
          )}
          {activeTab === 'horario' && (
            <HorarioScreen allBlocks={data.allBlocks} onRefresh={loadSnapshot} />
          )}
          {activeTab === 'gym' && (
            <GymScreen
              profile={data.profile}
              authUserId={authUser?.id ?? null}
              splits={data.splits}
              todayExerciseLogs={data.todayExerciseLogs}
              allExerciseLogs={data.allExerciseLogs}
              onOpenProfileGemini={openProfileForGemini}
              onRefresh={loadSnapshot}
            />
          )}
          {activeTab === 'macros' && (
            <MacrosScreen
              profile={data.profile}
              slots={data.mealSlots}
              todayMeals={data.todayMeals}
              onRefresh={loadSnapshot}
            />
          )}
          {activeTab === 'hub' && (
            <HubScreen
              profile={data.profile}
              habits={data.habits}
              authUserId={authUser?.id ?? null}
              initialSection={hubSection}
              wardrobe={data.wardrobe}
              financeTxs={data.financeTxs}
              onOpenProfileGemini={openProfileForGemini}
              onRefresh={loadSnapshot}
            />
          )}
        </main>

        <BottomNav activeTab={activeTab} onChange={handleTabChange} />

        <ProfileSheet
          open={profileOpen}
          focusGemini={focusGeminiOnOpen}
          profile={data.profile}
          authUserId={authUser?.id ?? null}
          authUserEmail={authUser?.email ?? null}
          hasLocalDataToMigrate={hasLocalData}
          migrating={migrating}
          onOpenAuth={() => setAuthOpen(true)}
          onSignOut={handleSignOut}
          onMigrateLocal={handleMigrateLocal}
          onClose={() => {
            setProfileOpen(false);
            setFocusGeminiOnOpen(false);
          }}
          onUpdated={loadSnapshot}
        />

        <GeminiOnboardingModal
          open={geminiOnboardingOpen}
          onOpenProfile={openProfileForGemini}
          onDismiss={() => {
            dismissGeminiOnboardingForSession();
            setGeminiOnboardingOpen(false);
          }}
        />

        {!isSupabaseConfigured && (
          <AuthSheet
            open={authOpen}
            onClose={() => setAuthOpen(false)}
            onAuthSuccess={async () => {
              showToast('Sesión iniciada.');
            }}
          />
        )}
      </div>
    </div>
  );
}
