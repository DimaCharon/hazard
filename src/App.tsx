import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileAudio,
  Lightbulb,
  Megaphone,
  MicOff,
  Power,
  Radio,
  Settings,
  Share,
  ShieldAlert,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import {
  EngineSnapshot,
  PhraseId,
  SirenAudioEngine,
  SirenMode,
} from './audio/sirenEngine';
import { DagestanEagleSticker } from './components/DagestanEagleSticker';
import { HazardAlpanConsole } from './components/HazardAlpanConsole';
import { HazardSilverConsole } from './components/HazardSilverConsole';
import { K13Console } from './components/K13Console';
import { LiveHzReadout, LiveLedBar } from './components/LevelTelemetry';
import { ManSettingsPanel } from './components/ManSettingsPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  BrandWatermark,
  DEFAULT_FLAGS,
  FLAG_OPTIONS,
  FlagId,
  RegionFlags,
  SingleFlagSvg,
  SiteUrlLink,
} from './components/RegionFlags';
import { RotaryKnob } from './components/RotaryKnob';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useWakeLock } from './hooks/useWakeLock';
import {
  DEFAULT_MAN_CONFIG,
  type ManPresetConfig,
  SGU_LIST,
  SGU_SYSTEMS,
  type SguSystemId,
} from './types/sgu';

type TabId = 'siren' | 'modes' | 'light' | 'settings';
type LightMode = '' | 'r' | 'w' | 'a';
type UiTheme = 'hardware' | 'glass';
type ManSirenBehavior = 'toggle' | 'hold';
type ManStandbyStyle = 'siren' | 'wolf';

// Все разделы (СГУ, Свет, FX) открыты без кода и без переходов в Telegram.

const MODE_LABELS: Record<SirenMode, string> = {
  standby: 'STANDBY',
  hilo: 'HILO',
  yelp: 'YELP',
  wail: 'WAIL',
  pa: 'PA',
  radio: 'RADIO',
  phaser: 'PULSAR',
  melody: 'AUTO',
};

const ALT_MODE_MAP: Partial<Record<SirenMode, SirenMode>> = {
  hilo: 'wail',
  wail: 'yelp',
  yelp: 'phaser',
  phaser: 'yelp',
  melody: 'yelp',
};

const K13_MODES: SirenMode[] = ['wail', 'yelp', 'hilo', 'phaser'];

const DPS_PHRASES: { id: PhraseId; label: string; full: string }[] = [
  { id: 'obochina', label: 'К обочине!', full: 'К обочине прижимаемся!' },
  { id: 'vpravo_stop', label: 'Вправо, стоп!', full: 'Вправо прижимаемся, останавливаемся!' },
  { id: 'prizhatsa', label: 'Прижаться!', full: 'Вправо прижаться, остановиться!' },
  { id: 'ostanavlivaemsya', label: 'Остановка!', full: 'Останавливайся, разобьёшься!' },
  { id: 'strelyat', label: 'Стрелять!', full: 'Останавливаемся, стрелять будем!' },
];

const readCookie = (key: string): string | null => {
  try {
    const prefix = `${encodeURIComponent(key)}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // Ignore cookie errors
  }
  return null;
};

const writeCookie = (key: string, val: string): void => {
  try {
    document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(val)}; Max-Age=31536000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
};

const storage = {
  get(key: string): string | null {
    try {
      const ls = window.localStorage.getItem(key);
      if (ls !== null) return ls;
    } catch {
      // Ignore storage restrictions
    }
    try {
      const ss = window.sessionStorage.getItem(key);
      if (ss !== null) return ss;
    } catch {
      // Ignore
    }
    return readCookie(key);
  },
  set(key: string, val: string): void {
    try {
      window.localStorage.setItem(key, val);
    } catch {
      // Ignore
    }
    try {
      window.sessionStorage.setItem(key, val);
    } catch {
      // Ignore
    }
    writeCookie(key, val);
  },
};

export default function App() {
  const [sguSystem, setSguSystem] = useState<SguSystemId>(() => {
    const saved = storage.get('alpan_sgu') as SguSystemId | null;
    return saved && SGU_SYSTEMS[saved] ? saved : 'hazard';
  });

  const [uiTheme, setUiTheme] = useState<UiTheme>(() =>
    storage.get('alpan_theme') === 'glass' ? 'glass' : 'hardware'
  );
  const [activeTab, setActiveTab] = useState<TabId>('siren');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightMode, setLightMode] = useState<LightMode>('');
  const [strobeConfirmOpen, setStrobeConfirmOpen] = useState(false);
  const [strobeAcknowledged, setStrobeAcknowledged] = useState(false);

  const [volume, setVolume] = useState(1.0);
  const [fxBoost, setFxBoost] = useState(1.0);
  const [echoVal, setEchoVal] = useState(0);
  const [tunnelVal, setTunnelVal] = useState(0);
  const [toneVal, setToneVal] = useState(4600);

  const [manSiren, setManSiren] = useState<ManSirenBehavior>(() =>
    storage.get('alpan_man_mode') === 'toggle' ? 'toggle' : 'hold'
  );
  const [manStyle, setManStyle] = useState<ManStandbyStyle>(() =>
    storage.get('alpan_man_style') === 'wolf' ? 'wolf' : 'siren'
  );
  const [beepEnabled, setBeepEnabled] = useState<boolean>(
    () => storage.get('alpan_beep') !== '0'
  );
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(
    () => storage.get('alpan_haptic') !== '0'
  );
  const [micDb, setMicDb] = useState<number>(() => {
    const saved = Number(storage.get('alpan_mic_db'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 24 ? saved : 12;
  });
  const [bgMusicMode, setBgMusicMode] = useState<'ambient' | 'playback'>(() =>
    storage.get('alpan_session_v2') === 'ambient' ? 'ambient' : 'playback'
  );

  const [enabledFlags, setEnabledFlags] = useState<FlagId[]>(() => {
    try {
      const raw = storage.get('alpan_flags');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const validIds = new Set(FLAG_OPTIONS.map((f) => f.id));
          const filtered = parsed.filter(
            (x): x is FlagId => typeof x === 'string' && validIds.has(x as FlagId)
          );
          if (filtered.length > 0) return filtered;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return DEFAULT_FLAGS;
  });

  const [silverAnalog, setSilverAnalog] = useState<boolean>(
    () => storage.get('alpan_silver_analog') === '1'
  );
  const [silverPower, setSilverPower] = useState<number>(() => {
    const saved = Number(storage.get('alpan_silver_power'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? saved : 72;
  });

  const [duckingEnabled, setDuckingEnabled] = useState<boolean>(
    () => storage.get('alpan_ducking') === '1'
  );

  const [manConfig, setManConfig] = useState<ManPresetConfig>(() => {
    try {
      const raw = storage.get('alpan_man_config_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ManPresetConfig>;
        if (parsed && typeof parsed.presetId === 'string') {
          const steps =
            Array.isArray(parsed.steps) && parsed.steps.length >= 2
              ? parsed.steps.map((n) => Math.round(Math.max(300, Math.min(2500, Number(n) || 600))))
              : [...DEFAULT_MAN_CONFIG.steps];
          return {
            presetId: parsed.presetId,
            fMin: Math.round(Math.max(300, Math.min(2200, Number(parsed.fMin) || 505))),
            fMax: Math.round(Math.max(350, Math.min(2500, Number(parsed.fMax) || 1785))),
            speed: Math.max(0.5, Math.min(2.5, Number(parsed.speed) || 1)),
            steps,
            transition: parsed.transition === 'step' ? 'step' : 'glide',
          };
        }
      }
    } catch {
      // Ignore parse errors
    }
    return { ...DEFAULT_MAN_CONFIG, steps: [...DEFAULT_MAN_CONFIG.steps] };
  });

  const [manPressed, setManPressed] = useState(false);
  const [pulsarPressed, setPulsarPressed] = useState(false);
  const [hornPressed, setHornPressed] = useState(false);
  const [pttPressed, setPttPressed] = useState(false);
  const [k13SelectedMode, setK13SelectedMode] = useState<SirenMode>('wail');
  const [k13ShortLit, setK13ShortLit] = useState(false);

  const [micWarningOpen, setMicWarningOpen] = useState(false);
  const [micConfirmed, setMicConfirmed] = useState(false);
  const [micStatusMsg, setMicStatusMsg] = useState('');
  const [radioError, setRadioError] = useState('');

  const [engineSnap, setEngineSnap] = useState<EngineSnapshot>({
    powered: false,
    mode: 'standby',
    altActive: false,
    hz: 0,
    hornActive: false,
    wolfActive: false,
    pulsarActive: false,
    sounding: false,
    loadedCount: 0,
    totalCount: 35,
    audioState: 'uninitialized',
    sessionType: 'playback',
    micOn: false,
    radioName: null,
    activePhrase: null,
  });

  const engineRef = useRef<SirenAudioEngine | null>(null);
  const telemetrySubsRef = useRef<Set<(hz: number, level: number) => void>>(new Set());
  const hornPointerRef = useRef<number | null>(null);
  const manPointerRef = useRef<number | null>(null);
  const pulsarPointerRef = useRef<number | null>(null);
  const pttPointerRef = useRef<number | null>(null);
  const k13ShortTimerRef = useRef<number | null>(null);
  const hapticLabelRef = useRef<HTMLLabelElement | null>(null);
  const radioInputRef = useRef<HTMLInputElement | null>(null);

  const wakeLock = useWakeLock();
  const pwaInstall = usePWAInstall();
  const sguSpec = SGU_SYSTEMS[sguSystem];

  const subscribeTelemetry = useCallback((fn: (hz: number, level: number) => void) => {
    telemetrySubsRef.current.add(fn);
    return () => {
      telemetrySubsRef.current.delete(fn);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', uiTheme === 'hardware' ? '#07080b' : '#070a12');
    }
  }, [uiTheme]);

  const triggerHaptic = useCallback(
    (pattern: number | number[] = 12) => {
      if (!hapticEnabled) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        } else {
          hapticLabelRef.current?.click();
        }
      } catch {
        // Ignore on unsupported devices
      }
    },
    [hapticEnabled]
  );

  useEffect(() => {
    const engine = new SirenAudioEngine(
      (snap) => setEngineSnap(snap),
      (hz, level) => {
        telemetrySubsRef.current.forEach((cb) => cb(hz, level));
      }
    );
    engine.setSessionType(bgMusicMode);
    engine.setSguSystem(sguSystem);
    engine.setManSiren(manSiren);
    engine.setManStyle(manStyle);
    engine.setManConfig(manConfig);
    engine.setBeepEnabled(beepEnabled);
    engine.setMicDb(micDb);
    engine.setVolume(volume);
    engine.setSilverAnalog(silverAnalog);
    engine.setSilverPower(silverPower);
    engine.setDuckingEnabled(duckingEnabled);
    engine.setK13SelectedMode(k13SelectedMode);
    engineRef.current = engine;
    void engine.prefetchAll();
    return () => {
      void engine.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSirenSounding = useMemo(
    () =>
      engineSnap.powered &&
      (hornPressed ||
        engineSnap.hornActive ||
        engineSnap.sounding ||
        manPressed ||
        pulsarPressed ||
        engineSnap.pulsarActive ||
        engineSnap.wolfActive ||
        (engineSnap.mode !== 'standby' &&
          engineSnap.mode !== 'pa' &&
          engineSnap.mode !== 'radio')),
    [
      engineSnap.powered,
      engineSnap.mode,
      engineSnap.hornActive,
      engineSnap.sounding,
      engineSnap.pulsarActive,
      engineSnap.wolfActive,
      hornPressed,
      manPressed,
      pulsarPressed,
    ]
  );

  useEffect(() => {
    document.body.classList.toggle('siren-active', isSirenSounding);
  }, [isSirenSounding]);

  // Global safeguard so held buttons NEVER stick even after missed pointerup/touchcancel,
  // while supporting true multitouch (e.g. holding MAN and tapping HORN simultaneously)
  useEffect(() => {
    const releaseForPointer = (pointerId: number | null) => {
      if (hornPointerRef.current !== null && (pointerId === null || hornPointerRef.current === pointerId)) {
        hornPointerRef.current = null;
        setHornPressed(false);
        engineRef.current?.releaseHorn();
      }
      if (manPointerRef.current !== null && (pointerId === null || manPointerRef.current === pointerId)) {
        manPointerRef.current = null;
        setManPressed(false);
        engineRef.current?.releaseMan();
      }
      if (pulsarPointerRef.current !== null && (pointerId === null || pulsarPointerRef.current === pointerId)) {
        pulsarPointerRef.current = null;
        setPulsarPressed(false);
        engineRef.current?.releasePulsar();
      }
      if (pttPointerRef.current !== null && (pointerId === null || pttPointerRef.current === pointerId)) {
        pttPointerRef.current = null;
        setPttPressed(false);
        engineRef.current?.stopMic();
      }
    };
    const onPointerRelease = (e: PointerEvent) => releaseForPointer(e.pointerId);
    const onWindowBlur = () => releaseForPointer(null);
    window.addEventListener('pointerup', onPointerRelease);
    window.addEventListener('pointercancel', onPointerRelease);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', onPointerRelease);
      window.removeEventListener('pointercancel', onPointerRelease);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  const handleTabSelect = (tab: TabId) => {
    setActiveTab(tab);
    triggerHaptic(8);
  };

  const handleSelectSguSystem = (id: SguSystemId) => {
    triggerHaptic(14);
    setSguSystem(id);
    storage.set('alpan_sgu', id);
    engineRef.current?.setSguSystem(id);
    if (engineSnap.powered && engineSnap.mode !== 'standby') {
      // Reset back cleanly to standby of the new unit
      void engineRef.current?.setMode('standby');
    } else {
      engineRef.current?.playClick(true);
    }
  };

  const handleTogglePower = () => {
    const next = !engineSnap.powered;
    triggerHaptic(16);
    void engineRef.current?.setPower(next);
    if (next) {
      void wakeLock.requestLock();
    }
  };

  const handleSelectMode = (mode: SirenMode) => {
    triggerHaptic(10);
    // PA activates cleanly without blocking mic prompt (PTT handles live mic), matching video PA+MAN behavior
    void engineRef.current?.setMode(mode);
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    engineRef.current?.setVolume(v);
    if (v <= 0.02 && engineSnap.powered) {
      void engineRef.current?.setPower(false);
    } else if (v > 0.05 && !engineSnap.powered) {
      void engineRef.current?.setPower(true);
    }
  };

  // Circular horseshoe order from bottom-left (-125°) around top to bottom-right (+125°):
  // 0: STANDBY (-125°), 1: HILO (-75°), 2: YELP (-25°), 3: WAIL (+25°), 4: PA (+75°), 5: RADIO (+125°)
  const knobOrder = useMemo(() => sguSpec.modes.map((m) => m.mode), [sguSpec]);

  const knobModeIndex = knobOrder.indexOf(engineSnap.mode);
  const knobModeValue =
    knobModeIndex >= 0 ? knobModeIndex / (knobOrder.length - 1) : 0;

  const handleModeKnobChange = (v: number) => {
    const idx = Math.min(knobOrder.length - 1, Math.max(0, Math.round(v * (knobOrder.length - 1))));
    const chosen = knobOrder[idx];
    if (chosen !== engineSnap.mode || !engineSnap.powered) {
      handleSelectMode(chosen);
    }
  };

  const onManDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    manPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on unsupported touch browsers
    }
    setManPressed(true);
    triggerHaptic(12);
    void engineRef.current?.pressMan();
  };

  const onManUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (manPointerRef.current !== e.pointerId && manPointerRef.current !== null) return;
    manPointerRef.current = null;
    setManPressed(false);
    engineRef.current?.releaseMan();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const onHornDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    hornPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setHornPressed(true);
    triggerHaptic(15);
    void engineRef.current?.pressHorn();
  };

  const onHornUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (hornPointerRef.current !== e.pointerId && hornPointerRef.current !== null) return;
    hornPointerRef.current = null;
    setHornPressed(false);
    engineRef.current?.releaseHorn();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const onPulsarDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    pulsarPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setPulsarPressed(true);
    triggerHaptic(12);
    void engineRef.current?.pressPulsar();
  };

  const onPulsarUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pulsarPointerRef.current !== e.pointerId && pulsarPointerRef.current !== null) return;
    pulsarPointerRef.current = null;
    setPulsarPressed(false);
    engineRef.current?.releasePulsar();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleK13Short = () => {
    triggerHaptic(12);
    setK13ShortLit(true);
    if (k13ShortTimerRef.current !== null) window.clearTimeout(k13ShortTimerRef.current);
    k13ShortTimerRef.current = window.setTimeout(() => setK13ShortLit(false), 480);
    void engineRef.current?.triggerShort();
  };

  const handleK13ToggleSiren = () => {
    triggerHaptic(12);
    const isPlaying = engineSnap.powered && K13_MODES.includes(engineSnap.mode);
    if (isPlaying) {
      void engineRef.current?.setMode('standby');
    } else {
      void engineRef.current?.setMode(k13SelectedMode);
    }
  };

  const handleK13CycleMode = () => {
    triggerHaptic(10);
    const idx = K13_MODES.indexOf(k13SelectedMode);
    const next = K13_MODES[(idx + 1) % K13_MODES.length];
    setK13SelectedMode(next);
    engineRef.current?.setK13SelectedMode(next);
    if (engineSnap.powered && K13_MODES.includes(engineSnap.mode)) {
      void engineRef.current?.setMode(next);
    } else {
      engineRef.current?.playClick(false);
    }
  };

  const onPttDown = async (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setMicStatusMsg('');
    if (!micConfirmed) {
      setMicWarningOpen(true);
      return;
    }
    pttPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setPttPressed(true);
    triggerHaptic(12);
    const ok = await engineRef.current?.startMic();
    if (!ok) {
      pttPointerRef.current = null;
      setPttPressed(false);
      setMicStatusMsg(engineRef.current?.lastMicError || 'Нет доступа к микрофону.');
    }
  };

  const onPttUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pttPointerRef.current !== e.pointerId && pttPointerRef.current !== null) return;
    pttPointerRef.current = null;
    setPttPressed(false);
    engineRef.current?.stopMic();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleStopAll = () => {
    hornPointerRef.current = null;
    manPointerRef.current = null;
    pulsarPointerRef.current = null;
    pttPointerRef.current = null;
    setHornPressed(false);
    setManPressed(false);
    setPulsarPressed(false);
    setPttPressed(false);
    setK13ShortLit(false);
    triggerHaptic([18, 28, 18]);
    void engineRef.current?.stopAll();
  };

  const handleToggleFlag = (id: FlagId) => {
    triggerHaptic(8);
    setEnabledFlags((prev) => {
      const next = prev.includes(id)
        ? prev.length > 1
          ? prev.filter((f) => f !== id)
          : prev
        : [...prev, id];
      storage.set('alpan_flags', JSON.stringify(next));
      return next;
    });
  };

  const handleSelectSingleFlag = (id: FlagId) => {
    triggerHaptic(10);
    const next: FlagId[] = [id];
    setEnabledFlags(next);
    storage.set('alpan_flags', JSON.stringify(next));
  };

  const handleSelectAllFlags = () => {
    triggerHaptic(10);
    const allIds = FLAG_OPTIONS.map((f) => f.id);
    setEnabledFlags(allIds);
    storage.set('alpan_flags', JSON.stringify(allIds));
  };

  const handleLightSelect = (next: LightMode) => {
    triggerHaptic(10);
    if (next === 'w' && !strobeAcknowledged) {
      setStrobeConfirmOpen(true);
      return;
    }
    setLightMode((prev) => (prev === next ? '' : next));
  };

  const handleRadioFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRadioError('');
    try {
      await engineRef.current?.loadRadioFile(file);
    } catch {
      setRadioError('Не удалось открыть аудиофайл.');
    } finally {
      e.target.value = '';
    }
  };

  const activePhraseMeta = useMemo(
    () => DPS_PHRASES.find((p) => p.id === engineSnap.activePhrase) ?? null,
    [engineSnap.activePhrase]
  );

  const handleManConfigChange = (next: ManPresetConfig) => {
    setManConfig(next);
    storage.set('alpan_man_config_v1', JSON.stringify(next));
    engineRef.current?.setManConfig(next);
  };

  const handleManSirenChange = (next: ManSirenBehavior) => {
    setManSiren(next);
    storage.set('alpan_man_mode', next);
    engineRef.current?.setManSiren(next);
    triggerHaptic(8);
  };

  const handleManStyleChange = (next: ManStandbyStyle) => {
    setManStyle(next);
    storage.set('alpan_man_style', next);
    engineRef.current?.setManStyle(next);
    triggerHaptic(8);
  };

  const altTargetMode = useMemo(() => ALT_MODE_MAP[engineSnap.mode], [engineSnap.mode]);
  const displayStatus = useMemo(() => {
    if (!engineSnap.powered) {
      return { title: 'ВЫКЛЮЧЕНО', subtitle: sguSpec.shortName };
    }
    if (hornPressed || engineSnap.hornActive) {
      return { title: sguSpec.hornLabel, subtitle: sguSpec.shortName };
    }
    if (pulsarPressed || engineSnap.pulsarActive) {
      return { title: 'PULSAR', subtitle: sguSpec.shortName };
    }
    if (k13ShortLit) {
      return { title: 'SHORT', subtitle: sguSpec.shortName };
    }
    if (engineSnap.wolfActive) {
      return { title: 'ВОЛК', subtitle: sguSpec.shortName };
    }
    if (pttPressed) {
      return { title: 'PTT · МИКР', subtitle: 'ГРОМКАЯ СВЯЗЬ' };
    }
    if (engineSnap.mode === 'pa') {
      return { title: manPressed ? 'MANUAL' : 'PA', subtitle: manPressed ? `${sguSpec.manLabel} · РУЧНАЯ` : sguSpec.shortName };
    }
    if (engineSnap.altActive && altTargetMode) {
      return { title: MODE_LABELS[altTargetMode], subtitle: `${sguSpec.manLabel} · СМЕНА` };
    }
    if (manPressed && (engineSnap.mode === 'standby' || engineSnap.mode === 'radio')) {
      return {
        title: 'MANUAL',
        subtitle: `${sguSpec.shortName} · ${sguSpec.manLabel}`,
      };
    }
    if (activePhraseMeta && engineSnap.mode === 'standby') {
      return { title: 'ГОЛОС СГУ', subtitle: activePhraseMeta.label.toUpperCase() };
    }
    if (engineSnap.mode === 'radio') {
      return { title: 'RADIO', subtitle: engineSnap.radioName || sguSpec.shortName };
    }
    const foundLabel =
      sguSpec.modes.find((x) => x.mode === engineSnap.mode)?.label || MODE_LABELS[engineSnap.mode];
    return {
      title: foundLabel,
      subtitle:
        engineSnap.mode === 'standby'
          ? `${sguSpec.shortName} · ГОТОВ`
          : `${sguSpec.shortName} · АКТИВНО`,
    };
  }, [
    engineSnap,
    hornPressed,
    pulsarPressed,
    k13ShortLit,
    manPressed,
    pttPressed,
    altTargetMode,
    activePhraseMeta,
    sguSpec,
  ]);

  const manIsLit =
    manPressed ||
    (engineSnap.powered && (engineSnap.altActive || engineSnap.wolfActive || engineSnap.pulsarActive));
  const hornIsLit = hornPressed || engineSnap.hornActive;
  const k13SirenActive = engineSnap.powered && K13_MODES.includes(engineSnap.mode);

  // Exact symmetric circular horseshoe angles around the right MODE rotary knob
  const ARC_ANGLES = [-125, -75, -25, 25, 75, 125] as const;

  return (
    <>
      <input
        id="alpan-haptic-sw"
        type="checkbox"
        // @ts-expect-error Safari 18+ native switch attribute
        switch=""
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        readOnly
      />
      <label ref={hapticLabelRef} htmlFor="alpan-haptic-sw" className="sr-only" aria-hidden="true" />

      <div className="bg-mesh" aria-hidden="true" />
      <div className={`flash-overlay ${lightMode}`} aria-hidden="true" />

      {/* Main Application Shell */}
      <div
        id="app-shell"
        data-sgu={sguSystem}
        className="relative z-10 min-h-dvh mx-auto w-full max-w-5xl px-2.5 sm:px-5 pt-[calc(env(safe-area-inset-top)+8px)] pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-8"
      >
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 mb-2">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            {sguSpec.brandBottom} <span style={{ color: sguSpec.accentColor }}>{sguSpec.modelCode}</span>
          </h1>

          <div className="flex-1 flex justify-center min-w-0 px-1">
            <RegionFlags compact flags={enabledFlags} />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={handleTogglePower}
              aria-label={engineSnap.powered ? 'Выключить питание' : 'Включить питание'}
              aria-pressed={engineSnap.powered}
              className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer active:scale-90 transition-transform ${
                engineSnap.powered
                  ? 'border-[var(--acc)] bg-[#231d0d] text-[var(--acc)]'
                  : 'border-[#2b303a] bg-[#12141a] text-white/65'
              }`}
            >
              <Power className="w-4.5 h-4.5 stroke-[2.3]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setSettingsOpen(true);
              }}
              aria-label="Настройки пульта"
              className="w-10 h-10 rounded-xl border border-[#2b303a] bg-[#12141a] text-white/85 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
            >
              <SlidersHorizontal className="w-4.5 h-4.5 stroke-[2.2]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Responsive Grid: 1 column on mobile, 2 larger columns on desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-[490px_1fr] gap-3 items-start">
          {/* Primary Real SGU Console Unit */}
          <section
            aria-label="Пульт сирены"
            className={activeTab === 'siren' ? 'block' : 'hidden lg:block'}
          >
            {/* Status + Isolated Live LED Meter Bar (shown above Classic Hazard, K-13, Элина, Грач; Silver & Alpan have dedicated HUD headers) */}
            {sguSystem !== 'hazard_silver' && sguSystem !== 'hazard_alpan' && (
              <div className="panel-surface px-3.5 py-2 mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p
                    className={`text-xs font-bold tracking-wider truncate ${
                      engineSnap.powered ? 'text-[var(--ok)]' : 'text-[var(--dim)]'
                    }`}
                  >
                    {activePhraseMeta ? `СГУ: ${activePhraseMeta.label}` : displayStatus.subtitle}
                  </p>
                  <div className="flex items-baseline gap-2">
                    <span
                      className="text-xl sm:text-2xl font-extrabold tracking-wide truncate"
                      style={{ color: sguSpec.accentColor }}
                    >
                      {displayStatus.title}
                    </span>
                    <LiveHzReadout powered={engineSnap.powered} subscribe={subscribeTelemetry} />
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <LiveLedBar
                    powered={engineSnap.powered}
                    volume={volume}
                    subscribe={subscribeTelemetry}
                  />
                  <span className="mono-nums text-xs font-bold text-white/85 block mt-0.5">
                    {engineSnap.powered ? `${Math.round(volume * 100)}%` : 'OFF'}
                  </span>
                </div>
              </div>
            )}

            {sguSystem === 'hazard_alpan' ? (
              <HazardAlpanConsole
                powered={engineSnap.powered}
                sounding={engineSnap.sounding}
                mode={engineSnap.mode}
                altActive={engineSnap.altActive}
                altTargetMode={altTargetMode}
                pulsarActive={engineSnap.pulsarActive}
                wolfActive={engineSnap.wolfActive}
                volume={volume}
                radioName={engineSnap.radioName}
                manStyle={manStyle}
                manPressed={manPressed}
                hornPressed={hornPressed}
                hornActive={engineSnap.hornActive}
                pttPressed={pttPressed}
                flags={enabledFlags}
                onVolumeChange={handleVolumeChange}
                onSelectMode={handleSelectMode}
                onToggleManStyle={() =>
                  handleManStyleChange(manStyle === 'wolf' ? 'siren' : 'wolf')
                }
                onManDown={onManDown}
                onManUp={onManUp}
                onHornDown={onHornDown}
                onHornUp={onHornUp}
                onPttDown={(e) => void onPttDown(e)}
                onPttUp={onPttUp}
                onOpenSettings={() => {
                  triggerHaptic(8);
                  setSettingsOpen(true);
                }}
                onPickRadioFile={() => radioInputRef.current?.click()}
              />
            ) : sguSystem === 'hazard_silver' ? (
              <HazardSilverConsole
                powered={engineSnap.powered}
                sounding={engineSnap.sounding}
                mode={engineSnap.mode}
                altActive={engineSnap.altActive}
                altTargetMode={altTargetMode}
                volume={volume}
                radioName={engineSnap.radioName}
                manPressed={manPressed}
                hornPressed={hornPressed}
                hornActive={engineSnap.hornActive}
                pulsarPressed={pulsarPressed}
                pttPressed={pttPressed}
                analog={silverAnalog}
                powerSlider={silverPower}
                flags={enabledFlags}
                onVolumeChange={handleVolumeChange}
                onSelectMode={handleSelectMode}
                onManDown={onManDown}
                onManUp={onManUp}
                onHornDown={onHornDown}
                onHornUp={onHornUp}
                onPulsarDown={onPulsarDown}
                onPulsarUp={onPulsarUp}
                onPttDown={(e) => void onPttDown(e)}
                onPttUp={onPttUp}
                onAnalogChange={(nextAnalog) => {
                  triggerHaptic(8);
                  setSilverAnalog(nextAnalog);
                  storage.set('alpan_silver_analog', nextAnalog ? '1' : '0');
                  engineRef.current?.setSilverAnalog(nextAnalog);
                }}
                onPowerSliderChange={(val) => {
                  setSilverPower(val);
                  storage.set('alpan_silver_power', String(val));
                  engineRef.current?.setSilverPower(val);
                }}
                onOpenSettings={() => {
                  triggerHaptic(8);
                  setSettingsOpen(true);
                }}
                onPickRadioFile={() => radioInputRef.current?.click()}
              />
            ) : sguSystem === 'k13' ? (
              <K13Console
                powered={engineSnap.powered}
                mode={engineSnap.mode}
                selectedMode={k13SelectedMode}
                shortLit={k13ShortLit}
                hornLit={hornIsLit}
                pulsarPressed={pulsarPressed}
                manIsLit={manIsLit}
                sirenActive={k13SirenActive}
                pttPressed={pttPressed}
                flags={enabledFlags}
                onShort={handleK13Short}
                onHornDown={onHornDown}
                onHornUp={onHornUp}
                onPulsarDown={onPulsarDown}
                onPulsarUp={onPulsarUp}
                onToggleSiren={handleK13ToggleSiren}
                onManDown={onManDown}
                onManUp={onManUp}
                onCycleMode={handleK13CycleMode}
                onPttDown={(e) => void onPttDown(e)}
                onPttUp={onPttUp}
              />
            ) : (
            /* Authentic Premier Hazard 7007 / Элина / Грач Hardware Console */
            <div className="sgu-chassis">
              <div className="sgu-ear sgu-ear-left" aria-hidden="true">
                <span className="sgu-ear-slot" />
              </div>
              <div className="sgu-ear sgu-ear-right" aria-hidden="true">
                <span className="sgu-ear-slot" />
              </div>

              {/* Golden Dagestan Eagle Metallic Vinyl Sticker on Top-Right Corner */}
              <DagestanEagleSticker className="absolute -top-2.5 -right-2 sm:-top-3 sm:-right-2.5 z-20 w-14 h-14 sm:w-[68px] sm:h-[68px] rotate-[8deg]" />

              <div className="sgu-inner-frame">
                    {/* Top Zone: Larger Aligned OFF/VOL Knob & Circular Mode Dial Arena */}
                    <div className="grid grid-cols-[114px_1fr] sm:grid-cols-[132px_1fr] items-center gap-1">
                      {/* Left: OFF/VOL label cleanly at top + Larger Knob aligned horizontally with Right Knob */}
                      <div className="relative h-[158px] sm:h-[174px] w-full">
                        <div className="absolute top-1 left-0 right-0 flex items-center justify-center gap-1.5">
                          <span
                            className={`w-2.5 h-2.5 rounded-full transition-colors ${
                              engineSnap.powered
                                ? 'bg-[var(--sgu-line)] shadow-[0_0_8px_var(--sgu-line)]'
                                : 'bg-white/20'
                            }`}
                            aria-hidden="true"
                          />
                          <span
                            className="text-[11px] sm:text-xs font-extrabold tracking-wider"
                            style={{ color: sguSpec.accentColor }}
                          >
                            OFF/VOL
                          </span>
                          <span className="mono-nums text-[10.5px] sm:text-[11px] font-bold text-white/85">
                            {engineSnap.powered ? `${Math.round(volume * 100)}%` : 'ВЫКЛ'}
                          </span>
                        </div>

                        <div
                          className="absolute -translate-x-1/2 -translate-y-1/2"
                          style={{ left: '50%', top: '58%' }}
                        >
                          <RotaryKnob
                            size="sm"
                            value={engineSnap.powered ? volume : 0}
                            onChange={handleVolumeChange}
                            ariaLabel="Громкость и включение"
                            displayText={engineSnap.powered ? `${Math.round(volume * 100)}%` : 'OFF'}
                          />
                        </div>
                      </div>

                      {/* Right: Larger Mode Knob + Symmetrical Circular Horseshoe LED Dots & Labels */}
                      <div className="sgu-mode-arena">
                        <div
                          className="absolute -translate-x-1/2 -translate-y-1/2"
                          style={{ left: '50%', top: '58%' }}
                        >
                          <RotaryKnob
                            size="lg"
                            hideTicks
                            value={knobModeValue}
                            steps={knobOrder.length - 1}
                            onTapStep={() => {
                              const nextIdx = (Math.max(0, knobModeIndex) + 1) % knobOrder.length;
                              handleSelectMode(knobOrder[nextIdx]);
                            }}
                            onChange={handleModeKnobChange}
                            ariaLabel="Переключатель режимов СГУ"
                            displayText={MODE_LABELS[engineSnap.mode]}
                          />
                        </div>

                        {sguSpec.modes.map((item, idx) => {
                          const deg = ARC_ANGLES[idx] ?? 0;
                          const rad = ((deg - 90) * Math.PI) / 180;
                          const cos = Math.cos(rad);
                          const sin = Math.sin(rad);

                          const dotLeft = 50 + 25.0 * cos;
                          const dotTop = 58 + 35.0 * sin;
                          const lblLeft = 50 + 30.5 * cos;
                          const lblTop = 58 + 44.0 * sin;

                          const isLeft = deg < -40;
                          const isTopLeft = deg === -25;
                          const isTopRight = deg === 25;
                          const tx = isLeft
                            ? '-100%'
                            : isTopLeft
                            ? '-75%'
                            : isTopRight
                            ? '-25%'
                            : '0%';

                          const lit = engineSnap.powered && engineSnap.mode === item.mode;

                          return (
                            <React.Fragment key={item.mode}>
                              <button
                                type="button"
                                onClick={() => handleSelectMode(item.mode)}
                                aria-label={`Режим ${item.label}`}
                                aria-pressed={lit}
                                className={`arc-dot ${lit ? 'lit' : ''}`}
                                style={{ left: `${dotLeft}%`, top: `${dotTop}%` }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSelectMode(item.mode)}
                                aria-pressed={lit}
                                className={`arc-mode-btn ${lit ? 'lit' : ''} ${
                                  isLeft ? 'text-right' : isTopLeft || isTopRight ? 'text-center' : 'text-left'
                                }`}
                                style={{
                                  left: `${lblLeft}%`,
                                  top: `${lblTop}%`,
                                  transform: `translate(${tx}, -50%)`,
                                }}
                              >
                                {item.label}
                              </button>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>

                    {/* Middle Brand, Region Flags, Website Link & Model Strip */}
                    <div
                      className={`flex items-center justify-between gap-3 border-t border-white/10 ${
                        sguSystem === 'hazard' ? 'py-3 mt-2 mb-1.5 border-b border-b-white/10' : 'py-2 mt-1'
                      }`}
                    >
                      <div className="hazard-badge shrink-0">
                        <span
                          className="text-[8.5px] font-extrabold tracking-[0.18em]"
                          style={{ color: sguSpec.accentColor }}
                        >
                          {sguSpec.brandTop}
                        </span>
                        <span
                          className="text-xs font-extrabold tracking-[0.12em]"
                          style={{ color: sguSpec.accentColor }}
                        >
                          {sguSpec.brandBottom}
                        </span>
                      </div>

                      <div className="flex flex-col items-center justify-center min-w-0 px-1.5 gap-0.5">
                        <RegionFlags flags={enabledFlags} />
                        <SiteUrlLink color={sguSpec.accentColor} className="mt-1" />
                      </div>

                      <span
                        className="font-mono text-xl sm:text-2xl font-extrabold italic tracking-wide shrink-0"
                        style={{ color: sguSpec.accentColor }}
                      >
                        {sguSpec.modelCode}
                      </span>
                    </div>

                    {/* Bottom Zone: Left RJ45 Mic Socket (PTT) + Right Enlarged White Keys (MAN / HORN) */}
                    <div
                      className={`grid grid-cols-[0.84fr_1.36fr] gap-3 items-end ${
                        sguSystem === 'hazard' ? 'pt-3' : 'pt-2'
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => void onPttDown(e)}
                        onPointerUp={onPttUp}
                        onPointerCancel={onPttUp}
                        onLostPointerCapture={onPttUp}
                        onContextMenu={(e) => e.preventDefault()}
                        aria-label={`${sguSpec.pttLabel}: удерживайте для громкой связи`}
                        aria-pressed={pttPressed}
                        className={`hw-mic-socket no-select ${pttPressed ? 'lit pressed' : ''}`}
                      >
                        <div className="rj45-port" aria-hidden="true">
                          <span className="rj45-pin" />
                          <span className="rj45-pin" />
                          <span className="rj45-pin" />
                          <span className="rj45-pin" />
                          <span className="rj45-pin" />
                          <span className="rj45-pin" />
                          <span className="rj45-latch" />
                        </div>
                        <div className="text-left min-w-0">
                          <span
                            className="block text-xs sm:text-[13px] font-extrabold tracking-wide leading-tight truncate"
                            style={{ color: pttPressed ? '#fb7185' : sguSpec.accentColor }}
                          >
                            {sguSpec.pttLabel}
                          </span>
                          <span className="block text-[10px] font-semibold text-white/70 leading-tight truncate">
                            Держи · ГГС
                          </span>
                        </div>
                      </button>

                      <div className="hw-keys-bezel">
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onPointerDown={onManDown}
                            onPointerUp={onManUp}
                            onPointerCancel={onManUp}
                            onLostPointerCapture={onManUp}
                            onContextMenu={(e) => e.preventDefault()}
                            aria-label={`${sguSpec.manLabel}: удержание / смена`}
                            aria-pressed={manIsLit}
                            className={`hw-white-key no-select px-1.5 text-center ${
                              manIsLit ? 'man-lit' : ''
                            } ${manPressed ? 'pressed' : ''}`}
                          >
                            <span className="text-[15px] sm:text-base font-extrabold tracking-wide leading-tight">
                              {sguSpec.manLabel}
                            </span>
                            <span className="text-[9.5px] sm:text-[10px] font-bold opacity-70 leading-tight mt-0.5">
                              Удержание / смена
                            </span>
                          </button>

                          <button
                            type="button"
                            onPointerDown={onHornDown}
                            onPointerUp={onHornUp}
                            onPointerCancel={onHornUp}
                            onLostPointerCapture={onHornUp}
                            onContextMenu={(e) => e.preventDefault()}
                            aria-label={`${sguSpec.hornLabel}: держи для сигнала`}
                            aria-pressed={hornIsLit}
                            className={`hw-white-key no-select px-1.5 text-center ${
                              hornIsLit ? 'horn-lit' : ''
                            } ${hornPressed ? 'pressed' : ''}`}
                          >
                            <span className="text-[15px] sm:text-base font-extrabold tracking-wide leading-tight">
                              {sguSpec.hornLabel}
                            </span>
                            <span className="text-[9.5px] sm:text-[10px] font-bold opacity-70 leading-tight mt-0.5">
                              Держи для сигнала
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
            </div>
            )}

            {micStatusMsg && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-950/60 px-3 py-2 text-xs text-amber-200 font-semibold">
                <span>{micStatusMsg}</span>
                <button
                  type="button"
                  onClick={() => setMicStatusMsg('')}
                  aria-label="Скрыть уведомление о микрофоне"
                  className="text-amber-200/80 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Full-Width Emergency Cutoff Button Positioned Directly Between SGU Unit & DPS Voice Card */}
            <button
              type="button"
              onClick={handleStopAll}
              className="siren-btn stop-switch w-full mt-2.5 min-h-[48px] px-4 py-2.5 text-sm font-extrabold tracking-widest flex items-center justify-center gap-2"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]" aria-hidden="true" />
              <span>СТОП ВСЁ</span>
            </button>

            {/* Clean 3x2 Grid of All 6 Officer Megaphone Phrases */}
            <div className="panel-surface mt-2.5 p-3 space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs sm:text-[13px] font-extrabold tracking-wide text-[var(--acc)] flex items-center gap-1.5">
                  <Megaphone className="w-4 h-4" aria-hidden="true" />
                  <span>Голос ДПС (поверх сирены)</span>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DPS_PHRASES.map((phrase, idx) => {
                  const active = engineSnap.activePhrase === phrase.id;
                  const isLast = idx === DPS_PHRASES.length - 1;
                  return (
                    <button
                      key={phrase.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        void engineRef.current?.playPhrase(phrase.id);
                      }}
                      aria-label={phrase.full}
                      aria-pressed={active}
                      className={`siren-btn min-h-[46px] px-2.5 py-2 text-[13px] whitespace-nowrap truncate ${
                        isLast ? 'col-span-2 sm:col-span-1' : ''
                      } ${active ? 'horn-active' : ''}`}
                    >
                      {phrase.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right Column on Desktop / Tab Content on Mobile */}
          <div className="space-y-3">
            {/* СГУ System Selector Section (Hazard 7007, K-13, Элина Смерч, Грач) */}
            <section
              aria-label="Выбор системы СГУ"
              className={activeTab === 'modes' ? 'block' : 'hidden lg:block'}
            >
              <div className="flex items-center justify-between mb-1.5 px-1">
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Waves className="w-4 h-4 text-[var(--acc)] stroke-[2.2]" aria-hidden="true" />
                  <span>Система СГУ (блок)</span>
                </h2>
              </div>

              <div className="panel-surface p-3 sm:p-4 relative space-y-2">
                <p className="text-xs text-[var(--dim)] leading-snug">
                  Выбранная система меняет сам пульт, кнопки и звучание во вкладке «Сирена». Сейчас активен:{' '}
                  <strong className="text-white">{sguSpec.name}</strong>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SGU_LIST.map((sys) => {
                    const selected = sguSystem === sys.id;
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        onClick={() => handleSelectSguSystem(sys.id)}
                        aria-pressed={selected}
                        className={`siren-btn text-left p-3 flex flex-col justify-between gap-1 ${
                          selected ? 'active' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-sm font-extrabold text-white">{sys.name}</span>
                          {selected && (
                            <span
                              className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-black/50"
                              style={{ color: sys.accentColor }}
                            >
                              ВЫБРАНО
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-[var(--dim)] leading-snug">
                          {sys.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeTab === 'modes' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('siren')}
                    className="siren-btn active lg:hidden w-full py-2.5 text-sm mt-1"
                  >
                    Открыть пульт {sguSpec.shortName}
                  </button>
                )}

              </div>
            </section>

            {/* Lightbar Section */}
            <section
              aria-label="Световая панель"
              className={activeTab === 'light' ? 'block' : 'hidden lg:block'}
            >
              <h2 className="text-base font-extrabold text-white flex items-center gap-2 mb-1.5 px-1">
                <Lightbulb className="w-4 h-4 text-[var(--acc)] stroke-[2.2]" aria-hidden="true" />
                <span>Световая панель</span>
              </h2>
              <div className="panel-surface p-3.5 sm:p-4 relative">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleLightSelect('r')}
                    aria-pressed={lightMode === 'r'}
                    className={`siren-btn py-2.5 px-2 text-xs sm:text-sm ${
                      lightMode === 'r' ? 'active' : ''
                    }`}
                  >
                    Красн / син
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLightSelect('w')}
                    aria-pressed={lightMode === 'w'}
                    className={`siren-btn py-2.5 px-2 text-xs sm:text-sm ${
                      lightMode === 'w' ? 'active' : ''
                    }`}
                  >
                    Белый строб
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLightSelect('a')}
                    aria-pressed={lightMode === 'a'}
                    className={`siren-btn py-2.5 px-2 text-xs sm:text-sm ${
                      lightMode === 'a' ? 'active' : ''
                    }`}
                  >
                    Жёлтый
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setLightMode('')}
                  className="siren-btn stop-switch w-full mt-2 py-2.5 text-sm"
                >
                  Выключить свет
                </button>
              </div>
            </section>

            {/* Settings & FX Section (Replaces FX tab in bottom bar and desktop sidebar) */}
            <section
              aria-label="Настройки пульта"
              className={activeTab === 'settings' ? 'block' : 'hidden lg:block'}
            >
              <h2 className="text-base font-extrabold text-white flex items-center gap-2 mb-1.5 px-1">
                <Settings className="w-4 h-4 text-[var(--acc)] stroke-[2.2]" aria-hidden="true" />
                <span>Настройки</span>
              </h2>
              <div className="panel-surface p-3.5 sm:p-4 space-y-4">
                {/* Flag Selector (1, multiple, or all flags + Circassia) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">Флаги на пульте</span>
                    <button
                      type="button"
                      onClick={handleSelectAllFlags}
                      className="text-[11px] font-bold text-[var(--acc)] hover:underline cursor-pointer"
                    >
                      Выбрать все ({FLAG_OPTIONS.length})
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {FLAG_OPTIONS.map((f) => {
                      const active = enabledFlags.includes(f.id);
                      return (
                        <div
                          key={f.id}
                          className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 transition-colors ${
                            active
                              ? 'border-[var(--acc)] bg-white/10'
                              : 'border-white/10 bg-black/30 opacity-75'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleFlag(f.id)}
                            aria-pressed={active}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <SingleFlagSvg id={f.id} width={26} height={17} />
                            <span className="text-xs font-bold text-white truncate">{f.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectSingleFlag(f.id)}
                            title={`Оставить только флаг: ${f.label}`}
                            className="text-[10px] font-extrabold text-[var(--acc)] px-1.5 py-0.5 rounded bg-black/45 hover:bg-black/70 shrink-0 cursor-pointer"
                          >
                            1
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Theme & Background Audio Quick Toggles */}
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <span className="block text-xs font-bold text-white">Оформление и фон</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUiTheme('hardware');
                        storage.set('alpan_theme', 'hardware');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2 px-2.5 text-xs ${
                        uiTheme === 'hardware' ? 'active' : ''
                      }`}
                    >
                      Чёрный ABS
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUiTheme('glass');
                        storage.set('alpan_theme', 'glass');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2 px-2.5 text-xs ${
                        uiTheme === 'glass' ? 'active' : ''
                      }`}
                    >
                      Liquid Glass
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBgMusicMode('playback');
                        storage.set('alpan_session_v2', 'playback');
                        engineRef.current?.setSessionType('playback');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2 px-2.5 text-xs ${
                        bgMusicMode === 'playback' ? 'active' : ''
                      }`}
                    >
                      Только сирена
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBgMusicMode('ambient');
                        storage.set('alpan_session_v2', 'ambient');
                        engineRef.current?.setSessionType('ambient');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2 px-2.5 text-xs ${
                        bgMusicMode === 'ambient' ? 'active' : ''
                      }`}
                    >
                      Поверх музыки
                    </button>
                  </div>
                </div>

                {/* Compact Assembled MAN Settings inside Settings Tab */}
                <div className="border-t border-white/10 pt-3">
                  <ManSettingsPanel
                    manConfig={manConfig}
                    manSiren={manSiren}
                    manStyle={manStyle}
                    onChangeConfig={handleManConfigChange}
                    onChangeManSiren={handleManSirenChange}
                    onChangeManStyle={handleManStyleChange}
                  />
                </div>

                {/* Open Full Hardware Settings Modal + Quick File Picker */}
                <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setSettingsOpen(true);
                    }}
                    className="siren-btn py-2.5 px-3 text-xs flex items-center justify-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Все настройки</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => radioInputRef.current?.click()}
                    className="siren-btn py-2.5 px-3 text-xs flex items-center justify-center gap-1.5"
                  >
                    <FileAudio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {engineSnap.radioName ? engineSnap.radioName : 'Трек RADIO'}
                    </span>
                  </button>
                </div>

                {/* Acoustic FX Boost Sub-block */}
                <div className="border-t border-white/10 pt-3 relative space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[var(--acc)]" aria-hidden="true" />
                      <span>Усиление и эхо (FX)</span>
                    </span>
                  </div>

                  {(
                    <>
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-bold text-white">Усиление мощности</span>
                          <span className="mono-nums font-extrabold text-[var(--acc)]">
                            {fxBoost >= 2.48 ? 'МАКС (250%)' : `${Math.round(fxBoost * 100)}%`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={100}
                            max={250}
                            step={5}
                            value={Math.round(fxBoost * 100)}
                            aria-label="Усиление громкости в FX до максимума"
                            onChange={(e) => {
                              const boost = Number(e.target.value) / 100;
                              setFxBoost(boost);
                              engineRef.current?.setFxBoost(boost);
                            }}
                            className="flex-1 accent-[var(--acc)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = fxBoost >= 2.48 ? 1.0 : 2.5;
                              setFxBoost(next);
                              engineRef.current?.setFxBoost(next);
                              if (next >= 2.48) {
                                setVolume(1.0);
                                engineRef.current?.setVolume(1.0);
                                setToneVal(8000);
                                engineRef.current?.setTone(8000);
                              }
                              triggerHaptic(12);
                            }}
                            className={`siren-btn min-h-[32px] px-2.5 py-1 text-xs font-extrabold shrink-0 ${
                              fxBoost >= 2.48 ? 'horn-active' : 'active'
                            }`}
                          >
                            {fxBoost >= 2.48 ? '100%' : 'МАКС'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-[var(--dim)] mb-1">
                          <span>Эхо (улица)</span>
                          <span className="mono-nums text-white font-bold">
                            {Math.round(echoVal * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(echoVal * 100)}
                          aria-label="Эхо улица"
                          onChange={(e) => {
                            const val = Number(e.target.value) / 100;
                            setEchoVal(val);
                            engineRef.current?.setEcho(val);
                          }}
                          className="w-full accent-[var(--acc)]"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-[var(--dim)] mb-1">
                          <span>Туннель (объёмное эхо)</span>
                          <span className="mono-nums text-white font-bold">
                            {Math.round(tunnelVal * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(tunnelVal * 100)}
                          aria-label="Туннель объёмное эхо"
                          onChange={(e) => {
                            const val = Number(e.target.value) / 100;
                            setTunnelVal(val);
                            engineRef.current?.setTunnel(val);
                          }}
                          className="w-full accent-[var(--acc)]"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-[var(--dim)] mb-1">
                          <span>Резкость звука (глухой → звонкий)</span>
                          <span className="mono-nums text-white font-bold">{toneVal} Гц</span>
                        </div>
                        <input
                          type="range"
                          min={800}
                          max={8000}
                          step={50}
                          value={toneVal}
                          aria-label="Резкость звука"
                          onChange={(e) => {
                            const freq = Number(e.target.value);
                            setToneVal(freq);
                            engineRef.current?.setTone(freq);
                          }}
                          className="w-full accent-[var(--acc)]"
                        />
                      </div>
                    </>
                  )}
                  {/* Add to Home Screen Quick Card inside Settings tab */}
                  <div className="rounded-xl border border-white/12 bg-black/35 p-3 space-y-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src="pwa-192x192.png"
                        alt="Иконка Alpan 7007"
                        className="w-10 h-10 rounded-xl border border-white/20 shrink-0 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold text-white">
                          Добавить на главный экран
                        </span>
                        <span className="block text-[11px] text-[var(--dim)]">
                          {pwaInstall.isInstalled
                            ? 'Уже установлено как приложение'
                            : 'Быстрый запуск и стабильный звук'}
                        </span>
                      </div>
                      {!pwaInstall.isInstalled && pwaInstall.isInstallable && (
                        <button
                          type="button"
                          onClick={() => void pwaInstall.install()}
                          className="siren-btn active px-3 py-1.5 text-xs flex items-center gap-1 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Добавить</span>
                        </button>
                      )}
                    </div>
                    {!pwaInstall.isInstalled && (
                      <div className="text-[11px] text-white/80 leading-relaxed space-y-1">
                        <p>
                          <strong className="text-white">iPhone (Safari):</strong> нажми{' '}
                          <span className="text-[var(--acc)] font-semibold">«Поделиться»</span> (квадрат со стрелкой вверх) →{' '}
                          <span className="text-white font-semibold">«На экран Домой»</span> → «Добавить».
                        </p>
                        <p>
                          <strong className="text-white">Android (Chrome):</strong> открой меню{' '}
                          <span className="text-[var(--acc)] font-semibold">⋮</span> →{' '}
                          <span className="text-white font-semibold">«Добавить на гл. экран»</span> или «Установить приложение».
                        </p>
                      </div>
                    )}
                  </div>

                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Global Persistent Footer */}
        <footer className="mt-3 pt-2 border-t border-white/10 flex justify-center">
          <BrandWatermark compact flags={enabledFlags} />
        </footer>
      </div>

      {/* Compact Mobile Bottom Navigation */}
      <nav
        aria-label="Разделы пульта"
        className="bottom-dock lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(6px+env(safe-area-inset-bottom))] w-[min(420px,calc(100%-12px))] grid grid-cols-4 p-1 rounded-[18px] z-20"
      >
        {(
          [
            { id: 'siren', label: 'Сирена', icon: Radio },
            { id: 'modes', label: 'СГУ', icon: Waves },
            { id: 'light', label: 'Свет', icon: Lightbulb },
            { id: 'settings', label: 'Настройки', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabSelect(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center rounded-[14px] transition-colors relative cursor-pointer ${
                isActive ? 'bg-white/15 text-[var(--acc)]' : 'text-[var(--dim)]'
              }`}
            >
              <div className="relative">
                <Icon className="w-4.5 h-4.5 stroke-[2.2]" aria-hidden="true" />
              </div>
              <span className="text-[10.5px] font-bold mt-0.5 whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Settings Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="panel-surface w-full max-w-md max-h-[88dvh] overflow-y-auto p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="settings-title" className="text-lg font-extrabold text-white">
                Настройки пульта
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Закрыть настройки"
                className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 0. Flags Customization (including Circassia) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Флаги на пульте</h3>
                <button
                  type="button"
                  onClick={handleSelectAllFlags}
                  className="text-xs font-bold text-[var(--acc)] hover:underline cursor-pointer"
                >
                  Выбрать все
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FLAG_OPTIONS.map((f) => {
                  const active = enabledFlags.includes(f.id);
                  return (
                    <div
                      key={f.id}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 transition-colors ${
                        active
                          ? 'border-[var(--acc)] bg-white/10'
                          : 'border-white/10 bg-black/30 opacity-75'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleFlag(f.id)}
                        aria-pressed={active}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <SingleFlagSvg id={f.id} width={26} height={17} />
                        <span className="text-xs font-bold text-white truncate">{f.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectSingleFlag(f.id)}
                        title={`Только ${f.label}`}
                        className="text-[10px] font-extrabold text-[var(--acc)] px-1.5 py-0.5 rounded bg-black/45 hover:bg-black/70 shrink-0 cursor-pointer"
                      >
                        1
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 1. Theme Switcher */}
            <div className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-sm font-bold text-white">Оформление</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUiTheme('hardware');
                    storage.set('alpan_theme', 'hardware');
                    triggerHaptic(8);
                  }}
                  className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                    uiTheme === 'hardware' ? 'active' : ''
                  }`}
                >
                  <span className="block font-bold">Реальный пульт</span>
                  <span className="block text-[11px] font-normal text-white/70 mt-0.5">
                    Чёрный корпус ABS
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUiTheme('glass');
                    storage.set('alpan_theme', 'glass');
                    triggerHaptic(8);
                  }}
                  className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                    uiTheme === 'glass' ? 'active' : ''
                  }`}
                >
                  <span className="block font-bold">Liquid Glass</span>
                  <span className="block text-[11px] font-normal text-white/70 mt-0.5">
                    Стекло и цвет
                  </span>
                </button>
              </div>
            </div>

            {/* 2. Background music mixing */}
            <div className="space-y-2.5 border-t border-white/10 pt-4">
              <div>
                <h3 className="text-sm font-bold text-white">Музыка в фоне</h3>
                <p className="text-xs text-[var(--dim)] mt-0.5">
                  Работает с Яндекс Музыкой, Spotify и YouTube Music.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBgMusicMode('playback');
                    storage.set('alpan_session_v2', 'playback');
                    engineRef.current?.setSessionType('playback');
                    triggerHaptic(8);
                  }}
                  className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                    bgMusicMode === 'playback' ? 'active' : ''
                  }`}
                >
                  <span className="block font-bold">Только сирена</span>
                  <span className="block text-[11px] font-normal text-white/75 mt-0.5">
                    Громко в Safari
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBgMusicMode('ambient');
                    storage.set('alpan_session_v2', 'ambient');
                    engineRef.current?.setSessionType('ambient');
                    triggerHaptic(8);
                  }}
                  className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                    bgMusicMode === 'ambient' ? 'active' : ''
                  }`}
                >
                  <span className="block font-bold">Поверх музыки</span>
                  <span className="block text-[11px] font-normal text-white/75 mt-0.5">
                    Снимите беззвучный
                  </span>
                </button>
              </div>
              <p className="text-xs text-[var(--ok)] font-medium">
                Записи загружены: {engineSnap.loadedCount} из {engineSnap.totalCount}
              </p>
            </div>

            {/* 3. MAN Settings & Behavior */}
            <div className="border-t border-white/10 pt-4">
              <ManSettingsPanel
                manConfig={manConfig}
                manSiren={manSiren}
                manStyle={manStyle}
                onChangeConfig={handleManConfigChange}
                onChangeManSiren={handleManSirenChange}
                onChangeManStyle={handleManStyleChange}
              />
            </div>

            {/* 4. PTT Mic gain */}
            <div className="space-y-2.5 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white text-sm">Микрофон (PA / PTT)</span>
                <span className="mono-nums text-[var(--acc)] font-bold">+{micDb} дБ</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={2}
                value={micDb}
                aria-label="Усиление микрофона"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMicDb(val);
                  storage.set('alpan_mic_db', String(val));
                  engineRef.current?.setMicDb(val);
                }}
                className="w-full accent-[var(--acc)]"
              />
              {engineSnap.micOn && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.disableMic()}
                  className="siren-btn stop-switch w-full py-2.5 px-3 text-xs flex items-center justify-center gap-2"
                >
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                  <span>Отключить микрофон</span>
                </button>
              )}
            </div>

            {/* 5. RADIO custom track */}
            <div className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-sm font-bold text-white">Своя музыка в RADIO</h3>
              <input
                ref={radioInputRef}
                type="file"
                accept="audio/*"
                onChange={(e) => void handleRadioFileSelect(e)}
                className="hidden"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => radioInputRef.current?.click()}
                  className="siren-btn flex-1 py-2.5 px-3 text-xs flex items-center justify-center gap-2"
                >
                  <FileAudio className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {engineSnap.radioName ? engineSnap.radioName : 'Выбрать трек'}
                  </span>
                </button>
                {engineSnap.radioName && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearRadioFile()}
                    aria-label="Убрать трек RADIO"
                    className="siren-btn stop-switch px-3.5 py-2.5"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {radioError && <p className="text-xs text-rose-300">{radioError}</p>}
            </div>

            {/* 6. Feedback & Wake Lock */}
            <div className="space-y-2.5 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-white">Щелчки кнопок</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !beepEnabled;
                    setBeepEnabled(next);
                    storage.set('alpan_beep', next ? '1' : '0');
                    engineRef.current?.setBeepEnabled(next);
                  }}
                  aria-pressed={beepEnabled}
                  className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${beepEnabled ? 'active' : ''}`}
                >
                  {beepEnabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-white">Вибро-отклик</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !hapticEnabled;
                    setHapticEnabled(next);
                    storage.set('alpan_haptic', next ? '1' : '0');
                  }}
                  aria-pressed={hapticEnabled}
                  className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${hapticEnabled ? 'active' : ''}`}
                >
                  {hapticEnabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-semibold text-white">Не выключать экран</span>
                  <span className="block text-[11px] text-[var(--dim)]">
                    {wakeLock.supported
                      ? wakeLock.active
                        ? 'Экран активен'
                        : 'Включается при нажатии'
                      : 'Не поддерживается'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => wakeLock.setEnabled(!wakeLock.enabled)}
                  disabled={!wakeLock.supported}
                  aria-pressed={wakeLock.enabled}
                  className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${
                    wakeLock.enabled ? 'active' : ''
                  }`}
                >
                  {wakeLock.enabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-semibold text-white">Авто-приглушение (Ducking)</span>
                  <span className="block text-[11px] text-[var(--dim)]">
                    Приглушать основную сирену при MAN / HORN / PTT (по умолчанию выкл)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !duckingEnabled;
                    setDuckingEnabled(next);
                    storage.set('alpan_ducking', next ? '1' : '0');
                    engineRef.current?.setDuckingEnabled(next);
                  }}
                  aria-pressed={duckingEnabled}
                  className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${
                    duckingEnabled ? 'active' : ''
                  }`}
                >
                  {duckingEnabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>
            </div>

            {/* 7. Add to Home Screen (PWA) Guide + Icon Preview */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center gap-3">
                <img
                  src="pwa-192x192.png"
                  alt="Иконка приложения Alpan 7007"
                  className="w-12 h-12 rounded-2xl border border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.5)] shrink-0 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[var(--acc)] shrink-0" aria-hidden="true" />
                    <span>Добавить на главный экран</span>
                  </h3>
                  <p className="text-[11px] text-[var(--dim)] mt-0.5 leading-snug">
                    {pwaInstall.isInstalled
                      ? 'Приложение уже установлено на экран Домой.'
                      : 'Установи пульт как отдельное приложение с иконкой — работает без браузерной строки и стабильнее поверх музыки.'}
                  </p>
                </div>
              </div>

              {!pwaInstall.isInstalled && pwaInstall.isInstallable && (
                <button
                  type="button"
                  onClick={() => void pwaInstall.install()}
                  className="siren-btn active w-full py-2.5 px-3 text-xs flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Установить на главный экран</span>
                </button>
              )}

              {!pwaInstall.isInstalled && (
                <div className="space-y-2 rounded-xl border border-white/10 bg-black/35 p-3 text-[11px] text-white/80 leading-relaxed">
                  <div>
                    <p className="font-bold text-white flex items-center gap-1.5 mb-1">
                      <Share className="w-3.5 h-3.5 text-[var(--acc)] shrink-0" aria-hidden="true" />
                      <span>На iPhone / iPad (через Safari):</span>
                    </p>
                    <ol className="list-decimal pl-4 space-y-0.5">
                      <li>Открой сайт именно в браузере <strong className="text-white">Safari</strong>.</li>
                      <li>Нажми кнопку <strong className="text-white">«Поделиться»</strong> (квадрат со стрелкой вверх внизу экрана).</li>
                      <li>Прокрути вниз и нажми <strong className="text-white">«На экран «Домой»»</strong> → <strong className="text-[var(--acc)]">«Добавить»</strong>.</li>
                    </ol>
                  </div>
                  <div className="pt-2 border-t border-white/10">
                    <p className="font-bold text-white mb-1">На Android (через Chrome):</p>
                    <ol className="list-decimal pl-4 space-y-0.5">
                      <li>Нажми на три точки <strong className="text-white">⋮</strong> в правом верхнем углу браузера.</li>
                      <li>Выбери <strong className="text-white">«Добавить на гл. экран»</strong> или <strong className="text-white">«Установить приложение»</strong>.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[11px] text-[var(--dim)] leading-relaxed">
              Hazard 7007, HAZARD ALPAN и К-13 используют реальные рупорные звуки, физику MAN и мягкий хвост SHORT. Элина и Грач без изменений.
            </div>

            <BrandWatermark compact flags={enabledFlags} className="pt-2 border-t border-white/10" />
          </div>
        </div>
      )}

      {/* Microphone Audio Session Warning Modal (for PTT mic talkover) */}
      {micWarningOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mic-warn-title"
        >
          <div className="panel-surface w-full max-w-sm p-5 text-left">
            <div className="flex items-start justify-between gap-3 mb-2">
              <h2 id="mic-warn-title" className="text-base font-extrabold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--acc)] shrink-0" aria-hidden="true" />
                <span>Микрофон для громкой связи (PTT)</span>
              </h2>
              <button
                type="button"
                onClick={() => setMicWarningOpen(false)}
                aria-label="Закрыть предупреждение"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-white/80 leading-relaxed mb-3.5">
              Включение микрофона для кнопки PTT может приостановить фоновую музыку в других приложениях. Режимы сирены и фразы ДПС работают поверх музыки.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  setMicConfirmed(true);
                  setMicWarningOpen(false);
                  const ok = await engineRef.current?.authorizeMic();
                  if (!ok) {
                    setMicStatusMsg(engineRef.current?.lastMicError || 'Нет доступа к микрофону.');
                  }
                }}
                className="siren-btn active w-full py-2.5 text-xs"
              >
                Разрешить микрофон (PTT)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMicWarningOpen(false);
                }}
                className="w-full py-2 text-xs text-[var(--dim)] hover:text-white"
              >
                Отмена
              </button>
            </div>
            <BrandWatermark compact flags={enabledFlags} className="mt-3 pt-2.5 border-t border-white/10" />
          </div>
        </div>
      )}

      {/* Photosensitive Epilepsy Warning Modal */}
      {strobeConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="strobe-warn-title"
        >
          <div className="panel-surface w-full max-w-sm p-5 text-left">
            <h2 id="strobe-warn-title" className="text-base font-extrabold text-white flex items-center gap-2 mb-2">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
              <span>Предупреждение о стробоскопе</span>
            </h2>
            <p className="text-xs text-white/80 leading-relaxed mb-3.5">
              Белый строб создаёт высокочастотные вспышки (&gt;10 Гц), которые могут вызвать дискомфорт у людей с фотосенситивной эпилепсией.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStrobeConfirmOpen(false)}
                className="siren-btn flex-1 py-2.5 text-xs"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  setStrobeAcknowledged(true);
                  setStrobeConfirmOpen(false);
                  setLightMode('w');
                }}
                className="siren-btn horn-active flex-1 py-2.5 text-xs"
              >
                Включить
              </button>
            </div>
            <BrandWatermark compact flags={enabledFlags} className="mt-3 pt-2.5 border-t border-white/10" />
          </div>
        </div>
      )}
    </>
  );
}
