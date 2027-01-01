import { soundEngine } from './audio';
import { Language, TRANSLATIONS } from './i18n';
import { LEVELS, TITLE_DIORAMA_LEVEL } from './levels';
import { getDefaultSave } from './storage';
import {
  BuildableBridge,
  Faction,
  FloatingPop,
  GameMode,
  getFactionPalette,
  getTowerMaxLanes,
  getTowerMaxTroops,
  getTowerUpgradeCost,
  getUpgradeBonus,
  getUpgradeCost,
  HudSnapshot,
  Lane,
  LevelDef,
  Mine,
  Particle,
  Projectile,
  ResourceNode,
  SaveData,
  Tower,
  Unit,
  UNIT_TIER_META,
  UnitTier,
  UpgradeKey,
  WORLD_H,
  WORLD_W,
} from './types';

interface LaneEndpoint {
  id: string;
  x: number;
  y: number;
  radius: number;
  kind: 'tower' | 'node';
}

interface SlicePoint {
  x: number;
  y: number;
  life: number;
}

const MAX_PARTICLES = 280;
const MAX_POPS = 28;
const SNAPSHOT_INTERVAL = 0.1; // 10 Hz throttled HUD pushes to React

export class TowerWarEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCache: HTMLCanvasElement;
  private bgCacheLevelId: number | null = null;
  private onSnapshot: (snap: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private resizeObserver: ResizeObserver | null = null;
  private reducedMotion = false;

  // Viewport transform (world -> CSS pixels)
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;
  private portraitRotated = false;
  private viewCenterX = WORLD_W * 0.5;
  private viewCenterY = WORLD_H * 0.5;
  private viewScreenCx = 640;
  private viewScreenCy = 360;

  // State
  private mode: GameMode = 'TITLE';
  private save: SaveData;
  private currentLevel: LevelDef = TITLE_DIORAMA_LEVEL;
  private activeLevelId = 1;
  private elapsedTime = 0;
  private totalTime = 0;
  private hitstopTimer = 0;
  private shakeMag = 0;
  private snapshotAccum = 0;
  private nextUnitId = 1;
  private nextProjId = 1;
  private lastRewardGold = 0;
  private lastStars = 0;
  private capturesCount = 0;
  private lossesCount = 0;
  private laneSerial = 1;

  // Entities
  private towers: Tower[] = [];
  private nodes: ResourceNode[] = [];
  private mines: Mine[] = [];
  private buildableBridges = new Map<string, BuildableBridge>();
  private lanes: Lane[] = [];
  private units: Unit[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private pops: FloatingPop[] = [];
  private sliceTrail: SlicePoint[] = [];

  // AI timers
  private aiTimerA = 0;
  private aiTimerB = 0;
  private dioramaPlayerTimer = 0;
  private unitDispatchCounter: Record<string, number> = {};
  private relayLaneCursor: Record<string, number> = {};

  // Pointer & Interaction state
  private pointerDown = false;
  private pointerWorldX = 0;
  private pointerWorldY = 0;
  private dragStartWorldX = 0;
  private dragStartWorldY = 0;
  private dragMode: 'none' | 'connect' | 'slice' = 'none';
  private dragSources: string[] = [];
  private hoverTowerId: string | null = null;
  private hoverNodeId: string | null = null;
  private selectedTowerId: string | null = null;
  private lastClickTowerId: string | null = null;
  private lastClickTime = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialSave: SaveData,
    onSnapshot: (snap: HudSnapshot) => void,
    onSaveChange: (save: SaveData) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D context');
    }
    this.ctx = ctx;
    this.bgCache = document.createElement('canvas');
    this.save = initialSave;
    this.onSnapshot = onSnapshot;
    this.persistCallback = onSaveChange;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    soundEngine.setMuted(this.save.muted);

    // Pre-allocate particle & pop pools
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#fff',
        alpha: 1,
        life: 0,
        maxLife: 1,
        shape: 'circle',
        rot: 0,
        vRot: 0,
        gravity: 0,
      });
    }
    for (let i = 0; i < MAX_POPS; i++) {
      this.pops.push({
        active: false,
        x: 0,
        y: 0,
        vy: -28,
        text: '',
        color: '#1e293b',
        life: 0,
        maxLife: 0.9,
        scale: 1,
      });
    }

    this.activeLevelId = Math.min(this.save.unlockedLevel, LEVELS.length);
    this.loadLevel(TITLE_DIORAMA_LEVEL, 'TITLE');
    this.bindEvents();
    this.handleResize();
    this.emitSnapshot();
  }

  private persistCallback: (save: SaveData) => void;

  startLoop() {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
    this.resizeObserver?.disconnect();
  }

  // --- Public API called from React shell ---

  startLevel(levelId?: number) {
    soundEngine.unlock();
    const targetId = levelId ?? this.activeLevelId;
    const def = LEVELS.find((l) => l.id === targetId) ?? LEVELS[0];
    this.activeLevelId = def.id;
    this.loadLevel(def, 'PLAYING');
    soundEngine.playTowerSelect(1);
    this.emitSnapshot();
  }

  restartLevel() {
    this.startLevel(this.activeLevelId);
  }

  nextLevel() {
    const nextId = Math.min(this.activeLevelId + 1, LEVELS.length);
    this.startLevel(nextId);
  }

  returnToTitle() {
    this.loadLevel(TITLE_DIORAMA_LEVEL, 'TITLE');
    this.emitSnapshot();
  }

  togglePause() {
    if (this.mode === 'PLAYING') {
      this.mode = 'PAUSED';
      this.pointerDown = false;
      this.dragMode = 'none';
      this.dragSources = [];
      this.emitSnapshot();
    } else if (this.mode === 'PAUSED') {
      this.mode = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.emitSnapshot();
    }
  }

  toggleMute() {
    soundEngine.unlock();
    this.save = { ...this.save, muted: !this.save.muted };
    soundEngine.setMuted(this.save.muted);
    this.persistCallback(this.save);
    this.emitSnapshot();
  }

  setLanguage(lang: Language) {
    if (this.save.language === lang) return;
    this.save = { ...this.save, language: lang };
    this.persistCallback(this.save);
    this.emitSnapshot();
  }

  applyExternalSave(save: SaveData) {
    this.save = {
      ...save,
      upgrades: { ...save.upgrades },
      starsByLevel: { ...save.starsByLevel },
      bestTimeByLevel: { ...save.bestTimeByLevel },
    };
    soundEngine.setMuted(this.save.muted);
    this.activeLevelId = Math.min(this.save.unlockedLevel, LEVELS.length);
    this.emitSnapshot();
  }

  resetCampaign() {
    soundEngine.unlock();
    const fresh = getDefaultSave();
    this.save = {
      ...fresh,
      muted: this.save.muted,
      language: this.save.language,
    };
    this.activeLevelId = 1;
    this.persistCallback(this.save);
    this.loadLevel(TITLE_DIORAMA_LEVEL, 'TITLE');
    soundEngine.playDenied();
    this.emitSnapshot();
  }

  buyPermanentUpgrade(key: UpgradeKey): boolean {
    soundEngine.unlock();
    const cur = this.save.upgrades[key];
    const cost = getUpgradeCost(key, cur);
    if (cost <= 0 || this.save.gold < cost) {
      soundEngine.playDenied();
      return false;
    }
    this.save = {
      ...this.save,
      gold: this.save.gold - cost,
      upgrades: { ...this.save.upgrades, [key]: cur + 1 },
    };
    this.persistCallback(this.save);
    soundEngine.playUpgrade();
    this.emitSnapshot();
    return true;
  }

  upgradeSelectedTower(): boolean {
    if (this.mode !== 'PLAYING' || !this.selectedTowerId) return false;
    const t = this.getTower(this.selectedTowerId);
    if (!t) return false;
    return this.tryUpgradeTower(t, true);
  }

  getActiveLevelId(): number {
    return this.activeLevelId;
  }

  // --- Level loading ---

  private loadLevel(def: LevelDef, targetMode: GameMode) {
    this.currentLevel = def;
    this.mode = targetMode;
    this.elapsedTime = 0;
    this.hitstopTimer = 0;
    this.shakeMag = 0;
    this.capturesCount = 0;
    this.lossesCount = 0;
    this.lastRewardGold = 0;
    this.lastStars = 0;
    this.lanes = [];
    this.buildableBridges.clear();
    this.units = [];
    this.projectiles = [];
    this.sliceTrail = [];
    this.unitDispatchCounter = {};
    this.relayLaneCursor = {};
    this.dragMode = 'none';
    this.dragSources = [];
    this.selectedTowerId = null;
    this.pointerDown = false;

    for (const p of this.particles) p.active = false;
    for (const pop of this.pops) pop.active = false;

    this.towers = def.towers.map((td, idx) => ({
      id: td.id,
      x: td.x,
      y: td.y,
      faction: td.faction,
      type: td.type,
      level: td.level,
      troops: td.troops,
      radius: this.computeTowerRadius(td.type, td.level),
      spawnAccum: Math.random() * 0.35,
      buildReserve: 0,
      pendingTier: 1,
      dispatchCooldown: 0,
      turretAngle: td.faction === 'player' ? 0 : Math.PI,
      turretCooldown: 0.6 + Math.random() * 0.4,
      turretCharge: 0,
      turretTargetX: td.x,
      turretTargetY: td.y,
      hitFlash: 0,
      captureFlash: 0,
      upgradeFlash: 0,
      aiWindup: 0,
      squash: 0,
      squashVel: 0,
      pulsePhase: idx * 0.9,
    }));

    this.nodes = (def.nodes ?? []).map((nd, idx) => ({
      id: nd.id,
      x: nd.x,
      y: nd.y,
      kind: nd.kind,
      charges: nd.charges,
      maxCharges: nd.charges,
      bonus: nd.bonus ?? (nd.kind === 'gold' ? 8 : 4),
      radius: 26,
      pulsePhase: idx * 1.15,
      hitFlash: 0,
    }));

    // Build invisible single mines & clustered minefields (keeping clear of towers/nodes)
    const builtMines: Mine[] = [];
    const isSpotClear = (mx: number, my: number) => {
      for (const t of this.towers) {
        if (Math.hypot(mx - t.x, my - t.y) < t.radius + 16) return false;
      }
      for (const n of this.nodes) {
        if (Math.hypot(mx - n.x, my - n.y) < n.radius + 12) return false;
      }
      return true;
    };
    for (const md of def.mines ?? []) {
      if (isSpotClear(md.x, md.y)) {
        builtMines.push({
          id: md.id,
          x: md.x,
          y: md.y,
          triggerRadius: md.triggerRadius ?? 19,
          armed: true,
          detonatedAt: -1,
        });
      }
    }
    for (const mf of def.minefields ?? []) {
      const count = Math.max(1, mf.count);
      const r = mf.triggerRadius ?? 18;
      for (let i = 0; i < count; i++) {
        let mx = mf.cx;
        let my = mf.cy;
        if (count > 1) {
          const angle = (i / count) * Math.PI * 2 + 0.35;
          const ringScale = count >= 4 && i % 2 === 1 ? 0.56 : 1.0;
          mx = mf.cx + Math.cos(angle) * mf.spreadX * ringScale;
          my = mf.cy + Math.sin(angle) * mf.spreadY * ringScale;
        }
        if (isSpotClear(mx, my)) {
          builtMines.push({
            id: `${mf.id}_${i}`,
            x: mx,
            y: my,
            triggerRadius: r,
            armed: true,
            detonatedAt: -1,
          });
        }
      }
    }
    this.mines = builtMines;

    this.aiTimerA = def.ai.enemyA?.startingDelay ?? 2.0;
    this.aiTimerB = def.ai.enemyB?.startingDelay ?? 2.5;
    this.dioramaPlayerTimer = 0.6;

    // Seed initial pretty skirmish lanes on the title diorama
    if (targetMode === 'TITLE') {
      this.createLane('t1', 't3', 'player', false);
      this.createLane('t4', 't3', 'enemyA', false);
      this.createLane('t6', 't3', 'enemyB', false);
    }

    this.buildBackgroundCache();
    this.updateViewportTransform();
  }

  private computeTowerRadius(type: Tower['type'], level: 1 | 2 | 3): number {
    const base = type === 'fortress' ? 28 : type === 'factory' ? 26.5 : 25.5;
    return base + (level - 1) * 3.8;
  }

  private buildBackgroundCache() {
    if (this.bgCacheLevelId === this.currentLevel.id && this.bgCache.width === WORLD_W) return;
    this.bgCacheLevelId = this.currentLevel.id;
    const scale = 2; // Crisp 2x cached terrain canvas
    this.bgCache.width = WORLD_W * scale;
    this.bgCache.height = WORLD_H * scale;
    const g = this.bgCache.getContext('2d');
    if (!g) return;
    g.scale(scale, scale);

    const theme = this.currentLevel.theme;

    // Keep background transparent so the viewport-wide daylight gradient fills seamlessly
    g.clearRect(0, 0, WORLD_W, WORLD_H);

    // Subtle organic topographic contour rings (tactical map aesthetic)
    g.strokeStyle = theme.contour;
    g.lineWidth = 1.6;
    const hills = [
      { x: 220, y: 200, r: 155, n: 3 },
      { x: 780, y: 410, r: 175, n: 3 },
      { x: 510, y: 295, r: 220, n: 2 },
    ];
    for (const h of hills) {
      for (let i = 0; i < h.n; i++) {
        const rr = h.r * (0.48 + i * 0.28);
        g.beginPath();
        g.ellipse(h.x, h.y, rr * 1.18, rr * 0.84, 0.2 * i, 0, Math.PI * 2);
        g.stroke();
      }
    }

    // Subtle architectural grid dots
    g.fillStyle = theme.contour;
    for (let x = 50; x < WORLD_W; x += 50) {
      for (let y = 50; y < WORLD_H; y += 50) {
        g.beginPath();
        g.arc(x, y, 1.3, 0, Math.PI * 2);
        g.fill();
      }
    }

    // Water canals / ponds / island moats (skip for buildable-river levels so they draw unclipped past screen edges)
    if (this.currentLevel.water && !this.currentLevel.requiresBridges) {
      this.renderWaterZones(g);
    }

    // Bridges across water
    if (this.currentLevel.bridges) {
      for (const b of this.currentLevel.bridges) {
        const angle = Math.atan2(b.y2 - b.y1, b.x2 - b.x1);
        const len = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
        g.save();
        g.translate((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
        g.rotate(angle);
        // Shadow
        g.fillStyle = 'rgba(15, 23, 42, 0.14)';
        this.roundRect(g, -len / 2, -b.width / 2 + 5, len, b.width, 6);
        g.fill();
        // Deck
        g.fillStyle = '#e6e1d6';
        this.roundRect(g, -len / 2, -b.width / 2, len, b.width, 6);
        g.fill();
        // Parapets
        g.fillStyle = '#c4bba8';
        g.fillRect(-len / 2 + 2, -b.width / 2, len - 4, 5);
        g.fillRect(-len / 2 + 2, b.width / 2 - 5, len - 4, 5);
        // Plank dividers
        g.strokeStyle = 'rgba(100, 90, 74, 0.18)';
        g.lineWidth = 1.2;
        for (let px = -len / 2 + 16; px < len / 2 - 8; px += 16) {
          g.beginPath();
          g.moveTo(px, -b.width / 2 + 5);
          g.lineTo(px, b.width / 2 - 5);
          g.stroke();
        }
        g.restore();
      }
    }

    // Ground stone pedestals softly outlining every tower spot
    for (const t of this.currentLevel.towers) {
      g.fillStyle = 'rgba(255, 255, 255, 0.28)';
      g.beginPath();
      g.arc(t.x, t.y + 3, this.computeTowerRadius(t.type, t.level) + 12, 0, Math.PI * 2);
      g.fill();
    }

    // Decor props (trees, bushes, rocks, monoliths)
    if (this.currentLevel.decor) {
      for (const d of this.currentLevel.decor) {
        g.save();
        g.translate(d.x, d.y);
        g.scale(d.scale, d.scale);
        g.rotate(d.rot);
        if (d.kind === 'tree') {
          g.fillStyle = 'rgba(30, 41, 59, 0.12)';
          g.beginPath();
          g.arc(4, 7, 17, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = theme.treeDark;
          g.beginPath();
          g.arc(0, 0, 16, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = theme.tree;
          g.beginPath();
          g.arc(-2.5, -2.5, 13, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.beginPath();
          g.arc(-5, -5, 6, 0, Math.PI * 2);
          g.fill();
        } else if (d.kind === 'bush') {
          g.fillStyle = 'rgba(30, 41, 59, 0.09)';
          g.beginPath();
          g.ellipse(3, 5, 15, 10, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = theme.tree;
          g.beginPath();
          g.arc(-5, 0, 8, 0, Math.PI * 2);
          g.arc(5, 1, 7, 0, Math.PI * 2);
          g.arc(0, -4, 7, 0, Math.PI * 2);
          g.fill();
        } else if (d.kind === 'rock') {
          g.fillStyle = 'rgba(30, 41, 59, 0.12)';
          g.beginPath();
          g.ellipse(3, 5, 14, 10, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = theme.stone;
          g.beginPath();
          g.moveTo(-13, 4);
          g.lineTo(-8, -9);
          g.lineTo(6, -10);
          g.lineTo(14, 2);
          g.lineTo(5, 10);
          g.lineTo(-9, 9);
          g.closePath();
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.28)';
          g.beginPath();
          g.moveTo(-8, -9);
          g.lineTo(6, -10);
          g.lineTo(2, 0);
          g.lineTo(-10, -1);
          g.closePath();
          g.fill();
        } else if (d.kind === 'monolith') {
          g.fillStyle = 'rgba(30, 41, 59, 0.14)';
          this.roundRect(g, -9, -7, 22, 22, 5);
          g.fill();
          g.fillStyle = theme.stone;
          this.roundRect(g, -11, -11, 22, 22, 5);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.42)';
          this.roundRect(g, -7, -7, 14, 14, 3);
          g.fill();
        }
        g.restore();
      }
    }
  }

  // --- Event binding ---

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private unbindEvents() {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private onWindowBlur = () => {
    this.pointerDown = false;
    this.dragMode = 'none';
    this.dragSources = [];
  };

  private handleResize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.viewW = Math.max(320, rect.width);
    this.viewH = Math.max(240, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
    this.updateViewportTransform();
  }

  private updateViewportTransform() {
    if (this.mode === 'TITLE') {
      this.portraitRotated = false;
      const availW = Math.max(200, this.viewW - 24);
      const availH = Math.max(160, this.viewH - 24);
      this.worldScale =
        this.viewW > 860
          ? Math.min((this.viewW * 1.08) / WORLD_W, (this.viewH * 1.08) / WORLD_H)
          : Math.min(availW / WORLD_W, availH / WORLD_H);
      this.viewCenterX = WORLD_W * 0.5;
      this.viewCenterY = WORLD_H * 0.5;
      this.viewScreenCx = this.viewW * 0.5;
      this.viewScreenCy = this.viewH * 0.5;
      this.worldOffsetX = (this.viewW - WORLD_W * this.worldScale) * 0.5;
      this.worldOffsetY = (this.viewH - WORLD_H * this.worldScale) * 0.5;
      return;
    }

    // On phones & portrait tablets, rotate the battlefield 90° so the player's towers sit
    // comfortably at the bottom (thumb zone) and enemy towers at the top, filling vertical space!
    this.portraitRotated = this.viewH > this.viewW * 1.05;

    const isNarrow = this.viewW < 640;
    const padX = isNarrow ? 10 : 24;
    const padTop = isNarrow ? 92 : 76;
    const padBottom = isNarrow ? 54 : 58;
    const availW = Math.max(200, this.viewW - padX * 2);
    const availH = Math.max(180, this.viewH - padTop - padBottom);

    let minX = WORLD_W;
    let maxX = 0;
    let minY = WORLD_H;
    let maxY = 0;
    if (this.towers.length > 0) {
      for (const t of this.towers) {
        const marginX = this.portraitRotated ? t.radius + 36 : t.radius + 38;
        const marginY = this.portraitRotated ? t.radius + 28 : t.radius + 44;
        minX = Math.min(minX, t.x - marginX);
        maxX = Math.max(maxX, t.x + marginX);
        minY = Math.min(minY, t.y - marginY);
        maxY = Math.max(maxY, t.y + marginY);
      }
      for (const n of this.nodes) {
        const marginX = this.portraitRotated ? n.radius + 28 : n.radius + 30;
        const marginY = this.portraitRotated ? n.radius + 24 : n.radius + 32;
        minX = Math.min(minX, n.x - marginX);
        maxX = Math.max(maxX, n.x + marginX);
        minY = Math.min(minY, n.y - marginY);
        maxY = Math.max(maxY, n.y + marginY);
      }
    } else {
      minX = 0;
      minY = 0;
      maxX = WORLD_W;
      maxY = WORLD_H;
    }

    const contentW = Math.max(300, maxX - minX);
    const contentH = Math.max(220, maxY - minY);
    const fitScale = this.portraitRotated
      ? Math.min(availW / contentH, availH / contentW)
      : Math.min(availW / contentW, availH / contentH);
    this.worldScale = Math.min(fitScale, 1.55);

    this.viewCenterX = (minX + maxX) * 0.5;
    this.viewCenterY = (minY + maxY) * 0.5;
    this.viewScreenCx = this.viewW * 0.5;
    this.viewScreenCy = padTop + availH * 0.5;
    this.worldOffsetX = this.viewScreenCx - this.viewCenterX * this.worldScale;
    this.worldOffsetY = this.viewScreenCy - this.viewCenterY * this.worldScale;
  }

  private screenToWorld(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const dx = (sx - this.viewScreenCx) / this.worldScale;
    const dy = (sy - this.viewScreenCy) / this.worldScale;
    if (this.portraitRotated) {
      return {
        x: this.viewCenterX - dy,
        y: this.viewCenterY + dx,
      };
    }
    return {
      x: this.viewCenterX + dx,
      y: this.viewCenterY + dy,
    };
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (this.mode !== 'PLAYING') return;
    soundEngine.unlock();
    const p = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.findTowerAt(p.x, p.y, 12);
    if (hit && hit.faction === 'player') {
      const removed = this.clearOutgoingLanes(hit.id);
      if (removed > 0) {
        soundEngine.playLaneCut();
        this.spawnBurst(hit.x, hit.y, '#94a3b8', 8, 'spark');
      }
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button === 2) return; // handled by contextmenu
    soundEngine.unlock();
    if (this.mode !== 'PLAYING') return;

    const p = this.screenToWorld(e.clientX, e.clientY);
    this.pointerWorldX = p.x;
    this.pointerWorldY = p.y;
    this.dragStartWorldX = p.x;
    this.dragStartWorldY = p.y;
    this.pointerDown = true;

    // 1. Check direct click on a golden upgrade badge first (easy 1-tap upgrade!)
    for (const t of this.towers) {
      if (this.canUpgradeTower(t) && t.faction === 'player') {
        const badge = this.getUpgradeBadgePos(t);
        if (Math.hypot(p.x - badge.x, p.y - badge.y) <= 22) {
          this.tryUpgradeTower(t, true);
          this.pointerDown = false;
          this.dragMode = 'none';
          return;
        }
      }
    }

    // 2. Check tower grab for drag-to-connect
    const hit = this.findTowerAt(p.x, p.y, 14);
    if (hit && hit.faction === 'player') {
      this.dragMode = 'connect';
      this.dragSources = [hit.id];
      this.selectedTowerId = hit.id;
      hit.squash = 0.12;
      soundEngine.playTowerSelect(0);
      this.emitSnapshot();
      return;
    }

    // 3. Otherwise empty terrain -> Slice mode to sever player supply lanes
    this.dragMode = 'slice';
    this.selectedTowerId = null;
    this.sliceTrail = [{ x: p.x, y: p.y, life: 0.25 }];
    this.emitSnapshot();
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.screenToWorld(e.clientX, e.clientY);
    const prevX = this.pointerWorldX;
    const prevY = this.pointerWorldY;
    this.pointerWorldX = p.x;
    this.pointerWorldY = p.y;

    const hov = this.findTowerAt(p.x, p.y, 14);
    this.hoverTowerId = hov ? hov.id : null;
    const hovNode = !hov ? this.findNodeAt(p.x, p.y, 14) : null;
    this.hoverNodeId = hovNode ? hovNode.id : null;

    if (!this.pointerDown || this.mode !== 'PLAYING') return;

    if (this.dragMode === 'connect') {
      // Multi-tower chain drag: brushing over additional friendly towers adds them!
      if (hov && hov.faction === 'player' && !this.dragSources.includes(hov.id)) {
        const distFromStart = Math.hypot(p.x - this.dragStartWorldX, p.y - this.dragStartWorldY);
        if (distFromStart > 28) {
          this.dragSources.push(hov.id);
          hov.squash = 0.14;
          soundEngine.playTowerSelect(this.dragSources.length - 1);
        }
      }
    } else if (this.dragMode === 'slice') {
      this.sliceTrail.push({ x: p.x, y: p.y, life: 0.25 });
      if (this.sliceTrail.length > 26) this.sliceTrail.shift();
      this.checkSliceLanes(prevX, prevY, p.x, p.y);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    this.pointerDown = false;

    if (this.mode !== 'PLAYING') {
      this.dragMode = 'none';
      this.dragSources = [];
      return;
    }

    const p = this.screenToWorld(e.clientX, e.clientY);
    const dragDist = Math.hypot(p.x - this.dragStartWorldX, p.y - this.dragStartWorldY);

    if (this.dragMode === 'connect') {
      const target = this.findTargetAt(p.x, p.y, 20);
      const now = performance.now();

      if (dragDist < 16 && this.dragSources.length === 1) {
        // Pure click on a player tower -> check double-click to upgrade
        const clickedId = this.dragSources[0];
        if (this.lastClickTowerId === clickedId && now - this.lastClickTime < 340) {
          const t = this.getTower(clickedId);
          if (t) this.tryUpgradeTower(t, true);
          this.lastClickTowerId = null;
          this.lastClickTime = 0;
        } else {
          this.lastClickTowerId = clickedId;
          this.lastClickTime = now;
        }
      } else if (target) {
        let connected = 0;
        let blocked = 0;
        const targetTower = target.kind === 'tower' ? this.getTower(target.id) : null;
        const targetNode = target.kind === 'node' ? this.getNode(target.id) : null;
        const isReinforce = targetTower?.faction === 'player';
        for (const srcId of this.dragSources) {
          if (srcId === target.id) continue;
          const src = this.getTower(srcId);
          if (src && this.isLaneBlocked(src, target)) {
            blocked++;
            continue;
          }
          const ok = this.createLane(srcId, target.id, 'player', true, target.kind);
          if (ok) connected++;
        }
        if (connected > 0) {
          soundEngine.playLaneConnect(Boolean(isReinforce || targetNode));
          const ringColor = targetNode
            ? targetNode.kind === 'gold'
              ? '#f59e0b'
              : '#94a3b8'
            : isReinforce
              ? '#60a5fa'
              : '#f59e0b';
          this.spawnRing(target.x, target.y, target.radius + 8, ringColor);
        } else if (blocked > 0) {
          soundEngine.playDenied();
          this.spawnPop(target.x, target.y - target.radius - 12, TRANSLATIONS[this.save.language].popBlocked, '#dc2626', 0.95);
        }
      }
    }

    this.dragMode = 'none';
    this.dragSources = [];
    this.emitSnapshot();
  };

  private checkSliceLanes(x1: number, y1: number, x2: number, y2: number) {
    for (let i = this.lanes.length - 1; i >= 0; i--) {
      const lane = this.lanes[i];
      if (lane.faction !== 'player') continue;
      const from = this.getEndpoint(lane.fromId, 'tower');
      const to = this.getEndpoint(lane.toId, lane.toKind);
      if (!from || !to) continue;

      // Sample curve into 6 segments for accurate curved-lane slicing
      let prev = this.evalLanePoint(from, to, lane.curveOffset, 0.08);
      let hit = false;
      let hitX = (x1 + x2) / 2;
      let hitY = (y1 + y2) / 2;
      for (let s = 1; s <= 6; s++) {
        const cur = this.evalLanePoint(from, to, lane.curveOffset, 0.08 + (s / 6) * 0.84);
        if (this.segmentsIntersect(x1, y1, x2, y2, prev.x, prev.y, cur.x, cur.y)) {
          hit = true;
          hitX = (cur.x + prev.x) / 2;
          hitY = (cur.y + prev.y) / 2;
          break;
        }
        prev = cur;
      }

      if (hit) {
        this.lanes.splice(i, 1);
        soundEngine.playLaneCut();
        this.spawnBurst(hitX, hitY, '#3b82f6', 10, 'spark');
        this.spawnRing(hitX, hitY, 16, '#ffffff');
      }
    }
  }

  private getUpgradeBadgePos(t: Tower) {
    const dx = t.radius * 0.9;
    const dy = -t.radius * 0.56;
    if (this.portraitRotated) {
      return {
        x: t.x - dy,
        y: t.y + dx,
      };
    }
    return {
      x: t.x + dx,
      y: t.y + dy,
    };
  }

  private canUpgradeTower(t: Tower): boolean {
    if (t.faction === 'neutral' || t.level >= 3) return false;
    const cost = getTowerUpgradeCost(t.level);
    return Math.floor(t.troops) >= cost + 1;
  }

  private tryUpgradeTower(t: Tower, isPlayerAction: boolean): boolean {
    if (!this.canUpgradeTower(t)) {
      if (isPlayerAction) soundEngine.playDenied();
      return false;
    }
    const cost = getTowerUpgradeCost(t.level);
    t.troops -= cost;
    t.level = (t.level + 1) as 2 | 3;
    t.radius = this.computeTowerRadius(t.type, t.level);
    t.pendingTier = this.getScheduledUnitTier(t, (this.unitDispatchCounter[t.id] ?? 0) + 1);
    t.upgradeFlash = 1.0;
    t.squash = -0.28; // springy upward stretch pop!

    const pal = getFactionPalette(t.faction);
    this.spawnRing(t.x, t.y, t.radius + 16, '#f59e0b');
    this.spawnRing(t.x, t.y, t.radius + 26, pal.light);
    this.spawnBurst(t.x, t.y, '#fbbf24', 18, 'triangle');
    this.spawnPop(t.x, t.y - t.radius - 10, TRANSLATIONS[this.save.language].lvlShort(t.level), '#b45309', 1.15);

    if (t.faction === 'player' && this.mode === 'PLAYING') {
      soundEngine.playUpgrade();
      this.shakeMag = Math.max(this.shakeMag, 4.5);
    } else if (isPlayerAction) {
      soundEngine.playUpgrade();
    }
    // Remove any existing lane that the newly enlarged tower now obstructs
    for (let i = this.lanes.length - 1; i >= 0; i--) {
      const l = this.lanes[i];
      if (l.fromId === t.id || l.toId === t.id) continue;
      const lf = this.getEndpoint(l.fromId, 'tower');
      const lt = this.getEndpoint(l.toId, l.toKind);
      if (lf && lt && this.segmentHitsTower(lf, lt, t, 8)) {
        this.lanes.splice(i, 1);
      }
    }
    this.emitSnapshot();
    return true;
  }

  // --- Lanes management ---

  private segmentHitsTower(
    from: { x: number; y: number },
    to: { x: number; y: number },
    obs: Tower,
    extraPad = 10
  ): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return false;
    const rawT = ((obs.x - from.x) * dx + (obs.y - from.y) * dy) / lenSq;
    if (rawT <= 0.02 || rawT >= 0.98) return false;
    const cx = from.x + rawT * dx;
    const cy = from.y + rawT * dy;
    const dist = Math.hypot(obs.x - cx, obs.y - cy);
    return dist < obs.radius + extraPad;
  }

  private getBlockingTower(
    from: { id?: string; x: number; y: number },
    to: { id?: string; x: number; y: number }
  ): Tower | null {
    let best: Tower | null = null;
    let bestDist = Infinity;
    for (const obs of this.towers) {
      if (obs.id === from.id || obs.id === to.id) continue;
      if (this.segmentHitsTower(from, to, obs, 10)) {
        const d = Math.hypot(obs.x - from.x, obs.y - from.y);
        if (d < bestDist) {
          bestDist = d;
          best = obs;
        }
      }
    }
    return best;
  }

  private distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private traceSmoothPolyline(g: CanvasRenderingContext2D, pts: { x: number; y: number }[], offsetX = 0) {
    if (pts.length < 2) return;
    g.beginPath();
    g.moveTo(pts[0].x + offsetX, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5 + offsetX;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      g.quadraticCurveTo(pts[i].x + offsetX, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    g.lineTo(last.x + offsetX, last.y);
  }

  private renderWaterZones(g: CanvasRenderingContext2D) {
    const zones = this.currentLevel.water;
    if (!zones || zones.length === 0) return;
    const theme = this.currentLevel.theme;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Pass 1: outer sandy/pebble shore borders for all zones
    for (const w of zones) {
      if (w.path && w.path.length >= 2 && w.width) {
        this.traceSmoothPolyline(g, w.path);
        g.strokeStyle = theme.waterEdge;
        g.lineWidth = w.width + 14;
        g.stroke();
        // Subtle wet bank rim shadow
        g.strokeStyle = 'rgba(15, 23, 42, 0.14)';
        g.lineWidth = w.width + 3;
        g.stroke();
      } else {
        g.save();
        g.translate(w.x, w.y);
        g.rotate(w.rot);
        g.fillStyle = theme.waterEdge;
        g.beginPath();
        g.ellipse(0, 0, w.rx + 7, w.ry + 7, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(15, 23, 42, 0.12)';
        g.beginPath();
        g.ellipse(0, 0, w.rx + 1.5, w.ry + 1.5, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // Pass 2: merged main water bodies
    for (const w of zones) {
      if (w.path && w.path.length >= 2 && w.width) {
        this.traceSmoothPolyline(g, w.path);
        g.strokeStyle = theme.water;
        g.lineWidth = w.width;
        g.stroke();
      } else {
        g.save();
        g.translate(w.x, w.y);
        g.rotate(w.rot);
        g.fillStyle = theme.water;
        g.beginPath();
        g.ellipse(0, 0, w.rx, w.ry, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // Pass 3: subtle depth channel (thalweg) & bank highlight ribbons so rivers look alive
    for (const w of zones) {
      if (w.path && w.path.length >= 2 && w.width) {
        this.traceSmoothPolyline(g, w.path);
        g.strokeStyle = 'rgba(29, 78, 216, 0.13)';
        g.lineWidth = w.width * 0.44;
        g.stroke();

        this.traceSmoothPolyline(g, w.path, -w.width * 0.22);
        g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        g.lineWidth = Math.max(3, w.width * 0.14);
        g.stroke();
      } else if (!w.innerRx || !w.innerRy) {
        g.save();
        g.translate(w.x, w.y);
        g.rotate(w.rot);
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.beginPath();
        g.ellipse(-w.rx * 0.14, -w.ry * 0.08, w.rx * 0.56, w.ry * 0.72, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }

    // Pass 4: stamp dry-land islands cleanly inside moats / forked river islands
    for (const w of zones) {
      if (!w.innerRx || !w.innerRy) continue;
      g.save();
      g.translate(w.x, w.y);
      g.rotate(w.rot);
      g.fillStyle = theme.waterEdge;
      g.beginPath();
      g.ellipse(0, 0, w.innerRx + 6, w.innerRy + 6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = theme.bgBase;
      g.beginPath();
      g.ellipse(0, 0, w.innerRx, w.innerRy, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = theme.bgAccent;
      g.globalAlpha = 0.55;
      g.beginPath();
      g.ellipse(-2, -2, w.innerRx * 0.78, w.innerRy * 0.78, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    g.restore();
  }

  private isPointInWater(x: number, y: number): boolean {
    const zones = this.currentLevel.water;
    if (!zones || zones.length === 0) return false;
    // First check if point stands on any dry-land island cutout (moat interior)
    for (const w of zones) {
      if (!w.innerRx || !w.innerRy) continue;
      const dx = x - w.x;
      const dy = y - w.y;
      const cos = Math.cos(-w.rot);
      const sin = Math.sin(-w.rot);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if ((lx * lx) / (w.innerRx * w.innerRx) + (ly * ly) / (w.innerRy * w.innerRy) < 1) {
        return false;
      }
    }
    for (const w of zones) {
      if (w.path && w.path.length >= 2 && w.width) {
        const half = w.width * 0.5;
        for (let i = 0; i < w.path.length - 1; i++) {
          if (this.distToSegment(x, y, w.path[i].x, w.path[i].y, w.path[i + 1].x, w.path[i + 1].y) <= half) {
            return true;
          }
        }
        continue;
      }
      const dx = x - w.x;
      const dy = y - w.y;
      const cos = Math.cos(-w.rot);
      const sin = Math.sin(-w.rot);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if ((lx * lx) / (w.rx * w.rx) + (ly * ly) / (w.ry * w.ry) <= 1) {
        if (w.innerRx && w.innerRy) {
          if ((lx * lx) / (w.innerRx * w.innerRx) + (ly * ly) / (w.innerRy * w.innerRy) < 1) {
            continue;
          }
        }
        return true;
      }
    }
    return false;
  }

  private getBridgeKey(id1: string, id2: string): string {
    return id1 < id2 ? `${id1}|${id2}` : `${id2}|${id1}`;
  }

  private getBridgeKeyForLane(fromId: string, toId: string, toKind: 'tower' | 'node' = 'tower'): string {
    if (toKind === 'node') {
      return `${fromId}|node:${toId}`;
    }
    return this.getBridgeKey(fromId, toId);
  }

  private getWaterIntervalsForPair(
    a: { x: number; y: number },
    b: { x: number; y: number }
  ): Array<{ startT: number; endT: number }> {
    if (!this.currentLevel.requiresBridges || !this.currentLevel.water?.length) return [];
    const totalDist = Math.hypot(b.x - a.x, b.y - a.y);
    if (totalDist < 10) return [];
    // Fine ~5px sampling prevents missing narrow gaps or over-extending onto dry banks
    const samples = Math.max(80, Math.ceil(totalDist / 5));
    const raw: Array<{ startT: number; endT: number }> = [];
    let inWater = false;
    let curStart = 0;

    for (let i = 1; i < samples; i++) {
      const t = i / samples;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      const wet = this.isPointInWater(px, py);
      if (wet && !inWater) {
        inWater = true;
        curStart = t;
      } else if (!wet && inWater) {
        inWater = false;
        raw.push({ startT: curStart, endT: (i - 1) / samples });
      }
    }
    if (inWater) {
      raw.push({ startT: curStart, endT: (samples - 1) / samples });
    }
    if (raw.length <= 1) return raw;

    // Merge only tiny sliver gaps (<= 24px, e.g., forked channel center on Level 12)
    // while keeping genuine dry-land gaps (moat + river on Levels 13–15) strictly separate
    const mergeGapT = 24 / totalDist;
    const merged: Array<{ startT: number; endT: number }> = [raw[0]];
    for (let i = 1; i < raw.length; i++) {
      const prev = merged[merged.length - 1];
      if (raw[i].startT - prev.endT <= mergeGapT) {
        prev.endT = raw[i].endT;
      } else {
        merged.push(raw[i]);
      }
    }
    return merged;
  }

  private getMultiWaterGapPoint(
    a: { x: number; y: number },
    b: { x: number; y: number }
  ): { x: number; y: number } | null {
    const intervals = this.getWaterIntervalsForPair(a, b);
    if (intervals.length < 2) return null;
    const midT = (intervals[0].endT + intervals[1].startT) * 0.5;
    return {
      x: a.x + (b.x - a.x) * midT,
      y: a.y + (b.y - a.y) * midT,
    };
  }

  private getWaterSpanForPair(
    a: { x: number; y: number },
    b: { x: number; y: number }
  ): { tStart: number; tEnd: number; x1: number; y1: number; x2: number; y2: number; totalSegments: number } | null {
    const intervals = this.getWaterIntervalsForPair(a, b);
    // Only build a single continuous bridge over a single contiguous water crossing
    if (intervals.length !== 1) return null;
    const firstT = intervals[0].startT;
    const lastT = intervals[0].endT;
    if (lastT <= firstT) return null;

    const totalDist = Math.hypot(b.x - a.x, b.y - a.y);
    // Slight shoreline overlap so bridge ends seat cleanly on the wet banks (not far inland)
    const padT = Math.min(0.025, 5 / Math.max(80, totalDist));
    const tStart = Math.max(0.05, firstT - padT);
    const tEnd = Math.min(0.95, lastT + padT);
    const x1 = a.x + (b.x - a.x) * tStart;
    const y1 = a.y + (b.y - a.y) * tStart;
    const x2 = a.x + (b.x - a.x) * tEnd;
    const y2 = a.y + (b.y - a.y) * tEnd;
    const spanLen = Math.hypot(x2 - x1, y2 - y1);
    // Keep every plank segment consistently sized (~20px) so no segment looks like 2 chunks at once
    const totalSegments = Math.max(2, Math.round(spanLen / 20));
    return { tStart, tEnd, x1, y1, x2, y2, totalSegments };
  }

  private getOrCreateBridgeForPair(
    fromId: string,
    toId: string,
    toKind: 'tower' | 'node' = 'tower'
  ): BuildableBridge | null {
    if (!this.currentLevel.requiresBridges) return null;
    const key = this.getBridgeKeyForLane(fromId, toId, toKind);
    const existing = this.buildableBridges.get(key);
    if (existing) return existing;

    // For resource nodes, always orient A = tower so builders march out from the tower bank
    const idA = toKind === 'node' ? fromId : fromId < toId ? fromId : toId;
    const idB = toKind === 'node' ? toId : fromId < toId ? toId : fromId;
    const endA = this.getEndpoint(idA, 'tower');
    const endB = this.getEndpoint(idB, toKind);
    if (!endA || !endB) return null;
    const span = this.getWaterSpanForPair(endA, endB);
    if (!span) return null;
    const bridge: BuildableBridge = {
      key,
      idA,
      idB,
      tStart: span.tStart,
      tEnd: span.tEnd,
      x1: span.x1,
      y1: span.y1,
      x2: span.x2,
      y2: span.y2,
      fromA: 0,
      fromB: 0,
      segmentsBuilt: 0,
      totalSegments: span.totalSegments,
      complete: false,
      builtFlash: 0,
    };
    this.buildableBridges.set(key, bridge);
    return bridge;
  }

  private getCrossingBridge(
    from: { id?: string; x: number; y: number; kind?: 'tower' | 'node' },
    to: { id?: string; x: number; y: number; kind?: 'tower' | 'node' }
  ): { bridge: BuildableBridge; span: { x1: number; y1: number; x2: number; y2: number }; ix: number; iy: number } | null {
    if (!this.currentLevel.requiresBridges) return null;
    const span = this.getWaterSpanForPair(from, to);
    if (!span) return null;
    const toKind = to.kind === 'node' ? 'node' : 'tower';
    const pairKey = from.id && to.id ? this.getBridgeKeyForLane(from.id, to.id, toKind) : null;

    for (const br of this.buildableBridges.values()) {
      if (pairKey && br.key === pairKey) continue;
      // Ignore abandoned empty blueprints (no planks built and no active lane)
      if (br.segmentsBuilt <= 0) {
        const hasActiveLane = this.lanes.some(
          (l) => this.getBridgeKeyForLane(l.fromId, l.toId, l.toKind) === br.key
        );
        if (!hasActiveLane) continue;
      }
      if (
        this.segmentsIntersect(
          span.x1,
          span.y1,
          span.x2,
          span.y2,
          br.x1,
          br.y1,
          br.x2,
          br.y2
        )
      ) {
        const ix = this.computeSegmentIntersectionPoint(
          span.x1,
          span.y1,
          span.x2,
          span.y2,
          br.x1,
          br.y1,
          br.x2,
          br.y2
        );
        return {
          bridge: br,
          span,
          ix: ix ? ix.x : (span.x1 + span.x2) * 0.5,
          iy: ix ? ix.y : (span.y1 + span.y2) * 0.5,
        };
      }
    }
    return null;
  }

  private computeSegmentIntersectionPoint(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    x4: number,
    y4: number
  ): { x: number; y: number } | null {
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    return {
      x: x1 + t * (x2 - x1),
      y: y1 + t * (y2 - y1),
    };
  }

  private isLaneBlocked(
    from: { id?: string; x: number; y: number; kind?: 'tower' | 'node' },
    to: { id?: string; x: number; y: number; kind?: 'tower' | 'node' }
  ): boolean {
    if (this.getBlockingTower(from, to) !== null) return true;
    // Prevent a single bridge from jumping across dry land between two separate water zones
    if (this.getWaterIntervalsForPair(from, to).length > 1) return true;
    // Prevent bridges from crossing each other
    if (this.getCrossingBridge(from, to) !== null) return true;
    return false;
  }

  private createLane(
    fromId: string,
    toId: string,
    faction: Faction,
    immediateBurst: boolean,
    toKind: 'tower' | 'node' = 'tower'
  ): boolean {
    const from = this.getTower(fromId);
    const to = this.getEndpoint(toId, toKind);
    if (!from || !to || from.id === to.id || from.faction !== faction) return false;
    if (toKind === 'node') {
      const node = this.getNode(toId);
      if (!node || node.charges <= 0) return false;
    }
    if (this.isLaneBlocked(from, to)) return false;

    // Register a buildable bridge immediately if this lane (to a tower or resource node) crosses water
    const bridge = this.getOrCreateBridgeForPair(fromId, toId, toKind);

    // Duplicate lane? Just bump its flash
    const existing = this.lanes.find((l) => l.fromId === fromId && l.toId === toId && l.toKind === toKind);
    if (existing) {
      existing.flash = 1.0;
      if (immediateBurst) {
        this.dispatchUnit(from, to, existing);
      }
      return true;
    }

    // Check capacity; replace oldest outgoing lane automatically for fluid Tower War control
    const maxLanes = getTowerMaxLanes(from.level);
    const outgoing = this.lanes.filter((l) => l.fromId === fromId);
    if (outgoing.length >= maxLanes) {
      outgoing.sort((a, b) => a.createdAt - b.createdAt);
      const oldest = outgoing[0];
      const idx = this.lanes.indexOf(oldest);
      if (idx !== -1) this.lanes.splice(idx, 1);
    }

    // Keep exact shared centerline when crossing a bridge or facing an opposite lane
    const opposite =
      toKind === 'tower'
        ? this.lanes.find((l) => l.toKind === 'tower' && l.fromId === toId && l.toId === fromId)
        : undefined;
    const curveOffset = bridge ? 0 : opposite ? -opposite.curveOffset : 0;

    const lane: Lane = {
      id: `l_${this.laneSerial++}`,
      fromId,
      toId,
      toKind,
      faction,
      dispatchTimer: immediateBurst ? 0.08 : 0.25,
      createdAt: this.totalTime,
      flash: 1.0,
      curveOffset,
    };
    this.lanes.push(lane);

    if (immediateBurst) {
      const sentTier = this.dispatchUnit(from, to, lane);
      if (sentTier !== null) {
        lane.dispatchTimer = this.getDispatchInterval(from);
      }
    }
    return true;
  }

  private clearOutgoingLanes(towerId: string): number {
    let count = 0;
    for (let i = this.lanes.length - 1; i >= 0; i--) {
      if (this.lanes[i].fromId === towerId) {
        this.lanes.splice(i, 1);
        count++;
      }
    }
    return count;
  }

  private getTowerProductionRate(t: Tower): number {
    if (t.faction === 'neutral') return 0;
    let base = 0.92 + (t.level - 1) * 0.46; // troops/sec built
    if (t.type === 'factory') base *= 1.42;
    if (t.type === 'fortress') base *= 0.85;

    const outCount = this.lanes.filter((l) => l.fromId === t.id).length;
    const laneCadenceMult = outCount >= 3 ? 2.0 : outCount === 2 ? 1.5 : 1.0;
    base *= laneCadenceMult;

    if (t.faction === 'player') {
      base *= 1 + getUpgradeBonus('production', this.save.upgrades.production).primary;
    } else if (t.faction === 'enemyA') {
      base *= this.currentLevel.ai.enemyA?.productionMult ?? 1;
    } else if (t.faction === 'enemyB') {
      base *= this.currentLevel.ai.enemyB?.productionMult ?? 1;
    }
    return base;
  }

  private getTowerDefenseMult(t: Tower): number {
    let mult = 1.0 + (t.level - 1) * 0.1;
    if (t.type === 'fortress') mult *= 1.32;
    if (t.type === 'factory') mult *= 0.92;
    if (t.faction === 'player') {
      mult *= 1 + getUpgradeBonus('defense', this.save.upgrades.defense).primary;
    }
    return mult;
  }

  private getDispatchInterval(t: Tower): number {
    let base = t.type === 'factory' ? 0.56 : t.type === 'fortress' ? 0.86 : 0.7;
    if (t.level === 2) base *= 0.84;
    if (t.level === 3) base *= 0.72;
    if (t.faction === 'player') {
      base /= 1 + getUpgradeBonus('production', this.save.upgrades.production).secondary;
    }
    return Math.max(0.32, base);
  }

  private getUnitSpeed(faction: Faction, tier: UnitTier): number {
    let spd = UNIT_TIER_META[tier].speed;
    if (faction === 'player') {
      spd *= 1 + getUpgradeBonus('speed', this.save.upgrades.speed).primary;
    }
    return spd;
  }

  private getScheduledUnitTier(from: Tower, count: number): UnitTier {
    if (from.level === 3) {
      const heavyTankEvery = from.type === 'fortress' ? 4 : 6;
      if (count % heavyTankEvery === 0) return 5;
      if (count % 3 === 0) return 4;
      if (count % 2 === 0) return 3;
      return 2;
    }

    if (from.level === 2) {
      if (from.type === 'fortress' ? count % 5 === 0 : count % 7 === 0) {
        return 4;
      }
      const carEvery = from.type === 'factory' ? 3 : 4;
      if (count % carEvery === 0) return 3;
      if (count % 2 === 0) return 2;
      return 1;
    }

    // Level 1 towers deploy soldiers, armored soldiers, and scout cars from Rapide towers
    if (from.type === 'factory' && count % 5 === 0) {
      return 3;
    }
    if (count % 4 === 0) {
      return 2;
    }
    return 1;
  }

  private getArtilleryRange(t: Tower): number {
    let r = 185 + (t.level - 1) * 28;
    if (t.faction === 'player') {
      r *= 1 + getUpgradeBonus('artillery', this.save.upgrades.artillery).secondary;
    }
    return r;
  }

  private getArtilleryCooldown(t: Tower): number {
    let cd = 2.6 - (t.level - 1) * 0.34;
    if (t.faction === 'player') {
      cd /= 1 + getUpgradeBonus('artillery', this.save.upgrades.artillery).primary;
    }
    return Math.max(1.15, cd);
  }

  // --- Simulation Update ---

  private update(dt: number) {
    this.totalTime += dt;

    // Gentle slice trail fade
    for (let i = this.sliceTrail.length - 1; i >= 0; i--) {
      this.sliceTrail[i].life -= dt;
      if (this.sliceTrail[i].life <= 0) this.sliceTrail.splice(i, 1);
    }

    // Update particles & camera shake even during pause-light transitions/victory
    this.updateParticles(dt);
    this.updatePops(dt);
    this.shakeMag = Math.max(0, this.shakeMag - dt * 26);

    if (this.mode === 'PAUSED' || this.mode === 'VICTORY' || this.mode === 'DEFEAT') {
      return;
    }

    // Brief hitstop on dramatic captures
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.mode === 'PLAYING') {
      this.elapsedTime += dt;
    }

    // 1. Update towers (production, spring squash, flashes, Bastion artillery)
    for (const t of this.towers) {
      t.hitFlash = Math.max(0, t.hitFlash - dt * 4.5);
      t.captureFlash = Math.max(0, t.captureFlash - dt * 2.4);
      t.upgradeFlash = Math.max(0, t.upgradeFlash - dt * 2.2);
      t.aiWindup = Math.max(0, t.aiWindup - dt * 1.6);

      // Spring physics for squash-and-stretch
      const k = 190;
      const damp = 14;
      const force = -k * t.squash - damp * t.squashVel;
      t.squashVel += force * dt;
      t.squash += t.squashVel * dt;

      if (t.faction !== 'neutral') {
        const cap = getTowerMaxTroops(t.type, t.level);
        const rate = this.getTowerProductionRate(t);
        const hasOutgoing = this.lanes.some((l) => l.fromId === t.id);

        if (hasOutgoing) {
          // While dispatching, all new production feeds buildReserve — garrison troops never drop!
          const maxReserve = Math.max(12, UNIT_TIER_META[t.pendingTier].cost + 2);
          t.buildReserve = Math.min(maxReserve, t.buildReserve + rate * dt);
        } else {
          // When idle, fold any leftover built reserve into garrison and keep growing up to cap
          if (t.buildReserve > 0) {
            const fold = Math.min(t.buildReserve, Math.max(0, cap - t.troops));
            t.troops += fold;
            t.buildReserve = 0;
          }
          if (t.troops < cap) {
            const beforeInt = Math.floor(t.troops);
            t.troops = Math.min(cap, t.troops + rate * dt);
            if (Math.floor(t.troops) > beforeInt) {
              t.squash = Math.max(t.squash, 0.045);
            }
          }
        }
      }

      // Bastion Artillery targeting & telegraph windup
      if (t.type === 'fortress' && t.faction !== 'neutral') {
        t.turretCooldown = Math.max(0, t.turretCooldown - dt);
        const target = this.findClosestEnemyUnit(t, this.getArtilleryRange(t));
        if (target) {
          const desired = Math.atan2(target.y - t.y, target.x - t.x);
          t.turretAngle = this.lerpAngle(t.turretAngle, desired, Math.min(1, dt * 8));
          t.turretTargetX = target.x;
          t.turretTargetY = target.y;

          if (t.turretCooldown <= 0.45 && t.turretCooldown > 0) {
            t.turretCharge = 1 - t.turretCooldown / 0.45;
          } else if (t.turretCooldown <= 0) {
            this.fireArtillery(t, target);
            t.turretCooldown = this.getArtilleryCooldown(t);
            t.turretCharge = 0;
          } else {
            t.turretCharge = Math.max(0, t.turretCharge - dt * 4);
          }
        } else {
          t.turretCharge = Math.max(0, t.turretCharge - dt * 4);
        }
      }
    }

    // 1b. Decay resource node flash animations
    for (const n of this.nodes) {
      n.hitFlash = Math.max(0, n.hitFlash - dt * 4.5);
    }

    // 1c. Decay buildable bridge construction flashes
    for (const br of this.buildableBridges.values()) {
      br.builtFlash = Math.max(0, br.builtFlash - dt * 3.5);
    }

    // 2. Update lanes & dispatch newly constructed units (never draining garrison!)
    for (let i = this.lanes.length - 1; i >= 0; i--) {
      const lane = this.lanes[i];
      const from = this.getTower(lane.fromId);
      const to = this.getEndpoint(lane.toId, lane.toKind);
      const nodeDepleted =
        lane.toKind === 'node' && ((this.getNode(lane.toId)?.charges ?? 0) <= 0);
      if (!from || !to || from.faction !== lane.faction || nodeDepleted) {
        this.lanes.splice(i, 1);
        continue;
      }
      lane.flash = Math.max(0, lane.flash - dt * 2.5);
      lane.dispatchTimer -= dt;
      if (lane.dispatchTimer <= 0) {
        const sentTier = this.dispatchUnit(from, to, lane);
        if (sentTier !== null) {
          const outCount = this.lanes.filter((l) => l.fromId === from.id).length;
          const tierDelay = sentTier === 5 ? 0.45 : sentTier === 4 ? 0.28 : sentTier === 3 ? 0.12 : 0;
          lane.dispatchTimer = this.getDispatchInterval(from) * (1 + (outCount - 1) * 0.25) + tierDelay;
        } else {
          lane.dispatchTimer = 0.08;
        }
      }
    }

    // 3. Move units & check arrival (towers and resource caches with return trip)
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const from = this.getEndpoint(u.fromId);
      const to = this.getEndpoint(u.toId, u.toKind);
      if (!from || !to) {
        this.units.splice(i, 1);
        continue;
      }

      u.flash = Math.max(0, u.flash - dt * 5);
      u.bobPhase += dt * 13;
      const dtT = (u.speed / Math.max(40, u.length)) * dt;
      u.t += dtT;

      const pos = this.evalLanePoint(from, to, u.curveOffset, Math.min(1, u.t));
      const ahead = this.evalLanePoint(from, to, u.curveOffset, Math.min(1, u.t + 0.03));
      u.angle = Math.atan2(ahead.y - pos.y, ahead.x - pos.x);
      const perpX = -Math.sin(u.angle);
      const perpY = Math.cos(u.angle);
      u.x = pos.x + perpX * u.lateral;
      u.y = pos.y + perpY * u.lateral;

      // Outbound bridge builders place 1 section at the water frontier and turn back to their tower
      if (u.buildingBridgeKey && !u.returning) {
        const bridge = this.buildableBridges.get(u.buildingBridgeKey);
        if (!bridge || bridge.complete) {
          // Bridge finished while en route — march straight across!
          u.buildingBridgeKey = null;
          u.carryingPlank = false;
        } else {
          const spanLenT = bridge.tEnd - bridge.tStart;
          const isFromA = u.fromId === bridge.idA;
          const tFrontier = isFromA
            ? bridge.tStart + (bridge.fromA / bridge.totalSegments) * spanLenT
            : 1 - bridge.tEnd + (bridge.fromB / bridge.totalSegments) * spanLenT;

          if (u.t >= tFrontier) {
            if (isFromA) {
              bridge.fromA += 1;
              bridge.lastBuiltSide = 'A';
            } else {
              bridge.fromB += 1;
              bridge.lastBuiltSide = 'B';
            }
            bridge.segmentsBuilt = bridge.fromA + bridge.fromB;
            bridge.builtFlash = 1.0;

            // Timber chips & water ripple feedback (no text counter!)
            this.spawnBurst(u.x, u.y, '#d6b98c', 7, 'square');
            this.spawnRing(u.x, u.y, 18, '#e0f2fe');

            if (bridge.segmentsBuilt >= bridge.totalSegments) {
              bridge.complete = true;
              const mx = (bridge.x1 + bridge.x2) / 2;
              const my = (bridge.y1 + bridge.y2) / 2;
              this.spawnBurst(mx, my, '#f5d08a', 14, 'square');
              this.spawnRing(mx, my, 34, '#fde68a');
              if (this.mode === 'PLAYING') {
                soundEngine.playBridgeComplete();
              }
            } else if (this.mode === 'PLAYING') {
              soundEngine.playBridgePlank();
            }

            // Turn around from the exact spot and return home
            const homeId = u.fromId;
            u.fromId = u.toId;
            u.toId = homeId;
            u.toKind = 'tower';
            u.returning = true;
            u.carryingPlank = false;
            u.buildingBridgeKey = null;
            u.t = Math.max(0.02, 1 - u.t);
            u.curveOffset = -u.curveOffset;
            continue;
          }
        }
      }

      // Tier 5 Char fort turret tracks and fires on nearby enemies while rolling
      if (u.tier === 5) {
        u.muzzleFlash = Math.max(0, u.muzzleFlash - dt * 6);
        u.fireCooldown = Math.max(0, u.fireCooldown - dt);
        const enemy = this.findClosestEnemyFromPoint(u.x, u.y, u.faction, 170);
        if (enemy) {
          const desired = Math.atan2(enemy.y - u.y, enemy.x - u.x);
          u.turretAngle = this.lerpAngle(u.turretAngle, desired, Math.min(1, dt * 11));
          if (u.fireCooldown <= 0) {
            this.fireTankCannon(u, enemy);
            u.fireCooldown = 0.95;
            u.muzzleFlash = 1.0;
          }
        } else {
          u.turretAngle = this.lerpAngle(u.turretAngle, u.angle, Math.min(1, dt * 6));
        }
      }

      // Hidden mines & minefields: destroy 100% of whichever unit triggers them
      let hitMine = false;
      for (const m of this.mines) {
        if (!m.armed) continue;
        const hitR = m.triggerRadius + (u.tier >= 4 ? 5 : u.tier === 3 ? 3 : 0);
        if (Math.hypot(u.x - m.x, u.y - m.y) <= hitR) {
          m.armed = false;
          m.detonatedAt = this.totalTime;
          u.hp = 0;
          hitMine = true;

          this.spawnRing(m.x, m.y, 34, '#f97316');
          this.spawnRing(m.x, m.y, 20, '#fef08a');
          this.spawnBurst(m.x, m.y, '#ef4444', 12, 'spark');
          this.spawnBurst(m.x, m.y, '#f59e0b', 10, 'triangle');
          this.spawnBurst(m.x, m.y, '#334155', 8, 'circle');
          if (this.mode === 'PLAYING') {
            this.shakeMag = Math.max(this.shakeMag, u.tier >= 4 ? 6.5 : 4.2);
            soundEngine.playMineExplosion();
          }
          break;
        }
      }
      if (hitMine) {
        this.units.splice(i, 1);
        continue;
      }

      // Arrived at target rim
      const arriveDist = to.radius / Math.max(60, u.length);
      if (u.t >= 1 - arriveDist * 0.65) {
        if (u.toKind === 'node') {
          const node = this.getNode(u.toId);
          if (node && node.charges > 0) {
            node.charges -= 1;
            node.hitFlash = 1.0;
            u.carrying = node.kind;
            const isGold = node.kind === 'gold';
            this.spawnBurst(
              node.x,
              node.y,
              isGold ? '#fbbf24' : '#e2e8f0',
              isGold ? 9 : 7,
              'triangle'
            );
            if (this.mode === 'PLAYING') {
              soundEngine.playLootPickup(isGold);
            }
            if (node.charges <= 0) {
              this.spawnRing(node.x, node.y, node.radius + 14, isGold ? '#f59e0b' : '#cbd5e1');
              for (let li = this.lanes.length - 1; li >= 0; li--) {
                if (this.lanes[li].toKind === 'node' && this.lanes[li].toId === node.id) {
                  this.lanes.splice(li, 1);
                }
              }
            }
          }
          // Turn around and march back to the origin tower!
          const homeId = u.fromId;
          u.fromId = u.toId;
          u.toId = homeId;
          u.toKind = 'tower';
          u.returning = true;
          u.t = 0.05;
          u.curveOffset = -u.curveOffset;
          continue;
        }

        const targetTower = this.getTower(u.toId);
        if (targetTower) {
          this.resolveUnitArrival(u, targetTower);
        }
        this.units.splice(i, 1);
      }
    }

    // 4. Mid-lane unit clashes
    this.resolveUnitClashes();

    // 5. Update projectiles (Bastion artillery shells)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt / pr.duration;
      if (pr.t >= 1) {
        this.resolveProjectileImpact(pr);
        this.projectiles.splice(i, 1);
      }
    }

    // 6. AI Decision loops
    this.updateAI(dt);

    // 7. Victory / Defeat or Diorama reset check
    if (this.mode === 'PLAYING') {
      this.checkEndConditions();
    } else if (this.mode === 'TITLE') {
      this.updateTitleDioramaAI(dt);
      const factionsAlive = new Set(this.towers.filter((t) => t.faction !== 'neutral').map((t) => t.faction));
      if (factionsAlive.size <= 1) {
        this.loadLevel(TITLE_DIORAMA_LEVEL, 'TITLE');
      }
    }

    // 8. Throttled HUD snapshots
    this.snapshotAccum += dt;
    if (this.snapshotAccum >= SNAPSHOT_INTERVAL) {
      this.snapshotAccum = 0;
      this.emitSnapshot();
    }
  }

  private dispatchUnit(from: Tower, to: LaneEndpoint, lane: Lane): UnitTier | null {
    const tier = from.pendingTier;
    const meta = UNIT_TIER_META[tier];
    const cost = meta.cost;

    // Strictly prevent sending more soldiers/tanks than what has actually been built!
    if (from.buildReserve < cost) return null;

    from.buildReserve -= cost;
    const serialKey = from.id;
    const nextCount = (this.unitDispatchCounter[serialKey] ?? 0) + 1;
    this.unitDispatchCounter[serialKey] = nextCount;
    from.pendingTier = this.getScheduledUnitTier(from, nextCount + 1);
    from.squash = Math.max(from.squash, tier >= 4 ? 0.16 : tier === 3 ? 0.12 : 0.075);

    const bridge = this.getOrCreateBridgeForPair(from.id, to.id, lane.toKind);
    const isBuildingBridge = Boolean(bridge && !bridge.complete);
    const len = this.approxLaneLength(from, to, lane.curveOffset);
    const lateralSpread = bridge ? (tier >= 4 ? 1.5 : 3.2) : tier >= 4 ? 3 : tier === 3 ? 5 : 8.5;
    const lateral = (Math.random() - 0.5) * lateralSpread;
    const start = this.evalLanePoint(from, to, lane.curveOffset, 0.05);

    this.units.push({
      id: this.nextUnitId++,
      faction: from.faction,
      fromId: from.id,
      toId: to.id,
      laneId: lane.id,
      toKind: lane.toKind,
      carrying: null,
      carryingPlank: isBuildingBridge,
      buildingBridgeKey: isBuildingBridge && bridge ? bridge.key : null,
      returning: false,
      tier,
      cost,
      t: Math.min(0.2, (from.radius * 0.7) / Math.max(60, len)),
      speed: this.getUnitSpeed(from.faction, tier),
      length: len,
      lateral,
      bobPhase: Math.random() * Math.PI * 2,
      x: start.x,
      y: start.y,
      angle: Math.atan2(to.y - from.y, to.x - from.x),
      curveOffset: lane.curveOffset,
      hp: meta.hp,
      maxHp: meta.hp,
      isHeavy: tier >= 4,
      flash: 0,
      fireCooldown: 0.45,
      turretAngle: Math.atan2(to.y - from.y, to.x - from.x),
      muzzleFlash: 0,
    });

    if (tier >= 4) {
      this.spawnBurst(start.x, start.y, '#e2e8f0', tier === 5 ? 6 : 4, 'circle');
    }

    if (this.mode === 'PLAYING') {
      soundEngine.playDispatch(from.faction === 'player', tier);
    }
    return tier;
  }

  private forwardFriendlyUnit(u: Unit, from: Tower): boolean {
    const relayCount = u.relayCount ?? 0;
    if (relayCount >= 12) return false;

    const outgoing = this.lanes.filter((l) => {
      if (l.fromId !== from.id || l.faction !== from.faction) return false;
      if (l.toKind === 'node') {
        const node = this.getNode(l.toId);
        return Boolean(node && node.charges > 0);
      }
      return Boolean(this.getTower(l.toId));
    });
    if (outgoing.length === 0) return false;

    // Prefer outgoing lanes that don't bounce immediately back to the sender
    const nonBacktrack = outgoing.filter((l) => !(l.toKind === 'tower' && l.toId === u.fromId));
    const candidates = nonBacktrack.length > 0 ? nonBacktrack : outgoing;
    // Prevent infinite back-and-forth loops between two full towers
    if (nonBacktrack.length === 0 && relayCount > 0) return false;

    const cur = this.relayLaneCursor[from.id] ?? 0;
    const lane = candidates[cur % candidates.length];
    this.relayLaneCursor[from.id] = (cur + 1) % Math.max(1, candidates.length);

    const to = this.getEndpoint(lane.toId, lane.toKind);
    if (!to) return false;

    const bridge = this.getOrCreateBridgeForPair(from.id, to.id, lane.toKind);
    const isBuildingBridge = Boolean(bridge && !bridge.complete);
    const len = this.approxLaneLength(from, to, lane.curveOffset);
    const lateralSpread = bridge ? (u.tier >= 4 ? 1.5 : 3.2) : u.tier >= 4 ? 3 : u.tier === 3 ? 5 : 8.5;
    const lateral = (Math.random() - 0.5) * lateralSpread;
    const start = this.evalLanePoint(from, to, lane.curveOffset, 0.05);
    const heading = Math.atan2(to.y - from.y, to.x - from.x);

    this.units.push({
      id: this.nextUnitId++,
      faction: u.faction,
      fromId: from.id,
      toId: to.id,
      laneId: lane.id,
      toKind: lane.toKind,
      carrying: null,
      carryingPlank: isBuildingBridge,
      buildingBridgeKey: isBuildingBridge && bridge ? bridge.key : null,
      returning: false,
      tier: u.tier,
      cost: u.cost,
      t: Math.min(0.2, (from.radius * 0.7) / Math.max(60, len)),
      speed: this.getUnitSpeed(u.faction, u.tier),
      length: len,
      lateral,
      bobPhase: u.bobPhase,
      x: start.x,
      y: start.y,
      angle: heading,
      curveOffset: lane.curveOffset,
      hp: Math.max(1, u.hp),
      maxHp: u.maxHp,
      isHeavy: u.isHeavy,
      flash: 0.4,
      fireCooldown: u.fireCooldown,
      turretAngle: heading,
      muzzleFlash: 0,
      relayCount: relayCount + 1,
    });

    lane.flash = Math.max(lane.flash, 0.55);
    from.squash = Math.max(from.squash, 0.055);
    return true;
  }

  private resolveUnitArrival(u: Unit, target: Tower) {
    const pal = getFactionPalette(u.faction);
    const impact = UNIT_TIER_META[u.tier].towerImpact; // 1 for soldiers, 2 for vehicles

    if (target.faction === u.faction) {
      const cap = getTowerMaxTroops(target.type, target.level);

      if (u.carrying) {
        const isGold = u.carrying === 'gold';
        const srcNode = this.getNode(u.fromId);
        const bonus = srcNode ? srcNode.bonus : isGold ? 8 : 4;
        const wasAtCap = target.troops >= cap;
        target.troops = Math.min(cap, target.troops + impact + bonus);
        target.squash = Math.max(target.squash, 0.14);

        const lootColor = isGold ? '#fbbf24' : '#cbd5e1';
        this.spawnRing(target.x, target.y, target.radius + 14, lootColor);
        this.spawnBurst(u.x, u.y, isGold ? '#fde047' : '#e2e8f0', isGold ? 12 : 9, 'triangle');
        this.spawnPop(
          target.x,
          target.y - target.radius - 14,
          `+${impact + bonus}`,
          isGold ? '#b45309' : '#475569',
          isGold ? 1.15 : 1.0
        );

        if (wasAtCap) {
          this.forwardFriendlyUnit(u, target);
        }

        if (this.mode === 'PLAYING') {
          soundEngine.playLootDeposit(isGold);
          if (u.faction === 'player') {
            const campaignGold = isGold ? 18 : 8;
            this.save = { ...this.save, gold: this.save.gold + campaignGold };
            this.persistCallback(this.save);
          }
        }
        this.emitSnapshot();
        return;
      }

      // At max capacity (50), immediately forward incoming friendly units along an outgoing lane
      if (target.troops >= cap) {
        this.spawnBurst(u.x, u.y, pal.light, u.tier >= 3 ? 4 : 2, 'circle');
        if (!this.forwardFriendlyUnit(u, target)) {
          target.troops = cap;
        }
        return;
      }

      // Friendly reinforcement: +1 for soldiers, +2 for vehicles, strictly capped at 50
      target.troops = Math.min(cap, target.troops + impact);
      target.squash = Math.max(target.squash, u.tier >= 4 ? 0.1 : 0.06);
      this.spawnBurst(u.x, u.y, pal.light, u.tier >= 3 ? 5 : 3, 'circle');
      return;
    }

    // Attacking enemy or neutral tower: -1 for soldiers, -2 for vehicles
    target.troops -= impact;
    target.hitFlash = u.tier >= 4 ? 1.0 : 0.85;
    target.squash = Math.max(target.squash, u.tier >= 5 ? 0.2 : u.tier >= 4 ? 0.16 : 0.1);
    this.spawnBurst(u.x, u.y, pal.light, u.tier >= 4 ? 10 : u.tier === 3 ? 7 : 4, 'spark');
    if (u.tier >= 4 && this.mode === 'PLAYING') {
      this.shakeMag = Math.max(this.shakeMag, u.tier === 5 ? 3.2 : 1.8);
    }

    if (this.mode === 'PLAYING') {
      soundEngine.playTowerHit(target.faction === 'player');
    }

    if (target.troops <= 0) {
      const oldFaction = target.faction;
      target.faction = u.faction;
      const cap = getTowerMaxTroops(target.type, target.level);
      target.troops = Math.min(cap, Math.max(1, Math.round(Math.abs(target.troops) + 1)));
      target.captureFlash = 0;
      target.hitFlash = 0;
      target.squash = 0;
      target.squashVel = 0;
      target.buildReserve = 0;
      target.pendingTier = 1;
      this.clearOutgoingLanes(target.id);

      if (this.mode === 'PLAYING') {
        if (u.faction === 'player') {
          this.capturesCount++;
          soundEngine.playCapture(true);
          this.spawnPop(target.x, target.y - target.radius - 10, TRANSLATIONS[this.save.language].popCaptured, '#1d4ed8', 1.12);
        } else if (oldFaction === 'player') {
          this.lossesCount++;
          soundEngine.playCapture(false);
          this.spawnPop(target.x, target.y - target.radius - 10, TRANSLATIONS[this.save.language].popLost, '#b91c1c', 1.08);
        } else {
          soundEngine.playCapture(false);
        }
      }
      this.emitSnapshot();
    }
  }

  private resolveUnitClashes() {
    let anyDead = false;
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (b.hp <= 0 || a.faction === b.faction) continue;

        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const hitDist = Math.max(UNIT_TIER_META[a.tier].hitRadius, UNIT_TIER_META[b.tier].hitRadius);
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          const minHp = Math.min(a.hp, b.hp);
          a.hp -= minHp;
          b.hp -= minHp;
          a.flash = 1;
          b.flash = 1;

          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const heavyHit = a.tier >= 4 || b.tier >= 4;
          this.spawnBurst(mx, my, '#ffffff', heavyHit ? 8 : 5, 'spark');
          this.spawnBurst(mx, my, getFactionPalette(a.faction).light, heavyHit ? 5 : 3, 'circle');
          this.spawnBurst(mx, my, getFactionPalette(b.faction).light, heavyHit ? 5 : 3, 'circle');
          if (heavyHit && (a.hp <= 0 || b.hp <= 0)) {
            this.spawnRing(mx, my, 20, '#fbbf24');
          }
          if (this.mode === 'PLAYING') {
            soundEngine.playClash();
          }

          if (b.hp <= 0) anyDead = true;
          if (a.hp <= 0) {
            anyDead = true;
            break;
          }
        }
      }
    }
    if (anyDead) {
      this.units = this.units.filter((u) => u.hp > 0);
    }
  }

  private fireArtillery(tower: Tower, target: Unit) {
    // Predict target position gently along its movement
    const leadX = target.x + Math.cos(target.angle) * 26;
    const leadY = target.y + Math.sin(target.angle) * 26;
    const barrelLen = tower.radius * 0.65;
    const sx = tower.x + Math.cos(tower.turretAngle) * barrelLen;
    const sy = tower.y + Math.sin(tower.turretAngle) * barrelLen;

    this.projectiles.push({
      id: this.nextProjId++,
      faction: tower.faction,
      sx,
      sy,
      tx: leadX,
      ty: leadY,
      t: 0,
      duration: 0.44,
      arcHeight: 46,
      damage: 1 + (tower.level === 3 ? 1 : 0),
      splashRadius: 34 + (tower.level - 1) * 8,
      targetUnitId: target.id,
      kind: 'artillery',
    });

    tower.squash = 0.16;
    this.spawnBurst(sx, sy, '#fef3c7', 6, 'circle');
    if (this.mode === 'PLAYING') {
      soundEngine.playCannonFire();
    }
  }

  private fireTankCannon(shooter: Unit, target: Unit) {
    const leadX = target.x + Math.cos(target.angle) * 14;
    const leadY = target.y + Math.sin(target.angle) * 14;
    const barrelLen = UNIT_TIER_META[5].size * 1.25;
    const sx = shooter.x + Math.cos(shooter.turretAngle) * barrelLen;
    const sy = shooter.y + Math.sin(shooter.turretAngle) * barrelLen;

    this.projectiles.push({
      id: this.nextProjId++,
      faction: shooter.faction,
      sx,
      sy,
      tx: leadX,
      ty: leadY,
      t: 0,
      duration: 0.22,
      arcHeight: 8,
      damage: 2.2,
      splashRadius: 20,
      targetUnitId: target.id,
      kind: 'tank',
    });

    this.spawnBurst(sx, sy, '#fde047', 4, 'spark');
    if (this.mode === 'PLAYING') {
      soundEngine.playTankFire();
    }
  }

  private resolveProjectileImpact(pr: Projectile) {
    const pal = getFactionPalette(pr.faction);
    const isTank = pr.kind === 'tank';
    this.spawnRing(pr.tx, pr.ty, pr.splashRadius, isTank ? '#fde047' : pal.light);
    this.spawnBurst(pr.tx, pr.ty, '#f59e0b', isTank ? 5 : 10, 'spark');
    this.spawnBurst(pr.tx, pr.ty, '#e2e8f0', isTank ? 3 : 7, 'circle');

    let kills = 0;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (u.faction === pr.faction) continue;
      if (Math.hypot(u.x - pr.tx, u.y - pr.ty) <= pr.splashRadius) {
        u.hp -= pr.damage;
        u.flash = 1;
        if (u.hp <= 0) {
          this.units.splice(i, 1);
          kills++;
        }
      }
    }
    if (this.mode === 'PLAYING') {
      if (!isTank) {
        soundEngine.playExplosion();
        if (kills >= 2) this.shakeMag = Math.max(this.shakeMag, 3.2);
      } else if (kills > 0) {
        soundEngine.playClash();
      }
    }
  }

  // --- AI Strategy ---

  private updateAI(dt: number) {
    if (this.currentLevel.ai.enemyA) {
      this.aiTimerA -= dt;
      if (this.aiTimerA <= 0) {
        this.runFactionAI('enemyA', this.currentLevel.ai.enemyA);
        this.aiTimerA = this.currentLevel.ai.enemyA.thinkInterval * (0.85 + Math.random() * 0.35);
      }
    }
    if (this.currentLevel.ai.enemyB) {
      this.aiTimerB -= dt;
      if (this.aiTimerB <= 0) {
        this.runFactionAI('enemyB', this.currentLevel.ai.enemyB);
        this.aiTimerB = this.currentLevel.ai.enemyB.thinkInterval * (0.85 + Math.random() * 0.35);
      }
    }
  }

  private updateTitleDioramaAI(dt: number) {
    this.dioramaPlayerTimer -= dt;
    if (this.dioramaPlayerTimer <= 0) {
      this.runFactionAI('player', {
        thinkInterval: 2.1,
        aggressiveness: 0.72,
        upgradeChance: 0.3,
        productionMult: 1.0,
        startingDelay: 0.5,
      });
      this.dioramaPlayerTimer = 2.0 + Math.random() * 0.8;
    }
  }

  private runFactionAI(
    faction: Faction,
    cfg: NonNullable<LevelDef['ai']['enemyA']>
  ) {
    const mine = this.towers.filter((t) => t.faction === faction);
    if (mine.length === 0) return;

    // 1. Occasionally upgrade a strong backline or frontline tower
    for (const t of mine) {
      if (this.canUpgradeTower(t) && Math.random() < cfg.upgradeChance) {
        this.tryUpgradeTower(t, false);
        break;
      }
    }

    // 2. Pick a tower to assign or adjust a lane
    const candidate = mine[Math.floor(Math.random() * mine.length)];
    if (!candidate || candidate.troops < 6) return;

    const others = this.towers.filter((t) => t.id !== candidate.id);
    if (others.length === 0) return;

    let bestTargetId: string | null = null;
    let bestTargetKind: 'tower' | 'node' = 'tower';
    let bestScore = -Infinity;

    for (const target of others) {
      if (this.isLaneBlocked(candidate, target)) continue;
      const dist = Math.hypot(target.x - candidate.x, target.y - candidate.y);
      const alreadyLinked = this.lanes.some(
        (l) => l.toKind === 'tower' && l.fromId === candidate.id && l.toId === target.id
      );
      if (alreadyLinked && Math.random() > 0.15) continue;

      let score = -dist * 0.28;
      if (target.faction === 'neutral') {
        score += 125 - target.troops * 5.2;
        if (target.type === 'factory') score += 32;
        if (target.type === 'fortress') score += 26;
      } else if (target.faction !== faction) {
        const diff = candidate.troops - target.troops;
        score += (diff * 4.5 + 80) * cfg.aggressiveness;
        if (target.type === 'factory') score += 22;
        // Slight focus bonus on weaker towers
        if (target.troops < 8) score += 40;
      } else {
        // Reinforce friendly frontline tower if candidate is healthy and backline
        const friendlyLow = target.troops < 11;
        const capRatio = candidate.troops / getTowerMaxTroops(candidate.type, candidate.level);
        if (friendlyLow && capRatio > 0.55) {
          score += 62;
        } else {
          score -= 120;
        }
      }

      const crossingSpan = this.getWaterSpanForPair(candidate, target);
      if (crossingSpan) {
        const br = this.buildableBridges.get(this.getBridgeKey(candidate.id, target.id));
        if (br && br.complete) {
          score += 24;
        } else if (br && !br.complete) {
          // Keep finishing an active bridge!
          score += 36;
        } else if (candidate.troops >= 8) {
          score += 6;
        } else {
          score -= 28;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestTargetId = target.id;
        bestTargetKind = 'tower';
      }
    }

    // Evaluate active, unblocked Gold & Silver resource caches so AI races for loot
    for (const node of this.nodes) {
      if (node.charges <= 0) continue;
      if (this.isLaneBlocked(candidate, { ...node, kind: 'node' })) continue;
      const alreadyLinked = this.lanes.some(
        (l) => l.toKind === 'node' && l.fromId === candidate.id && l.toId === node.id
      );
      if (alreadyLinked && Math.random() > 0.18) continue;

      const dist = Math.hypot(node.x - candidate.x, node.y - candidate.y);
      const baseValue = node.kind === 'gold' ? 148 : 118;
      const score = baseValue - dist * 0.28;
      if (score > bestScore) {
        bestScore = score;
        bestTargetId = node.id;
        bestTargetKind = 'node';
      }
    }

    if (bestTargetId && bestScore > -18) {
      candidate.aiWindup = 1.0; // visible telegraph pulse before launch
      this.createLane(candidate.id, bestTargetId, faction, false, bestTargetKind);
    }
  }

  private checkEndConditions() {
    const playerTowers = this.towers.filter((t) => t.faction === 'player').length;
    const playerUnits = this.units.filter((u) => u.faction === 'player').length;
    const enemyTowers = this.towers.filter((t) => t.faction === 'enemyA' || t.faction === 'enemyB').length;
    const neutralTowers = this.towers.filter((t) => t.faction === 'neutral').length;
    const enemyUnits = this.units.filter((u) => u.faction === 'enemyA' || u.faction === 'enemyB').length;

    if (enemyTowers === 0 && neutralTowers === 0 && enemyUnits === 0) {
      this.mode = 'VICTORY';
      this.pointerDown = false;
      this.dragMode = 'none';
      this.dragSources = [];

      // Compute stars (3 stars: fast <= parTime; 2 stars: <= parTime*1.55 or few losses; 1 star: victory)
      let stars = 1;
      if (this.elapsedTime <= this.currentLevel.parTime) stars = 3;
      else if (this.elapsedTime <= this.currentLevel.parTime * 1.55) stars = 2;
      this.lastStars = stars;

      const starBonus = (stars - 1) * 20;
      const prevStars = this.save.starsByLevel[this.currentLevel.id] ?? 0;
      // Full reward first time, 50% replay reward
      const reward =
        prevStars === 0
          ? this.currentLevel.goldReward + starBonus
          : Math.round((this.currentLevel.goldReward + starBonus) * 0.5);
      this.lastRewardGold = reward;

      const prevBest = this.save.bestTimeByLevel[this.currentLevel.id];
      this.save = {
        ...this.save,
        gold: this.save.gold + reward,
        unlockedLevel: Math.min(LEVELS.length, Math.max(this.save.unlockedLevel, this.currentLevel.id + 1)),
        starsByLevel: {
          ...this.save.starsByLevel,
          [this.currentLevel.id]: Math.max(prevStars, stars),
        },
        bestTimeByLevel: {
          ...this.save.bestTimeByLevel,
          [this.currentLevel.id]:
            prevBest === undefined ? this.elapsedTime : Math.min(prevBest, this.elapsedTime),
        },
      };
      this.persistCallback(this.save);
      soundEngine.playVictory();
      // Victory confetti celebration
      for (const t of this.towers) {
        this.spawnBurst(t.x, t.y, getFactionPalette('player').light, 8, 'triangle');
      }
      this.emitSnapshot();
    } else if (playerTowers === 0 && playerUnits === 0) {
      this.mode = 'DEFEAT';
      this.pointerDown = false;
      this.dragMode = 'none';
      this.dragSources = [];
      soundEngine.playDefeat();
      this.emitSnapshot();
    }
  }

  // --- Particle & Pop pools ---

  private spawnBurst(x: number, y: number, color: string, count: number, shape: Particle['shape']) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 145;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = shape === 'spark' ? 3 + Math.random() * 3.5 : 3.5 + Math.random() * 4.5;
      p.color = color;
      p.alpha = 1;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.34;
      p.shape = shape;
      p.rot = angle;
      p.vRot = (Math.random() - 0.5) * 10;
      p.gravity = shape === 'triangle' ? 110 : 30;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnRing(x: number, y: number, maxSize: number, color: string) {
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = 0;
      p.vy = 0;
      p.size = maxSize;
      p.color = color;
      p.alpha = 0.9;
      p.life = 0;
      p.maxLife = 0.36;
      p.shape = 'ring';
      p.rot = 0;
      p.vRot = 0;
      p.gravity = 0;
      break;
    }
  }

  private spawnPop(x: number, y: number, text: string, color: string, scale = 1) {
    for (const pop of this.pops) {
      if (pop.active) continue;
      pop.active = true;
      pop.x = x;
      pop.y = y;
      pop.vy = -34;
      pop.text = text;
      pop.color = color;
      pop.life = 0;
      pop.maxLife = 0.85;
      pop.scale = scale;
      break;
    }
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      if (p.shape !== 'ring') {
        p.vy += p.gravity * dt;
        p.vx *= 1 - dt * 2.4;
        p.vy *= 1 - dt * 2.4;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
      }
      p.alpha = 1 - p.life / p.maxLife;
    }
  }

  private updatePops(dt: number) {
    for (const pop of this.pops) {
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }
  }

  // --- Rendering ---

  private render() {
    const g = this.ctx;
    g.save();
    g.scale(this.dpr, this.dpr);

    // Fill entire viewport seamlessly with the level's daylight gradient (zero letterbox edges!)
    const fullGrad = g.createRadialGradient(
      this.viewW * 0.48,
      this.viewH * 0.42,
      Math.min(this.viewW, this.viewH) * 0.08,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.72
    );
    fullGrad.addColorStop(0, this.currentLevel.theme.bgBase);
    fullGrad.addColorStop(1, this.currentLevel.theme.bgAccent);
    g.fillStyle = fullGrad;
    g.fillRect(0, 0, this.viewW, this.viewH);

    // Camera shake + subtle title diorama breathing pan
    let sx = 0;
    let sy = 0;
    if (this.shakeMag > 0.1 && !this.reducedMotion) {
      sx = (Math.random() - 0.5) * this.shakeMag * 2;
      sy = (Math.random() - 0.5) * this.shakeMag * 2;
    }
    if (this.mode === 'TITLE' && !this.reducedMotion) {
      sx += Math.sin(this.totalTime * 0.28) * 9;
      sy += Math.cos(this.totalTime * 0.21) * 5;
    }

    g.translate(this.viewScreenCx + sx, this.viewScreenCy + sy);
    if (this.portraitRotated) {
      g.rotate(-Math.PI / 2);
    }
    g.scale(this.worldScale, this.worldScale);
    g.translate(-this.viewCenterX, -this.viewCenterY);

    // 1. Cached terrain background
    g.drawImage(this.bgCache, 0, 0, WORLD_W, WORLD_H);

    // 1b. Meandering rivers & island moats (drawn unclipped so rivers flow seamlessly off every screen edge)
    if (this.currentLevel.water && this.currentLevel.requiresBridges) {
      this.renderWaterZones(g);
    }

    // 2. Subtle animated water shimmer ripples / downstream flow streaks
    this.renderWaterShimmer(g);

    // 2b. Subtle scorch craters left behind AFTER hidden mines detonate (armed mines remain 100% invisible)
    this.renderMineCraters(g);

    // 3. Bastion range indicator when hovered or selected
    this.renderRangeHints(g);

    // 4. Supply lanes (animated dashed chevrons + glow)
    this.renderLanes(g);

    // 4b. Buildable river & moat bridges (pure visual planks, no counters)
    this.renderBuildableBridges(g);

    // 5. Interactive drag-connect arrow preview
    this.renderDragPreview(g);

    // 6. Units marching along lanes
    this.renderUnits(g);

    // 7. Gold & Silver resource caches
    this.renderNodes(g);

    // 8. Towers (architectural keeps, bastions, factories, emblems, counts)
    this.renderTowers(g);

    // 8. Artillery projectiles in flight (arcing shells + ground shadow)
    this.renderProjectiles(g);

    // 9. Particles & shockwaves
    this.renderParticles(g);

    // 10. Floating upgrade/capture pops
    this.renderPops(g);

    // 11. Slice ribbon trail
    this.renderSliceTrail(g);

    // 12. Subtle daylight scrim on Title Screen to keep SVG lockup effortlessly legible
    if (this.mode === 'TITLE') {
      g.restore();
      g.save();
      g.scale(this.dpr, this.dpr);
      if (this.viewH > this.viewW) {
        const scrim = g.createLinearGradient(0, 0, 0, this.viewH);
        scrim.addColorStop(0, 'rgba(228, 235, 224, 0.88)');
        scrim.addColorStop(0.55, 'rgba(228, 235, 224, 0.78)');
        scrim.addColorStop(1, 'rgba(228, 235, 224, 0.88)');
        g.fillStyle = scrim;
        g.fillRect(0, 0, this.viewW, this.viewH);
      } else {
        const scrim = g.createLinearGradient(0, 0, this.viewW * 0.62, 0);
        scrim.addColorStop(0, 'rgba(228, 235, 224, 0.96)');
        scrim.addColorStop(0.58, 'rgba(228, 235, 224, 0.84)');
        scrim.addColorStop(1, 'rgba(228, 235, 224, 0)');
        g.fillStyle = scrim;
        g.fillRect(0, 0, this.viewW * 0.65, this.viewH);
      }
      g.restore();
      return;
    }

    g.restore();
  }

  private renderWaterShimmer(g: CanvasRenderingContext2D) {
    if (!this.currentLevel.water) return;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const w of this.currentLevel.water) {
      if (w.path && w.path.length >= 2 && w.width) {
        // Two gentle animated current streaks flowing downstream along the river curve
        const flowSpeed = 24;
        g.strokeStyle = 'rgba(255, 255, 255, 0.34)';
        g.lineWidth = 2.0;
        g.setLineDash([18, 36]);
        g.lineDashOffset = -this.totalTime * flowSpeed;
        this.traceSmoothPolyline(g, w.path, -w.width * 0.16);
        g.stroke();

        g.strokeStyle = 'rgba(255, 255, 255, 0.24)';
        g.lineWidth = 1.6;
        g.setLineDash([12, 42]);
        g.lineDashOffset = -this.totalTime * (flowSpeed * 0.8) - 22;
        this.traceSmoothPolyline(g, w.path, w.width * 0.18);
        g.stroke();
        g.setLineDash([]);
        continue;
      }
      if (w.innerRx && w.innerRy) {
        // Gentle curved ring currents swirling around island moats
        const rMidX = (w.rx + w.innerRx) * 0.5;
        const rMidY = (w.ry + w.innerRy) * 0.5;
        g.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        g.lineWidth = 1.8;
        for (let i = 0; i < 4; i++) {
          const startAng = this.totalTime * 0.28 + i * (Math.PI / 2);
          g.save();
          g.translate(w.x, w.y);
          g.rotate(w.rot);
          g.beginPath();
          g.ellipse(0, 0, rMidX, rMidY, 0, startAng, startAng + 0.42);
          g.stroke();
          g.restore();
        }
        continue;
      }
      g.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const phase = this.totalTime * 0.9 + i * 1.7;
        const ry = ((i - 1.5) * w.ry * 0.42) + Math.sin(phase) * 8;
        const rx = Math.cos(phase * 0.7) * (w.rx * 0.18);
        g.save();
        g.translate(w.x + rx, w.y + ry);
        g.rotate(w.rot);
        g.beginPath();
        g.moveTo(-12, 0);
        g.lineTo(12, 0);
        g.stroke();
        g.restore();
      }
    }
    g.restore();
  }

  private renderBuildableBridges(g: CanvasRenderingContext2D) {
    if (this.buildableBridges.size === 0) return;
    const width = 30;
    const halfW = width / 2;

    for (const br of this.buildableBridges.values()) {
      if (br.segmentsBuilt <= 0) {
        const hasActiveLane = this.lanes.some(
          (l) => this.getBridgeKeyForLane(l.fromId, l.toId, l.toKind) === br.key
        );
        if (!hasActiveLane) continue;
      }
      const dx = br.x2 - br.x1;
      const dy = br.y2 - br.y1;
      const len = Math.hypot(dx, dy);
      if (len < 6) continue;
      const angle = Math.atan2(dy, dx);
      const segLen = len / br.totalSegments;

      g.save();
      g.translate(br.x1, br.y1);
      g.rotate(angle);

      if (br.complete) {
        // Completed sturdy two-way bridge (usable by any faction in both directions)
        g.fillStyle = 'rgba(15, 23, 42, 0.2)';
        this.roundRect(g, 0, -halfW + 5, len, width, 5);
        g.fill();

        g.fillStyle = br.builtFlash > 0 ? '#f5e8c8' : '#e6d7b8';
        this.roundRect(g, 0, -halfW, len, width, 5);
        g.fill();

        // Stone/timber side parapets
        g.fillStyle = '#9c7d52';
        g.fillRect(2, -halfW, len - 4, 4.5);
        g.fillRect(2, halfW - 4.5, len - 4, 4.5);

        // Clean plank seams
        g.strokeStyle = 'rgba(92, 68, 42, 0.28)';
        g.lineWidth = 1.3;
        for (let i = 1; i < br.totalSegments; i++) {
          const sx = i * segLen;
          g.beginPath();
          g.moveTo(sx, -halfW + 4.5);
          g.lineTo(sx, halfW - 4.5);
          g.stroke();
        }
        g.restore();
        continue;
      }

      // Unfinished bridge: crisp dashed blueprint outline over the water (ZERO text counter!)
      g.fillStyle = 'rgba(15, 23, 42, 0.14)';
      this.roundRect(g, 0, -halfW, len, width, 5);
      g.fill();

      g.strokeStyle = 'rgba(255, 251, 235, 0.72)';
      g.lineWidth = 2;
      g.setLineDash([7, 6]);
      this.roundRect(g, 1, -halfW + 1, len - 2, width - 2, 5);
      g.stroke();
      g.setLineDash([]);

      // Subtle segment slot guides so remaining work is readable visually
      g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      g.lineWidth = 1.1;
      for (let i = 1; i < br.totalSegments; i++) {
        const sx = i * segLen;
        g.beginPath();
        g.moveTo(sx, -halfW + 4);
        g.lineTo(sx, halfW - 4);
        g.stroke();
      }

      const drawPlankBlock = (startSeg: number, count: number, side: 'A' | 'B') => {
        for (let i = 0; i < count; i++) {
          const sx = (startSeg + i) * segLen;
          const pw = Math.max(4, segLen - 2);
          const isNewestPlank =
            br.builtFlash > 0.25 &&
            br.lastBuiltSide === side &&
            (side === 'A' ? i === count - 1 : i === 0);
          // Drop shadow on water
          g.fillStyle = 'rgba(15, 23, 42, 0.24)';
          this.roundRect(g, sx + 1, -halfW + 4, pw, width - 2, 3);
          g.fill();
          // Warm timber deck plank (only flash the exact plank just laid!)
          g.fillStyle = isNewestPlank ? '#fef08a' : '#d9be91';
          this.roundRect(g, sx + 1, -halfW + 1, pw, width - 2, 3);
          g.fill();
          // Side rail beams
          g.fillStyle = '#8b6a41';
          g.fillRect(sx + 1, -halfW + 1, pw, 4);
          g.fillRect(sx + 1, halfW - 5, pw, 4);
          // Wood grain line
          g.strokeStyle = 'rgba(100, 72, 42, 0.32)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(sx + pw * 0.5, -halfW + 5);
          g.lineTo(sx + pw * 0.5, halfW - 5);
          g.stroke();
        }
      };

      if (br.fromA > 0) drawPlankBlock(0, br.fromA, 'A');
      if (br.fromB > 0) drawPlankBlock(br.totalSegments - br.fromB, br.fromB, 'B');

      g.restore();
    }
  }

  private renderMineCraters(g: CanvasRenderingContext2D) {
    for (const m of this.mines) {
      // Strictly invisible while armed!
      if (m.armed) continue;
      const age = Math.max(0, this.totalTime - m.detonatedAt);
      const fade = Math.max(0.28, 0.85 - age * 0.08);
      g.save();
      g.translate(m.x, m.y);
      g.globalAlpha = fade;
      // Soft outer blast soot
      g.fillStyle = '#334155';
      g.beginPath();
      g.ellipse(0, 1, 16, 12.5, 0.15, 0, Math.PI * 2);
      g.fill();
      // Darker scorched core
      g.fillStyle = '#0f172a';
      g.globalAlpha = fade * 0.82;
      g.beginPath();
      g.ellipse(0, 0.5, 8.5, 6.5, -0.2, 0, Math.PI * 2);
      g.fill();
      // Brief glowing ember ring right after blast
      if (age < 0.7) {
        g.strokeStyle = '#f97316';
        g.globalAlpha = (1 - age / 0.7) * 0.85;
        g.lineWidth = 2.2;
        g.beginPath();
        g.ellipse(0, 0.5, 11, 8.5, 0.15, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    }
  }

  private renderRangeHints(g: CanvasRenderingContext2D) {
    for (const t of this.towers) {
      if (t.type !== 'fortress') continue;
      const isFocused = t.id === this.hoverTowerId || t.id === this.selectedTowerId;
      if (!isFocused && t.turretCharge <= 0.05) continue;
      const r = this.getArtilleryRange(t);
      const pal = getFactionPalette(t.faction);
      g.save();
      g.strokeStyle = isFocused ? pal.primary : 'rgba(245, 158, 11, 0.35)';
      g.globalAlpha = isFocused ? 0.28 : t.turretCharge * 0.28;
      g.lineWidth = 1.8;
      g.setLineDash([6, 8]);
      g.beginPath();
      g.arc(t.x, t.y, r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  private renderLanes(g: CanvasRenderingContext2D) {
    for (const lane of this.lanes) {
      const from = this.getEndpoint(lane.fromId, 'tower');
      const to = this.getEndpoint(lane.toId, lane.toKind);
      if (!from || !to) continue;
      const pal = getFactionPalette(lane.faction);
      const mid = this.evalLanePoint(from, to, lane.curveOffset, 0.5);

      g.save();
      // Soft road underlay
      g.strokeStyle = 'rgba(255,255,255,0.52)';
      g.lineWidth = 14;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.quadraticCurveTo(mid.x, mid.y, to.x, to.y);
      g.stroke();

      // Colored translucent lane core
      g.strokeStyle = pal.primary;
      g.globalAlpha = lane.flash > 0 ? 0.45 : 0.24;
      g.lineWidth = 8.5 + lane.flash * 3;
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.quadraticCurveTo(mid.x, mid.y, to.x, to.y);
      g.stroke();

      // Subtle moving flow chevrons indicating dispatch direction without crowding units
      const len = this.approxLaneLength(from, to, lane.curveOffset);
      const spacing = 42;
      const steps = Math.max(2, Math.floor(len / spacing));
      const flowOffset = (this.totalTime * 48) % spacing;

      g.strokeStyle = pal.primary;
      g.globalAlpha = lane.faction === 'player' ? 0.30 : 0.22;
      g.lineWidth = 2.0;
      g.lineCap = 'round';
      g.lineJoin = 'round';

      for (let i = 0; i < steps; i++) {
        const dist = i * spacing + flowOffset;
        const t = dist / len;
        if (t < 0.14 || t > 0.86) continue;
        const pt = this.evalLanePoint(from, to, lane.curveOffset, t);
        const nxt = this.evalLanePoint(from, to, lane.curveOffset, Math.min(1, t + 0.03));
        const ang = Math.atan2(nxt.y - pt.y, nxt.x - pt.x);
        g.save();
        g.translate(pt.x, pt.y);
        g.rotate(ang);
        g.beginPath();
        g.moveTo(-4.0, -4.2);
        g.lineTo(3.0, 0);
        g.lineTo(-4.0, 4.2);
        g.stroke();
        g.restore();
      }
      g.restore();
    }
  }

  private renderDragPreview(g: CanvasRenderingContext2D) {
    if (!this.pointerDown || this.dragMode !== 'connect' || this.dragSources.length === 0) return;

    const target = this.findTargetAt(this.pointerWorldX, this.pointerWorldY, 22);
    const snapX = target ? target.x : this.pointerWorldX;
    const snapY = target ? target.y : this.pointerWorldY;
    const targetTower = target && target.kind === 'tower' ? this.getTower(target.id) : null;
    const targetNode = target && target.kind === 'node' ? this.getNode(target.id) : null;

    // Magnetic target highlight halo (turns red if all dragged lanes are blocked)
    if (target && !this.dragSources.includes(target.id)) {
      const allBlocked = this.dragSources.every((srcId) => {
        if (srcId === target.id) return true;
        const src = this.getTower(srcId);
        return src ? this.isLaneBlocked(src, target) : true;
      });
      const isReinforce = targetTower?.faction === 'player';
      const haloColor = allBlocked
        ? '#dc2626'
        : targetNode
          ? targetNode.kind === 'gold'
            ? '#f59e0b'
            : '#64748b'
          : isReinforce
            ? '#2563eb'
            : '#f59e0b';
      g.save();
      g.strokeStyle = haloColor;
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(target.x, target.y, target.radius + 11 + Math.sin(this.totalTime * 10) * 2.5, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    for (const srcId of this.dragSources) {
      const src = this.getTower(srcId);
      if (!src) continue;
      // Highlight chained source tower
      g.save();
      g.strokeStyle = '#2563eb';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(src.x, src.y, src.radius + 9, 0, Math.PI * 2);
      g.stroke();
      g.restore();

      if (target && target.id === src.id) continue;
      const dist = Math.hypot(snapX - src.x, snapY - src.y);
      if (dist < 16) continue;
      const blocker = target ? this.getBlockingTower(src, target) : null;
      const multiWaterGap = target ? this.getMultiWaterGapPoint(src, target) : null;
      const crossing = target ? this.getCrossingBridge(src, target) : null;
      const isBlocked =
        blocker !== null ||
        multiWaterGap !== null ||
        crossing !== null ||
        (target ? this.isLaneBlocked(src, target) : false);
      const previewSpan =
        target && (!isBlocked || crossing !== null)
          ? this.getWaterSpanForPair(src, target)
          : null;
      if (previewSpan) {
        const pLen = Math.hypot(previewSpan.x2 - previewSpan.x1, previewSpan.y2 - previewSpan.y1);
        const pAng = Math.atan2(previewSpan.y2 - previewSpan.y1, previewSpan.x2 - previewSpan.x1);
        g.save();
        g.translate(previewSpan.x1, previewSpan.y1);
        g.rotate(pAng);
        g.strokeStyle = crossing ? '#dc2626' : '#f59e0b';
        g.fillStyle = crossing ? 'rgba(220, 38, 38, 0.2)' : 'rgba(245, 158, 11, 0.22)';
        g.lineWidth = 2.5;
        g.setLineDash([6, 5]);
        this.roundRect(g, 0, -14, pLen, 28, 4);
        g.fill();
        g.stroke();
        g.restore();
      }
      const ang = Math.atan2(snapY - src.y, snapX - src.x);
      const endX = target ? snapX - Math.cos(ang) * (target.radius + 8) : snapX;
      const endY = target ? snapY - Math.sin(ang) * (target.radius + 8) : snapY;

      g.save();
      const arrowColor = isBlocked
        ? '#dc2626'
        : targetNode
          ? targetNode.kind === 'gold'
            ? '#d97706'
            : '#475569'
          : targetTower?.faction === 'player'
            ? '#2563eb'
            : '#1d4ed8';
      g.strokeStyle = arrowColor;
      g.globalAlpha = isBlocked ? 0.72 : 1;
      g.lineWidth = 5;
      g.setLineDash(isBlocked ? [6, 8] : [10, 8]);
      g.lineDashOffset = isBlocked ? 0 : -this.totalTime * 55;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(src.x, src.y);
      g.lineTo(endX, endY);
      g.stroke();

      // Arrowhead
      g.setLineDash([]);
      g.translate(endX, endY);
      g.rotate(ang);
      g.fillStyle = arrowColor;
      g.beginPath();
      g.moveTo(8, 0);
      g.lineTo(-9, -8);
      g.lineTo(-5, 0);
      g.lineTo(-9, 8);
      g.closePath();
      g.fill();
      g.restore();

      // Crisp red X badge on the obstructing tower, dry-land gap, or crossing bridge point when blocked
      const badgeX = blocker ? blocker.x : multiWaterGap ? multiWaterGap.x : crossing ? crossing.ix : null;
      const badgeY = blocker ? blocker.y : multiWaterGap ? multiWaterGap.y : crossing ? crossing.iy : null;
      if (badgeX !== null && badgeY !== null) {
        g.save();
        g.translate(badgeX, badgeY);
        g.fillStyle = '#dc2626';
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2.4;
        g.beginPath();
        g.arc(0, 0, 14, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-5, -5);
        g.lineTo(5, 5);
        g.moveTo(5, -5);
        g.lineTo(-5, 5);
        g.stroke();
        g.restore();
      }
    }
  }

  private renderUnits(g: CanvasRenderingContext2D) {
    // Draw lighter infantry first so heavy vehicles & tanks sit crisply on top
    const ordered = [...this.units].sort((a, b) => a.tier - b.tier);
    for (const u of ordered) {
      const pal = getFactionPalette(u.faction);
      const bodyColor = u.flash > 0.3 ? '#ffffff' : pal.primary;
      const meta = UNIT_TIER_META[u.tier];
      const size = meta.size;
      const isVehicle = u.tier >= 3;
      const bob = isVehicle ? Math.abs(Math.sin(u.bobPhase * 1.4)) * 0.65 : Math.abs(Math.sin(u.bobPhase)) * 2.1;

      g.save();
      g.translate(u.x, u.y);

      // Soft ground shadow scaled to unit footprint
      g.fillStyle = 'rgba(15, 23, 42, 0.24)';
      g.beginPath();
      if (u.tier === 5) {
        g.ellipse(0, 4.2, size * 1.08, size * 0.72, u.angle, 0, Math.PI * 2);
      } else if (u.tier === 4) {
        g.ellipse(0, 3.8, size * 1.0, size * 0.68, u.angle, 0, Math.PI * 2);
      } else if (u.tier === 3) {
        g.ellipse(0, 3.4, size * 0.96, size * 0.56, u.angle, 0, Math.PI * 2);
      } else {
        g.ellipse(0, 3.2, size * 0.9, size * 0.55, 0, 0, Math.PI * 2);
      }
      g.fill();

      // Oriented unit silhouette
      g.save();
      g.translate(0, -bob);
      g.rotate(u.angle);

      if (u.tier === 1) {
        // === 1. SIMPLE SOLDAT ===
        g.fillStyle = bodyColor;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(size * 1.12, 0);
        g.quadraticCurveTo(size * 0.1, -size * 0.9, -size * 0.85, -size * 0.6);
        g.quadraticCurveTo(-size * 1.05, 0, -size * 0.85, size * 0.6);
        g.quadraticCurveTo(size * 0.1, size * 0.9, size * 1.12, 0);
        g.closePath();
        g.fill();
        g.stroke();

        // Helmet specular dot
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.beginPath();
        g.arc(size * 0.2, -size * 0.16, size * 0.24, 0, Math.PI * 2);
        g.fill();
      } else if (u.tier === 2) {
        // === 2. SOLDAT FORT (broad armored shoulders + gold rim + chevron) ===
        // Heavy shoulder pauldrons
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 1.5;
        this.roundRect(g, -size * 0.72, -size * 0.86, size * 0.92, size * 1.72, 3.2);
        g.fill();
        g.stroke();

        // Armored front shield torso
        g.fillStyle = bodyColor;
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(size * 1.16, 0);
        g.quadraticCurveTo(size * 0.32, -size * 0.76, -size * 0.62, -size * 0.56);
        g.lineTo(-size * 0.62, size * 0.56);
        g.quadraticCurveTo(size * 0.32, size * 0.76, size * 1.16, 0);
        g.closePath();
        g.fill();
        g.stroke();

        // Crisp white sergeant chevron
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.9;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(-size * 0.22, -size * 0.3);
        g.lineTo(size * 0.22, 0);
        g.lineTo(-size * 0.22, size * 0.3);
        g.stroke();
      } else if (u.tier === 3) {
        // === 3. VOITURE (fast armored scout car / jeep) ===
        // 4 dark wheels
        g.fillStyle = '#0f172a';
        const wxF = size * 0.42;
        const wxB = -size * 0.62;
        const wy = size * 0.58;
        this.roundRect(g, wxF - 3.2, -wy - 2.1, 6.4, 3.6, 1.4);
        g.fill();
        this.roundRect(g, wxF - 3.2, wy - 1.5, 6.4, 3.6, 1.4);
        g.fill();
        this.roundRect(g, wxB - 3.2, -wy - 2.1, 6.4, 3.6, 1.4);
        g.fill();
        this.roundRect(g, wxB - 3.2, wy - 1.5, 6.4, 3.6, 1.4);
        g.fill();

        // Rounded scout chassis
        g.fillStyle = bodyColor;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.9;
        this.roundRect(g, -size * 0.96, -size * 0.58, size * 1.98, size * 1.16, 4.2);
        g.fill();
        g.stroke();

        // Front hood stripe
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        this.roundRect(g, size * 0.52, -size * 0.44, size * 0.36, size * 0.88, 2);
        g.fill();

        // Bright windshield glass
        g.fillStyle = '#e0f2fe';
        g.strokeStyle = '#1e293b';
        g.lineWidth = 0.9;
        this.roundRect(g, size * 0.08, -size * 0.44, size * 0.42, size * 0.88, 1.8);
        g.fill();
        g.stroke();

        // Rear roof bar & light turret nub
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        this.roundRect(g, -size * 0.72, -size * 0.36, size * 0.62, size * 0.72, 2);
        g.fill();
        g.fillStyle = '#fbbf24';
        g.beginPath();
        g.arc(-size * 0.35, 0, 2.3, 0, Math.PI * 2);
        g.fill();
      } else if (u.tier === 4) {
        // === 4. CHAR (battle tank with twin treads + rotating turret + cannon barrel) ===
        // Heavy steel treads
        g.fillStyle = '#0f172a';
        this.roundRect(g, -size * 0.96, -size * 0.76, size * 1.82, size * 0.34, 2.2);
        g.fill();
        this.roundRect(g, -size * 0.96, size * 0.42, size * 1.82, size * 0.34, 2.2);
        g.fill();
        // Subtle tread cleats
        g.fillStyle = '#334155';
        for (let tx = -size * 0.78; tx <= size * 0.66; tx += size * 0.36) {
          g.fillRect(tx, -size * 0.74, 2.2, size * 0.3);
          g.fillRect(tx, size * 0.44, 2.2, size * 0.3);
        }

        // Armored hull
        g.fillStyle = bodyColor;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.9;
        this.roundRect(g, -size * 0.82, -size * 0.54, size * 1.56, size * 1.08, 3.2);
        g.fill();
        g.stroke();

        // Rear engine vents
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        g.fillRect(-size * 0.7, -size * 0.36, size * 0.3, size * 0.72);

        // Long steel cannon barrel
        g.fillStyle = '#1e293b';
        this.roundRect(g, 0, -2.5, size * 1.32, 5, 1.5);
        g.fill();
        g.fillStyle = '#0f172a';
        g.fillRect(size * 1.12, -3.1, 4, 6.2);

        // Turret dome
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(-size * 0.04, 0, size * 0.42, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = bodyColor;
        g.beginPath();
        g.arc(-size * 0.04, 0, size * 0.24, 0, Math.PI * 2);
        g.fill();
      } else {
        // === 5. CHAR FORT (heavy dreadnought tank with gold trim + twin cannons) ===
        // Extra-wide reinforced treads
        g.fillStyle = '#0f172a';
        this.roundRect(g, -size * 1.0, -size * 0.82, size * 1.92, size * 0.38, 2.5);
        g.fill();
        this.roundRect(g, -size * 1.0, size * 0.44, size * 1.92, size * 0.38, 2.5);
        g.fill();
        // Metallic tread links
        g.fillStyle = '#475569';
        for (let tx = -size * 0.82; tx <= size * 0.72; tx += size * 0.32) {
          g.fillRect(tx, -size * 0.79, 2.6, size * 0.32);
          g.fillRect(tx, size * 0.47, 2.6, size * 0.32);
        }

        // Armored side skirts with gold border
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 2.0;
        this.roundRect(g, -size * 0.88, -size * 0.62, size * 1.72, size * 1.24, 3.6);
        g.fill();
        g.stroke();

        // Main hull plate
        g.fillStyle = bodyColor;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.6;
        this.roundRect(g, -size * 0.74, -size * 0.46, size * 1.44, size * 0.92, 2.8);
        g.fill();
        g.stroke();

        // Independently rotating twin-barrel turret aimed at nearby enemies
        g.save();
        g.rotate(u.turretAngle - u.angle);

        // Twin heavy steel cannon barrels with golden muzzle brakes
        g.fillStyle = '#0f172a';
        this.roundRect(g, 0, -5.6, size * 1.32, 4.1, 1.4);
        g.fill();
        this.roundRect(g, 0, 1.5, size * 1.32, 4.1, 1.4);
        g.fill();
        g.fillStyle = '#f59e0b';
        g.fillRect(size * 1.12, -6.2, 4.8, 5.2);
        g.fillRect(size * 1.12, 1.0, 4.8, 5.2);

        // Bright muzzle blast flare when firing
        if (u.muzzleFlash > 0.05) {
          const mf = u.muzzleFlash;
          g.fillStyle = `rgba(254, 240, 138, ${mf * 0.92})`;
          g.beginPath();
          g.arc(size * 1.42, -3.5, 4.8 + mf * 3.5, 0, Math.PI * 2);
          g.arc(size * 1.42, 3.5, 4.8 + mf * 3.5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = `rgba(255, 255, 255, ${mf})`;
          g.beginPath();
          g.arc(size * 1.38, -3.5, 2.4 + mf * 1.8, 0, Math.PI * 2);
          g.arc(size * 1.38, 3.5, 2.4 + mf * 1.8, 0, Math.PI * 2);
          g.fill();
        }

        // Heavy octagonal turret with golden crown ring
        g.fillStyle = u.flash > 0.3 ? '#ffffff' : pal.deep;
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 2.4;
        this.drawOctagon(g, -size * 0.06, 0, size * 0.46);
        g.fill();
        g.stroke();

        // Turret hatch + star accent
        g.fillStyle = '#fef08a';
        g.beginPath();
        g.arc(-size * 0.06, 0, size * 0.16, 0, Math.PI * 2);
        g.fill();

        g.restore();
      }

      g.restore();

      // Subtle HP bar ONLY when a multi-HP unit has already taken damage
      if (u.maxHp > 1 && u.hp < u.maxHp) {
        const bw = Math.max(18, size * 1.55);
        const bh = 3.6;
        const bx = -bw / 2;
        const by = -size * 0.98 - bob - 6;
        const ratio = Math.max(0, u.hp / u.maxHp);
        g.fillStyle = 'rgba(15, 23, 42, 0.78)';
        this.roundRect(g, bx - 1, by - 1, bw + 2, bh + 2, 2);
        g.fill();
        g.fillStyle = pal.light;
        this.roundRect(g, bx, by, bw * ratio, bh, 1.5);
        g.fill();
      }

      // Carried gold/silver ingot icon hovering crisply above returning units
      if (u.carrying) {
        const isGold = u.carrying === 'gold';
        const cy = -size * 0.92 - bob - (u.maxHp > 1 && u.hp < u.maxHp ? 14 : 7);
        g.save();
        g.translate(0, cy);
        g.fillStyle = isGold ? '#f59e0b' : '#94a3b8';
        g.strokeStyle = '#0f172a';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(-6, 3.5);
        g.lineTo(-4.2, -3.5);
        g.lineTo(4.2, -3.5);
        g.lineTo(6, 3.5);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = isGold ? '#fef08a' : '#f8fafc';
        g.beginPath();
        g.moveTo(-3.4, -2);
        g.lineTo(3.4, -2);
        g.lineTo(2.4, 0.5);
        g.lineTo(-2.4, 0.5);
        g.closePath();
        g.fill();
        g.restore();
      }

      // Carried wooden plank hovering above outbound bridge builders
      if (u.carryingPlank && !u.carrying) {
        const cy = -size * 0.92 - bob - (u.maxHp > 1 && u.hp < u.maxHp ? 14 : 7);
        g.save();
        g.translate(0, cy);
        g.rotate(-0.18);
        g.fillStyle = '#c8a36d';
        g.strokeStyle = '#5c4023';
        g.lineWidth = 1.25;
        this.roundRect(g, -7.5, -2.6, 15, 5.2, 1.5);
        g.fill();
        g.stroke();
        g.fillStyle = '#e7cf9e';
        g.fillRect(-5.5, -1.2, 11, 1.6);
        g.restore();
      }

      g.restore();
    }
  }

  private renderNodes(g: CanvasRenderingContext2D) {
    const tr = TRANSLATIONS[this.save.language];
    for (const n of this.nodes) {
      if (n.charges <= 0) continue;
      const isGold = n.kind === 'gold';
      const isHovered = n.id === this.hoverNodeId && this.mode === 'PLAYING';
      const pulse = 0.5 + 0.5 * Math.sin(this.totalTime * 3.2 + n.pulsePhase);
      const r = n.radius;

      g.save();
      g.translate(n.x, n.y);
      if (this.portraitRotated) {
        g.rotate(Math.PI / 2);
      }

      // Soft pulsing ambient halo signaling collectible treasure
      g.fillStyle = isGold ? '#f59e0b' : '#94a3b8';
      g.globalAlpha = 0.16 + pulse * 0.1 + n.hitFlash * 0.25;
      g.beginPath();
      g.arc(0, 1, r + 11 + pulse * 4, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;

      if (isHovered) {
        g.strokeStyle = isGold ? '#d97706' : '#475569';
        g.lineWidth = 2.6;
        g.beginPath();
        g.arc(0, 0, r + 9, 0, Math.PI * 2);
        g.stroke();
      }

      // Ground pedestal disc & subtle shadow
      g.fillStyle = 'rgba(15, 23, 42, 0.18)';
      g.beginPath();
      g.ellipse(0, 6, r + 1, r * 0.88, 0, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = isGold ? '#fef3c7' : '#f1f5f9';
      g.strokeStyle = isGold ? '#d97706' : '#64748b';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      // Inner bright bevel ring
      g.strokeStyle = isGold ? 'rgba(255, 251, 235, 0.9)' : 'rgba(255, 255, 255, 0.9)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, r - 4, 0, Math.PI * 2);
      g.stroke();

      // Pyramid of 3 stacked metallic ingots
      const drawIngot = (ix: number, iy: number, scale = 1) => {
        const w = 13.5 * scale;
        const h = 7.2 * scale;
        g.save();
        g.translate(ix, iy);
        // Side/front face
        g.fillStyle = n.hitFlash > 0.35 ? '#ffffff' : isGold ? '#d97706' : '#64748b';
        g.strokeStyle = isGold ? '#78350f' : '#334155';
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(-w * 0.56, h * 0.48);
        g.lineTo(-w * 0.38, -h * 0.48);
        g.lineTo(w * 0.38, -h * 0.48);
        g.lineTo(w * 0.56, h * 0.48);
        g.closePath();
        g.fill();
        g.stroke();
        // Specular top facet
        g.fillStyle = n.hitFlash > 0.35 ? '#ffffff' : isGold ? '#fde047' : '#e2e8f0';
        g.beginPath();
        g.moveTo(-w * 0.36, -h * 0.38);
        g.lineTo(w * 0.36, -h * 0.38);
        g.lineTo(w * 0.25, h * 0.04);
        g.lineTo(-w * 0.25, h * 0.04);
        g.closePath();
        g.fill();
        // Bright highlight bar
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.fillRect(-w * 0.22, -h * 0.28, w * 0.44, 1.4);
        g.restore();
      };

      drawIngot(-7.5, 5.5, 1.0);
      drawIngot(7.5, 5.5, 1.0);
      drawIngot(0, -3.2, 1.02);

      // Subtle animated 4-point sparkle twinkle
      const sp = Math.max(0, Math.sin(this.totalTime * 4.2 + n.pulsePhase));
      if (sp > 0.35) {
        g.save();
        g.translate(8.5, -10.5);
        g.scale(sp, sp);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(0, -6);
        g.lineTo(1.5, -1.5);
        g.lineTo(6, 0);
        g.lineTo(1.5, 1.5);
        g.lineTo(0, 6);
        g.lineTo(-1.5, 1.5);
        g.lineTo(-6, 0);
        g.lineTo(-1.5, -1.5);
        g.closePath();
        g.fill();
        g.restore();
      }

      // Remaining charges badge (top-right corner)
      g.fillStyle = '#0f172a';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.9;
      g.beginPath();
      g.arc(r * 0.72, -r * 0.7, 10.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = isGold ? '#fbbf24' : '#e2e8f0';
      g.font = '800 11.5px "Outfit", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n.charges), r * 0.72, -r * 0.7 + 0.5);

      // Crisp owner-neutral label underneath during gameplay
      if (this.mode === 'PLAYING' || this.mode === 'PAUSED') {
        const label = isGold ? tr.resourceGold : tr.resourceSilver;
        const labelY = r + 15;
        g.font = '800 9.5px "Outfit", sans-serif';
        const tw = g.measureText(label).width;
        const padH = 6.5;
        g.fillStyle = isGold ? '#b45309' : '#475569';
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.lineWidth = 1.3;
        this.roundRect(g, -tw / 2 - padH, labelY - 7, tw + padH * 2, 14, 4);
        g.fill();
        g.stroke();
        g.fillStyle = '#ffffff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(label, 0, labelY + 0.4);
      }

      g.restore();
    }
  }

  private renderTowers(g: CanvasRenderingContext2D) {
    // Draw sorted slightly by Y for clean isometric-lite overlap
    const sorted = [...this.towers].sort((a, b) => a.y - b.y);
    for (const t of sorted) {
      this.renderSingleTower(g, t);
    }
  }

  private renderSingleTower(g: CanvasRenderingContext2D, t: Tower) {
    const pal = getFactionPalette(t.faction);
    const isOwned = t.faction !== 'neutral';
    const r = t.radius;
    const isHovered = t.id === this.hoverTowerId && this.mode === 'PLAYING';
    const isSelected = t.id === this.selectedTowerId && this.mode === 'PLAYING';
    const upgradeReady = this.canUpgradeTower(t) && t.faction === 'player' && this.mode === 'PLAYING';
    const cap = getTowerMaxTroops(t.type, t.level);
    const fillRatio = isOwned ? Math.min(1, t.troops / cap) : 0;

    g.save();
    g.translate(t.x, t.y);

    // Vivid ground territory halo under every owned tower so ownership reads instantly
    if (isOwned) {
      g.save();
      g.fillStyle = pal.primary;
      g.globalAlpha = 0.22;
      g.beginPath();
      g.arc(0, 2, r + 12, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = pal.primary;
      g.globalAlpha = 0.55;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, 2, r + 12, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // Selection or hover focus ring
    if (isHovered || isSelected) {
      g.strokeStyle = isOwned ? pal.deep : '#475569';
      g.lineWidth = 2.6;
      g.globalAlpha = isSelected ? 0.9 : 0.5;
      g.beginPath();
      g.arc(0, 0, r + 7.5, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }

    // Architectural drop shadow tailored to each distinct tower silhouette (always screen-down)
    const shX = this.portraitRotated ? -7 : 0;
    const shY = this.portraitRotated ? 0 : 7;
    const exX = this.portraitRotated ? -4.5 : 0;
    const exY = this.portraitRotated ? 0 : 4.5;
    g.fillStyle = 'rgba(15, 23, 42, 0.22)';
    if (t.type === 'fortress') {
      this.drawOctagon(g, shX, shY, r + 4);
      g.fill();
    } else if (t.type === 'factory') {
      this.drawGearSilhouette(g, shX, shY, r + 5, 8, this.totalTime * (isOwned ? 0.65 : 0.12));
      g.fill();
    } else {
      g.beginPath();
      g.ellipse(
        shX,
        shY,
        this.portraitRotated ? r * 0.96 : r + 3,
        this.portraitRotated ? r + 3 : r * 0.96,
        0,
        0,
        Math.PI * 2
      );
      g.fill();
    }

    const strokeClr = t.level >= 3 ? '#f59e0b' : t.level === 2 ? '#ffffff' : 'rgba(255,255,255,0.85)';

    if (t.type === 'fortress') {
      // === BASTION (Octagonal armored fort colored brightly in owner's faction color) ===
      g.fillStyle = pal.deep;
      this.drawOctagon(g, exX, exY, r + 4);
      g.fill();

      // Thick outer octagonal wall directly in owner's vivid color
      g.fillStyle = pal.primary;
      g.strokeStyle = strokeClr;
      g.lineWidth = t.level >= 2 ? 3 : 2.2;
      this.drawOctagon(g, 0, 0, r + 3.5);
      g.fill();
      g.stroke();

      // 4 heavy corner bastion shields in deep faction color with crisp light trim
      for (let i = 0; i < 4; i++) {
        const a = i * (Math.PI / 2) + Math.PI / 4;
        const bx = Math.cos(a) * (r + 1.5);
        const by = Math.sin(a) * (r + 1.5);
        g.save();
        g.translate(bx, by);
        g.rotate(a);
        g.fillStyle = pal.deep;
        this.roundRect(g, -5, -5.5, 10, 11, 2.5);
        g.fill();
        g.strokeStyle = isOwned ? pal.light : '#cbd5e1';
        g.lineWidth = 1.4;
        g.stroke();
        g.restore();
      }

      // Prominent rotating twin-barrel artillery cannon (dark steel for sharp contrast)
      g.save();
      g.rotate(t.turretAngle);
      if (t.turretCharge > 0.05) {
        g.fillStyle = `rgba(245, 158, 11, ${0.35 + t.turretCharge * 0.6})`;
        g.beginPath();
        g.arc(r + 10, 0, 5 + t.turretCharge * 6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = 'rgba(15,23,42,0.28)';
      this.roundRect(g, r * 0.3, -5.5 + 2.5, r * 0.85, 11, 2.5);
      g.fill();

      g.fillStyle = '#0f172a';
      this.roundRect(g, r * 0.28, -6.0, r * 0.85, 4.8, 2);
      g.fill();
      this.roundRect(g, r * 0.28, 1.2, r * 0.85, 4.8, 2);
      g.fill();
      g.fillStyle = '#f59e0b';
      g.fillRect(r * 0.94, -6.4, 4.8, 5.4);
      g.fillRect(r * 0.94, 1.0, 4.8, 5.4);
      g.fillStyle = '#334155';
      this.roundRect(g, r * 0.24, -7.8, 9.2, 15.6, 2.5);
      g.fill();
      g.restore();
    } else if (t.type === 'factory') {
      // === RAPIDE (Spinning gear wheel painted vividly in owner's faction color) ===
      const spin = this.totalTime * (isOwned ? 0.68 : 0.12);
      g.fillStyle = pal.deep;
      this.drawGearSilhouette(g, exX, exY, r + 4, 8, spin);
      g.fill();

      // Main spinning cog wheel in owner's faction color (never mistaken for Amber!)
      g.fillStyle = pal.primary;
      g.strokeStyle = strokeClr;
      g.lineWidth = 2;
      this.drawGearSilhouette(g, 0, 0, r + 3.5, 8, spin);
      g.fill();
      g.stroke();

      // Crisp inner ring housing
      g.fillStyle = pal.deep;
      g.beginPath();
      g.arc(0, 0, r - 2.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = pal.primary;
      g.beginPath();
      g.arc(0, 0, r - 4.2, 0, Math.PI * 2);
      g.fill();
    } else {
      // === CASERNE (Classic round keep painted solidly in owner's faction color) ===
      g.fillStyle = pal.deep;
      g.beginPath();
      g.arc(exX, exY, r + 1.2, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = pal.primary;
      g.strokeStyle = strokeClr;
      g.lineWidth = t.level >= 2 ? 2.6 : 2;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      // 8 distinct faction-tinted crenellation merlons around the outer parapet
      for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4);
        g.save();
        g.rotate(a);
        g.fillStyle = pal.deep;
        this.roundRect(g, r - 4, -3.5, 6, 7, 1.8);
        g.fill();
        g.fillStyle = isOwned ? pal.tint : '#ffffff';
        this.roundRect(g, r - 4.8, -2.7, 5, 5.4, 1.5);
        g.fill();
        g.restore();
      }
    }

    // Production fill progress arc around inner courtyard (slimmer wall keeps numbers big!)
    if (isOwned) {
      const arcR = t.type === 'fortress' ? r - 5.2 : r - 4.8;
      g.strokeStyle = 'rgba(255,255,255,0.28)';
      g.lineWidth = 3.4;
      g.beginPath();
      g.arc(0, 0, arcR, 0, Math.PI * 2);
      g.stroke();

      g.strokeStyle = upgradeReady ? '#fde047' : '#ffffff';
      g.lineWidth = 3.4;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fillRatio);
      g.stroke();
    }

    // Inner core: vivid solid faction color with white number for OWNED towers;
    // crisp light stone with dark slate number for NEUTRAL towers!
    g.fillStyle = isOwned ? pal.primary : '#f1f5f9';
    g.beginPath();
    g.arc(0, 0, r - 8, 0, Math.PI * 2);
    g.fill();
    if (isOwned) {
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 1.4;
      g.stroke();

      // Subtle inner construction arc showing progress of the next unit being built
      const hasOutgoing = this.lanes.some((l) => l.fromId === t.id);
      if (hasOutgoing) {
        const pendingCost = UNIT_TIER_META[t.pendingTier].cost;
        const buildRatio = Math.min(1, t.buildReserve / Math.max(1, pendingCost));
        g.strokeStyle = t.pendingTier >= 4 ? '#fde047' : 'rgba(255, 255, 255, 0.82)';
        g.lineWidth = 2.0;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(0, 0, r - 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * buildRatio);
        g.stroke();
      }
    }

    // Upright inner emblems & troop count so text always reads horizontally on portrait phones
    g.save();
    if (this.portraitRotated) {
      g.rotate(Math.PI / 2);
    }

    // Crisp faction emblem at crown (non-hue-only shape affordance)
    this.drawFactionEmblem(g, t.faction, 0, -r + 4.5, 3.8);

    // Crisp golden-white lightning bolt icon inside top rim of RAPIDE towers
    if (t.type === 'factory') {
      g.save();
      g.translate(0, -r * 0.54);
      g.scale(0.8, 0.8);
      g.fillStyle = isOwned ? '#fef08a' : '#d97706';
      g.beginPath();
      g.moveTo(1.5, -5.8);
      g.lineTo(-4.5, 0.8);
      g.lineTo(0, 0.8);
      g.lineTo(-1.5, 5.8);
      g.lineTo(4.5, -0.8);
      g.lineTo(0, -0.8);
      g.closePath();
      g.fill();
      g.restore();
    }

    // BIG bold troop integer readout (kept nearly full size for crystal-clear legibility!)
    const shownTroops = t.troops > 0 && t.troops < 1 ? 1 : Math.floor(t.troops);
    const fontSize = t.level === 3 ? 24 : t.level === 2 ? 22 : 20;
    g.fillStyle = isOwned ? '#ffffff' : '#1e293b';
    g.font = `800 ${fontSize}px "Outfit", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(shownTroops), 0, t.type === 'factory' ? 3.5 : 1);

    g.restore();

    g.restore();

    // External upright tower overlays (lane slots, nameplate, level badge, upgrade ↑ button)
    g.save();
    g.translate(t.x, t.y);
    if (this.portraitRotated) {
      g.rotate(Math.PI / 2);
    }

    // Large, high-contrast outgoing lane capacity indicators centered ABOVE each owned tower
    if (isOwned) {
      const maxL = getTowerMaxLanes(t.level);
      const usedL = this.lanes.filter((l) => l.fromId === t.id).length;
      const dotR = 4.8;
      const gap = 13.5;
      const rowW = (maxL - 1) * gap + dotR * 2 + 10;
      const rowH = dotR * 2 + 6.5;
      const rowY = -r - 14.5;
      const startX = -((maxL - 1) * gap) / 2;

      g.save();
      g.fillStyle = 'rgba(15, 23, 42, 0.88)';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      this.roundRect(g, -rowW / 2, rowY - rowH / 2, rowW, rowH, rowH / 2);
      g.fill();
      g.stroke();

      for (let i = 0; i < maxL; i++) {
        const isFilled = i < usedL;
        g.beginPath();
        g.arc(startX + i * gap, rowY, dotR, 0, Math.PI * 2);
        if (isFilled) {
          g.fillStyle = '#ffffff';
          g.fill();
          g.strokeStyle = pal.light;
          g.lineWidth = 1.3;
          g.stroke();
        } else {
          g.fillStyle = 'rgba(15, 23, 42, 0.4)';
          g.fill();
          g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          g.lineWidth = 1.8;
          g.stroke();
        }
      }
      g.restore();
    }

    // Clear crisp tower-type nameplate directly under every tower — colored by OWNER!
    if (this.mode === 'PLAYING' || this.mode === 'PAUSED') {
      const tr = TRANSLATIONS[this.save.language];
      const label =
        t.type === 'fortress'
          ? tr.towerCanvasBastion
          : t.type === 'factory'
            ? tr.towerCanvasFast
            : tr.towerCanvasBarracks;
      const labelY = r + 15.5;
      g.save();
      g.font = '800 10px "Outfit", sans-serif';
      const textW = g.measureText(label).width;
      const padH = 7;
      g.fillStyle = isOwned ? pal.deep : 'rgba(255, 255, 255, 0.9)';
      g.strokeStyle = isOwned ? 'rgba(255,255,255,0.65)' : '#cbd5e1';
      g.lineWidth = 1.3;
      this.roundRect(g, -textW / 2 - padH, labelY - 7.5, textW + padH * 2, 15, 4.5);
      g.fill();
      g.stroke();
      g.fillStyle = isOwned ? '#ffffff' : '#334155';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, 0, labelY + 0.5);
      g.restore();
    }

    // Level badge on left shoulder
    if (t.level >= 2) {
      g.save();
      const bx = -r * 0.9;
      const by = -r * 0.56;
      g.fillStyle = '#0f172a';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(bx, by, 10, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#fbbf24';
      g.font = '800 11.5px "Outfit", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(t.level), bx, by + 0.5);
      g.restore();
    }

    // Clickable golden ↑ Upgrade Badge on player towers ready to promote!
    if (upgradeReady) {
      const bob = Math.sin(this.totalTime * 5 + t.pulsePhase) * 2.4;
      const cost = getTowerUpgradeCost(t.level);
      g.save();
      g.translate(r * 0.9, -r * 0.56 + bob);
      // Soft halo
      g.fillStyle = 'rgba(245, 158, 11, 0.34)';
      g.beginPath();
      g.arc(0, 0, 16, 0, Math.PI * 2);
      g.fill();
      // Badge button
      g.fillStyle = '#f59e0b';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(0, 0, 12.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      // Crisp upward chevron
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.6;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(-4.5, 2.2);
      g.lineTo(0, -3);
      g.lineTo(4.5, 2.2);
      g.stroke();
      // Crisp cost label below badge
      g.font = '800 9.5px "Outfit", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#92400e';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.8;
      g.strokeText(`${cost}`, 0, 18);
      g.fillText(`${cost}`, 0, 18);
      g.restore();
    }

    g.restore();
  }

  private drawFactionEmblem(g: CanvasRenderingContext2D, faction: Faction, x: number, y: number, r: number) {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(15,23,42,0.22)';
    g.lineWidth = 0.8;
    if (faction === 'player') {
      // Shield chevron
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.9, r * 0.7);
      g.lineTo(0, r * 0.25);
      g.lineTo(-r * 0.9, r * 0.7);
      g.closePath();
      g.fill();
    } else if (faction === 'enemyA') {
      // Diamond
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r, 0);
      g.lineTo(0, r);
      g.lineTo(-r, 0);
      g.closePath();
      g.fill();
    } else if (faction === 'enemyB') {
      // Triangle
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.95, r * 0.8);
      g.lineTo(-r * 0.95, r * 0.8);
      g.closePath();
      g.fill();
    } else {
      // Hollow ring
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, r * 0.7, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  private renderProjectiles(g: CanvasRenderingContext2D) {
    for (const pr of this.projectiles) {
      const lx = pr.sx + (pr.tx - pr.sx) * pr.t;
      const ly = pr.sy + (pr.ty - pr.sy) * pr.t;
      const height = Math.sin(pr.t * Math.PI) * pr.arcHeight;

      g.save();
      if (pr.kind === 'tank') {
        const ang = Math.atan2(pr.ty - pr.sy, pr.tx - pr.sx);
        // Subtle ground shadow dot
        g.fillStyle = 'rgba(15, 23, 42, 0.18)';
        g.beginPath();
        g.ellipse(lx, ly + 2, 4.5, 2.2, ang, 0, Math.PI * 2);
        g.fill();

        // Snappy golden tracer shell streak
        g.translate(lx, ly - height);
        g.rotate(ang);
        g.fillStyle = '#f59e0b';
        this.roundRect(g, -9, -2.6, 13, 5.2, 2.6);
        g.fill();
        g.fillStyle = '#fef9c3';
        this.roundRect(g, -3, -1.6, 7.5, 3.2, 1.6);
        g.fill();
      } else {
        // Ground target shadow reticle
        g.fillStyle = 'rgba(15, 23, 42, 0.2)';
        g.beginPath();
        g.ellipse(lx, ly, 6 - pr.t * 1.5, 3.5, 0, 0, Math.PI * 2);
        g.fill();

        // Shell body elevated in arc
        g.fillStyle = '#1e293b';
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(lx, ly - height, 5.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.restore();
    }
  }

  private renderParticles(g: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      if (!p.active) continue;
      g.save();
      g.globalAlpha = Math.max(0, p.alpha);
      g.translate(p.x, p.y);
      g.rotate(p.rot);

      if (p.shape === 'ring') {
        const progress = p.life / p.maxLife;
        g.strokeStyle = p.color;
        g.lineWidth = 3.5 * (1 - progress);
        g.beginPath();
        g.arc(0, 0, p.size * (0.35 + progress * 0.75), 0, Math.PI * 2);
        g.stroke();
      } else if (p.shape === 'triangle') {
        g.fillStyle = p.color;
        g.beginPath();
        g.moveTo(p.size, 0);
        g.lineTo(-p.size * 0.7, -p.size * 0.7);
        g.lineTo(-p.size * 0.7, p.size * 0.7);
        g.closePath();
        g.fill();
      } else if (p.shape === 'spark') {
        g.fillStyle = p.color;
        this.roundRect(g, -p.size, -1.6, p.size * 2, 3.2, 1.5);
        g.fill();
      } else {
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
  }

  private renderPops(g: CanvasRenderingContext2D) {
    for (const pop of this.pops) {
      if (!pop.active) continue;
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      g.save();
      g.globalAlpha = alpha;
      g.translate(pop.x, pop.y);
      if (this.portraitRotated) {
        g.rotate(Math.PI / 2);
      }
      g.font = `800 ${Math.round(19 * pop.scale)}px "Outfit", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.strokeStyle = 'rgba(255,255,255,0.96)';
      g.lineWidth = 4.5;
      g.strokeText(pop.text, 0, 0);
      g.fillStyle = pop.color;
      g.fillText(pop.text, 0, 0);
      g.restore();
    }
  }

  private renderSliceTrail(g: CanvasRenderingContext2D) {
    if (this.sliceTrail.length < 2) return;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 1; i < this.sliceTrail.length; i++) {
      const a = this.sliceTrail[i - 1];
      const b = this.sliceTrail[i];
      const alpha = Math.min(1, b.life / 0.25);
      g.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.9})`;
      g.lineWidth = 5 * alpha;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();

      g.strokeStyle = `rgba(245, 158, 11, ${alpha * 0.85})`;
      g.lineWidth = 2.4 * alpha;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.restore();
  }

  // --- Geometry helpers ---

  private getTower(id: string): Tower | undefined {
    return this.towers.find((t) => t.id === id);
  }

  private getNode(id: string): ResourceNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  private getEndpoint(id: string, kind?: 'tower' | 'node'): LaneEndpoint | undefined {
    if (kind === 'node') {
      const n = this.getNode(id);
      return n ? { id: n.id, x: n.x, y: n.y, radius: n.radius, kind: 'node' } : undefined;
    }
    const t = this.getTower(id);
    if (t) return { id: t.id, x: t.x, y: t.y, radius: t.radius, kind: 'tower' };
    if (!kind) {
      const n = this.getNode(id);
      if (n) return { id: n.id, x: n.x, y: n.y, radius: n.radius, kind: 'node' };
    }
    return undefined;
  }

  private findTowerAt(x: number, y: number, extraPad = 0): Tower | null {
    for (let i = this.towers.length - 1; i >= 0; i--) {
      const t = this.towers[i];
      if (Math.hypot(x - t.x, y - t.y) <= t.radius + extraPad) {
        return t;
      }
    }
    return null;
  }

  private findNodeAt(x: number, y: number, extraPad = 0): ResourceNode | null {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const n = this.nodes[i];
      if (n.charges <= 0) continue;
      if (Math.hypot(x - n.x, y - n.y) <= n.radius + extraPad) {
        return n;
      }
    }
    return null;
  }

  private findTargetAt(x: number, y: number, extraPad = 0): LaneEndpoint | null {
    const t = this.findTowerAt(x, y, extraPad);
    if (t) return { id: t.id, x: t.x, y: t.y, radius: t.radius, kind: 'tower' };
    const n = this.findNodeAt(x, y, extraPad);
    if (n) return { id: n.id, x: n.x, y: n.y, radius: n.radius, kind: 'node' };
    return null;
  }

  private findClosestEnemyUnit(tower: Tower, maxRange: number): Unit | null {
    return this.findClosestEnemyFromPoint(tower.x, tower.y, tower.faction, maxRange);
  }

  private findClosestEnemyFromPoint(
    x: number,
    y: number,
    faction: Faction,
    maxRange: number
  ): Unit | null {
    let best: Unit | null = null;
    let bestD = maxRange;
    for (const u of this.units) {
      if (u.faction === faction || u.hp <= 0) continue;
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  private evalLanePoint(
    from: { x: number; y: number },
    to: { x: number; y: number },
    curveOffset: number,
    t: number
  ) {
    const mx = (from.x + to.x) * 0.5;
    const my = (from.y + to.y) * 0.5;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const cx = mx + (-dy / len) * curveOffset;
    const cy = my + (dx / len) * curveOffset;

    const inv = 1 - t;
    return {
      x: inv * inv * from.x + 2 * inv * t * cx + t * t * to.x,
      y: inv * inv * from.y + 2 * inv * t * cy + t * t * to.y,
    };
  }

  private approxLaneLength(
    from: { x: number; y: number },
    to: { x: number; y: number },
    curveOffset: number
  ): number {
    const base = Math.hypot(to.x - from.x, to.y - from.y);
    return base + Math.abs(curveOffset) * 0.6;
  }

  private segmentsIntersect(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number
  ): boolean {
    const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
      (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (
      ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
      ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
    );
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private drawOctagon(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }

  private drawGearSilhouette(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerR: number,
    teeth: number,
    rot: number
  ) {
    const innerR = outerR - 6.5;
    const step = (Math.PI * 2) / teeth;
    g.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = rot + i * step;
      const a1 = a0 + step * 0.22;
      const a2 = a0 + step * 0.34;
      const a3 = a0 + step * 0.62;
      const a4 = a0 + step * 0.74;
      if (i === 0) g.moveTo(cx + Math.cos(a0) * innerR, cy + Math.sin(a0) * innerR);
      else g.lineTo(cx + Math.cos(a0) * innerR, cy + Math.sin(a0) * innerR);
      g.lineTo(cx + Math.cos(a1) * innerR, cy + Math.sin(a1) * innerR);
      g.lineTo(cx + Math.cos(a2) * outerR, cy + Math.sin(a2) * outerR);
      g.lineTo(cx + Math.cos(a3) * outerR, cy + Math.sin(a3) * outerR);
      g.lineTo(cx + Math.cos(a4) * innerR, cy + Math.sin(a4) * innerR);
    }
    g.closePath();
  }

  private roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  // --- HUD Snapshot ---

  private emitSnapshot() {
    let playerTowers = 0;
    let enemyTowers = 0;
    let neutralTowers = 0;
    let playerTroops = 0;
    let enemyATroops = 0;
    let enemyBTroops = 0;
    let upgradeableCount = 0;

    for (const t of this.towers) {
      if (t.faction === 'player') {
        playerTowers++;
        playerTroops += Math.floor(t.troops);
        if (this.canUpgradeTower(t)) upgradeableCount++;
      } else if (t.faction === 'enemyA') {
        enemyTowers++;
        enemyATroops += Math.floor(t.troops);
      } else if (t.faction === 'enemyB') {
        enemyTowers++;
        enemyBTroops += Math.floor(t.troops);
      } else {
        neutralTowers++;
      }
    }
    for (const u of this.units) {
      if (u.faction === 'player') playerTroops += u.cost;
      else if (u.faction === 'enemyA') enemyATroops += u.cost;
      else if (u.faction === 'enemyB') enemyBTroops += u.cost;
    }

    const totalPower = Math.max(1, playerTroops + enemyATroops + enemyBTroops);
    const sel = this.selectedTowerId ? this.getTower(this.selectedTowerId) : null;
    const selPlayer = sel && sel.faction === 'player' ? sel : null;

    this.onSnapshot({
      mode: this.mode,
      levelId: this.currentLevel.id || this.activeLevelId,
      levelName: this.currentLevel.name,
      levelSubtitle: this.currentLevel.subtitle,
      totalLevels: LEVELS.length,
      elapsedTime: this.elapsedTime,
      parTime: this.currentLevel.parTime,
      playerTowers,
      enemyTowers,
      neutralTowers,
      totalTowers: this.towers.length,
      playerTroops,
      enemyATroops,
      enemyBTroops,
      playerShare: playerTroops / totalPower,
      enemyAShare: enemyATroops / totalPower,
      enemyBShare: enemyBTroops / totalPower,
      gold: this.save.gold,
      lastRewardGold: this.lastRewardGold,
      lastStars: this.lastStars,
      upgrades: { ...this.save.upgrades },
      unlockedLevel: this.save.unlockedLevel,
      starsByLevel: { ...this.save.starsByLevel },
      bestTimeByLevel: { ...this.save.bestTimeByLevel },
      muted: this.save.muted,
      language: this.save.language,
      upgradeableCount,
      selectedTowerId: selPlayer?.id ?? null,
      selectedTowerCanUpgrade: selPlayer ? this.canUpgradeTower(selPlayer) : false,
      selectedTowerCost: selPlayer ? getTowerUpgradeCost(selPlayer.level) : 0,
      selectedTowerLevel: selPlayer?.level ?? 0,
      selectedTowerType: selPlayer?.type ?? null,
      capturesCount: this.capturesCount,
      lossesCount: this.lossesCount,
    });
  }
}
