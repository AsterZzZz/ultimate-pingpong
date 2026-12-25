import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { DoubleSide, ShaderMaterial } from 'three';
import type { Group, Mesh } from 'three';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import type { Side } from '../game/types';
import { RACKET_BAR } from './racketHealthBarStyle';
import {
  approachRacketBarFill,
  createRacketBarFollowState,
  createRacketBarSloshState,
  decayRacketBarTimer,
  getLowHpCrackIntensity,
  getRacketBarDetail,
  getRacketBarFill,
  getRacketBarPhase,
  getRacketHealthBarOffsetZ,
  isRacketBarVisible,
  kickRacketBarSlosh,
  snapRacketBarFollow,
  updateRacketBarFollow,
  updateRacketBarSlosh,
} from './racketHealthBarStyle';
import { getSmashChargeRatio, getSmashLunge, getSmashPullback } from './racketPose';

const BAR_SIDES: readonly Side[] = ['player', 'rival'];

const RACKET_HEALTH_BAR_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Procedural blood-vial shader (normal blending, all channels <= 1.0 so it
 * stays below the 1.05 selective-bloom cut). Draws ink silhouette, dark glass,
 * crimson liquid with a sloshing meniscus, bubbles, glass sheen, four HP ticks,
 * low-HP cracks/pulse, heal ripple glint, damage jolt and a shard shatter.
 */
const RACKET_HEALTH_BAR_FRAGMENT_SHADER = /* glsl */ `
uniform float uFill;
uniform float uTilt;
uniform float uWave;
uniform float uImpulse;
uniform float uTime;
uniform float uMotion;
uniform float uCracks;
uniform float uPulse;
uniform float uHeal;
uniform float uDamage;
uniform float uShatter;
uniform float uRefill;
uniform float uDetail;
uniform float uPhase;
varying vec2 vUv;

const float ASPECT = 0.341;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

vec4 over(vec4 dst, vec4 src) {
  float a = src.a + dst.a * (1.0 - src.a);
  vec3 rgb = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / max(a, 0.0001);
  return vec4(rgb, a);
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * ASPECT, vUv.y - 0.5);

  // Shatter: sample the vial through a grid of triangular shards flying
  // outward, with widening gaps and a late fade-out.
  float shardAlpha = 1.0;
  if (uShatter > 0.001) {
    vec2 grid = vec2(4.0, 6.0);
    vec2 normUv = vec2(p.x / ASPECT + 0.5, p.y + 0.5);
    vec2 cellUv = normUv * grid;
    vec2 cell = floor(cellUv);
    vec2 local = fract(cellUv);
    float h = hash21(cell + 3.7);
    vec2 centerNorm = (cell + 0.5) / grid;
    vec2 centerP = vec2((centerNorm.x - 0.5) * ASPECT, centerNorm.y - 0.5);
    vec2 dir = normalize(p - centerP + vec2(0.0001, 0.0001));
    float travel = uShatter * (0.03 + h * 0.075);
    p -= dir * travel;
    float gap = 0.015 + uShatter * 0.11;
    float edgeX = smoothstep(0.0, gap, min(local.x, 1.0 - local.x));
    float edgeY = smoothstep(0.0, gap, min(local.y, 1.0 - local.y));
    float splitDist = (h < 0.5)
      ? abs(local.x + local.y - 1.0) * 0.7071
      : abs(local.x - local.y) * 0.7071;
    float edgeD = smoothstep(0.0, gap, splitDist);
    shardAlpha = edgeX * edgeY * edgeD * (1.0 - smoothstep(0.68, 1.0, uShatter));
  }

  // Vial silhouette shapes (p.y spans -0.5..0.5, p.x spans -0.1705..0.1705).
  vec2 bodyCenter = vec2(0.0, -0.075);
  vec2 bodyHalf = vec2(0.104, 0.345);
  float bodySdf = sdRoundBox(p - bodyCenter, bodyHalf, 0.045);
  float bodyMask = 1.0 - smoothstep(-0.004, 0.004, bodySdf);
  float innerMask = 1.0 - smoothstep(-0.004, 0.004, bodySdf + 0.018);

  float inkBody = 1.0 - smoothstep(
    -0.004,
    0.004,
    sdRoundBox(p - bodyCenter, bodyHalf + vec2(0.016, 0.014), 0.055)
  );

  vec2 capCenter = vec2(0.0, 0.345);
  float capSdf = sdRoundBox(p - capCenter, vec2(0.056, 0.046), 0.010);
  float capMask = 1.0 - smoothstep(-0.004, 0.004, capSdf);
  float capInk = 1.0 - smoothstep(
    -0.004,
    0.004,
    sdRoundBox(p - capCenter, vec2(0.070, 0.058), 0.016)
  );

  vec2 collarCenter = vec2(0.0, 0.292);
  float collarSdf = sdRoundBox(p - collarCenter, vec2(0.072, 0.020), 0.008);
  float collarMask = 1.0 - smoothstep(-0.004, 0.004, collarSdf);
  float collarInk = 1.0 - smoothstep(
    -0.004,
    0.004,
    sdRoundBox(p - collarCenter, vec2(0.084, 0.028), 0.012)
  );

  float silhouette = max(max(inkBody, capInk), collarInk);
  vec4 col = vec4(0.0);

  // Ink backing / outline (reads over bright day sky, grass and night).
  col = over(col, vec4(vec3(0.025, 0.035, 0.07), silhouette * 0.95));

  // Dark glass body with vertical falloff and a lighter camera-left edge.
  vec3 glassColor = mix(
    vec3(0.03, 0.048, 0.09),
    vec3(0.095, 0.135, 0.21),
    smoothstep(-0.42, 0.27, p.y)
  );
  glassColor += vec3(0.045, 0.06, 0.095) * (1.0 - smoothstep(-0.09, 0.04, p.x));
  col = over(col, vec4(glassColor, bodyMask * 0.94));

  // Liquid fill.
  float fillClamped = clamp(uFill, 0.0, 1.0);
  float liquidBottom = -0.392;
  float liquidTop = 0.244;
  float fillY = mix(liquidBottom, liquidTop, fillClamped);
  float liquidHeight = max(fillY - liquidBottom, 0.055);
  float surfaceWave =
    sin(p.x * 46.0 + uTime * 4.6 + uPhase) *
    (0.010 + abs(uWave) * 0.055) *
    uMotion;
  float surfaceTilt = (p.x / 0.104) * uTilt * 0.085;
  float impactWave =
    sin(p.x * 30.0 + uTime * 28.0 + uPhase) * uImpulse * 0.045 * uMotion;
  float damageJolt =
    sin(p.x * 64.0 + uTime * 44.0) * uDamage * 0.018 * uMotion;
  float surfaceY = fillY + surfaceWave + surfaceTilt + impactWave + damageJolt;
  float belowSurface = 1.0 - smoothstep(surfaceY - 0.004, surfaceY + 0.004, p.y);
  float liquidPresent = step(0.001, fillClamped);
  float liquidMask = innerMask * belowSurface * liquidPresent;

  float depth = clamp((surfaceY - p.y) / 0.64, 0.0, 1.0);
  vec3 liquidColor = mix(
    vec3(0.86, 0.15, 0.19),
    vec3(0.40, 0.03, 0.07),
    depth
  );
  liquidColor += vec3(0.11, 0.0, 0.02) * (1.0 - smoothstep(-0.06, 0.02, p.x));
  liquidColor += vec3(0.11, 0.045, 0.02) * uDamage;
  col = over(col, vec4(liquidColor, liquidMask * 0.96));

  // Bubbles (low quality renders two, high renders five).
  int bubbleCount = uDetail > 0.5 ? 5 : 2;
  float bubbleMask = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i < bubbleCount) {
      float fi = float(i);
      float speed = 0.12 + fi * 0.035;
      float cycle = fract(uTime * speed + fi * 0.271 + uPhase * 0.17);
      float bx =
        (hash21(vec2(fi, 4.2 + uPhase)) - 0.5) * 0.125 +
        sin(uTime * 1.7 + fi * 2.1) * 0.008 * uMotion;
      float by = liquidBottom + 0.03 + cycle * max(liquidHeight - 0.05, 0.02);
      float radius = 0.006 + fi * 0.0014;
      float d = length(p - vec2(bx, by));
      float bubble = 1.0 - smoothstep(radius * 0.45, radius, d);
      bubble *= step(by, surfaceY - 0.012);
      bubbleMask = max(bubbleMask, bubble);
    }
  }
  col = over(col, vec4(vec3(0.96, 0.68, 0.68), bubbleMask * liquidMask * 0.55));

  // Bright meniscus line on the liquid surface.
  float meniscus =
    innerMask *
    (1.0 - smoothstep(0.0, 0.012, abs(p.y - surfaceY))) *
    liquidPresent;
  col = over(col, vec4(vec3(0.98, 0.70, 0.66), meniscus * 0.9));

  // Glass sheen (left strip + thin right reflection).
  float leftSheenX = 1.0 - smoothstep(0.0, 0.022, abs(p.x + 0.068));
  float leftSheenY =
    smoothstep(-0.36, -0.26, p.y) * (1.0 - smoothstep(0.16, 0.24, p.y));
  float rightSheen =
    (1.0 - smoothstep(0.0, 0.012, abs(p.x - 0.086))) *
    smoothstep(-0.36, -0.30, p.y) *
    (1.0 - smoothstep(0.02, 0.20, p.y));
  float sheen = (leftSheenX * leftSheenY * 0.65 + rightSheen * 0.35) * innerMask;
  col = over(col, vec4(vec3(0.76, 0.86, 1.0), sheen * 0.24));

  // Four HP tick marks (25 / 50 / 75 / 100) with a dark backing stroke.
  float tickMask = 0.0;
  float tickInk = 0.0;
  for (int i = 1; i <= 4; i++) {
    float fi = float(i);
    float ty = mix(liquidBottom, liquidTop, fi * 0.25);
    float tickLength = (i == 4) ? 0.042 : 0.030;
    float xStart = 0.094 - tickLength;
    float xOk = step(xStart, p.x) * step(p.x, 0.094);
    float line = xOk * (1.0 - smoothstep(0.0035, 0.006, abs(p.y - ty)));
    float xShadow = step(xStart - 0.005, p.x) * step(p.x, 0.097);
    float shadow =
      xShadow * (1.0 - smoothstep(0.006, 0.010, abs(p.y - ty)));
    tickMask = max(tickMask, line);
    tickInk = max(tickInk, shadow);
  }
  col = over(col, vec4(vec3(0.03, 0.04, 0.07), tickInk * innerMask * 0.62));
  col = over(col, vec4(vec3(0.95, 0.88, 0.66), tickMask * innerMask * 0.92));

  // Heal transition: a rising gold-white ripple + surface glint.
  float healProgress = 1.0 - clamp(uHeal, 0.0, 1.0);
  float rippleY = mix(liquidBottom + 0.02, liquidTop, healProgress);
  float rippleLine =
    1.0 - smoothstep(0.0, 0.024, abs(p.y - rippleY + p.x * 0.14));
  float ripple2 =
    1.0 - smoothstep(0.0, 0.015, abs(p.y - rippleY + 0.055 + p.x * 0.14));
  float healFade = smoothstep(0.0, 0.08, uHeal);
  float healMask =
    (rippleLine * 0.75 + ripple2 * 0.35) * innerMask * healFade;
  col = over(col, vec4(vec3(0.98, 0.88, 0.55), healMask * 0.72));
  float glint =
    (1.0 - smoothstep(0.0, 0.05, abs(p.x - 0.03))) *
    (1.0 - smoothstep(0.0, 0.06, abs(p.y - fillY - 0.02))) *
    innerMask *
    uHeal;
  col = over(col, vec4(vec3(0.99, 0.92, 0.72), glint * 0.55));

  // Damage cue: quick crimson rim flash.
  float damageRim = bodyMask * (1.0 - innerMask) * uDamage * 0.55;
  col = over(col, vec4(vec3(0.95, 0.35, 0.28), damageRim));

  // Low-HP hairline cracks over the glass (pulse gently at <= 30 HP).
  float crackHighlight = 0.0;
  float crackInk = 0.0;
  if (uCracks > 0.001) {
    vec2 o = vec2(0.035, -0.01);
    float c = 1.0e4;
    c = min(c, sdSegment(p, o, vec2(0.078, 0.10)));
    c = min(c, sdSegment(p, o, vec2(0.088, 0.02)));
    c = min(c, sdSegment(p, o, vec2(0.06, 0.17)));
    c = min(c, sdSegment(p, o, vec2(0.07, -0.08)));
    c = min(c, sdSegment(p, o, vec2(-0.02, 0.19)));
    c = min(c, sdSegment(p, o, vec2(-0.07, -0.17)));
    c = min(c, sdSegment(p, vec2(0.0, 0.12), vec2(0.03, 0.21)));
    c = min(c, sdSegment(p, vec2(0.02, 0.11), vec2(0.085, 0.145)));
    c = min(c, sdSegment(p, vec2(-0.04, -0.23), vec2(-0.085, -0.10)));
    c = min(c, sdSegment(p, vec2(-0.04, -0.23), vec2(0.005, -0.34)));
    float crackWidth = mix(0.0055, 0.0038, clamp(uDetail, 0.0, 1.0));
    float crackShape = 1.0 - smoothstep(0.0, crackWidth, c);
    float pulse = 0.72 + 0.28 * uPulse;
    crackHighlight = crackShape * innerMask * uCracks * pulse;
    crackInk =
      (1.0 - smoothstep(0.0, crackWidth + 0.003, c + 0.0022)) *
      innerMask *
      uCracks *
      (0.55 + 0.25 * uPulse);
  }
  col = over(col, vec4(vec3(0.03, 0.04, 0.07), crackInk * 0.7));
  col = over(col, vec4(vec3(0.80, 0.90, 0.97), crackHighlight * 0.8));

  // Gold collar + wood cap with gold band (matches table trim).
  vec3 collarColor = mix(
    vec3(0.62, 0.46, 0.14),
    vec3(0.93, 0.78, 0.34),
    1.0 - smoothstep(-0.012, 0.010, p.y - 0.292)
  );
  col = over(col, vec4(collarColor, collarMask));

  float grain = 0.5 + 0.5 * sin(p.y * 130.0 + p.x * 28.0 + uPhase);
  vec3 woodColor = mix(
    vec3(0.25, 0.14, 0.075),
    vec3(0.47, 0.28, 0.14),
    grain * 0.55 + 0.25
  );
  woodColor += vec3(0.12, 0.07, 0.03) * (1.0 - smoothstep(-0.05, 0.0, p.x - 0.02));
  col = over(col, vec4(woodColor, capMask));

  float capBand =
    capMask * (1.0 - smoothstep(0.010, 0.015, abs(p.y - 0.314)));
  col = over(col, vec4(vec3(0.86, 0.69, 0.25), capBand));
  float capBandHi =
    capMask *
    (1.0 - smoothstep(0.002, 0.005, abs(p.y - 0.319))) *
    (1.0 - smoothstep(0.0, 0.05, abs(p.x + 0.02)));
  col = over(col, vec4(vec3(0.98, 0.88, 0.52), capBandHi * 0.75));
  float capHi =
    capMask *
    (1.0 - smoothstep(0.0, 0.018, abs(p.x + 0.028))) *
    smoothstep(0.36, 0.39, p.y);
  col = over(col, vec4(vec3(0.68, 0.46, 0.28), capHi * 0.45));

  // Refill cue: a brief bright sweep as the fresh vial fills.
  if (uRefill > 0.001) {
    float sweepY = mix(0.44, -0.44, 1.0 - uRefill);
    float sweep =
      (1.0 - smoothstep(0.0, 0.05, abs(p.y - sweepY))) *
      bodyMask *
      uRefill;
    col = over(col, vec4(vec3(0.96, 0.86, 0.58), sweep * 0.35));
  }

  col.a *= shardAlpha;
  if (col.a <= 0.004) {
    discard;
  }
  gl_FragColor = vec4(col.rgb, col.a);
}
`;

interface BarRuntime {
  matchId: number;
  visible: boolean;
  follow: ReturnType<typeof createRacketBarFollowState>;
  slosh: ReturnType<typeof createRacketBarSloshState>;
  shownFill: number;
  heal: number;
  damage: number;
  shatter: number;
  refill: number;
  lastHealSeq: number;
  lastDamageSeq: number;
  lastBreakSeq: number;
  lastResetSeq: number;
  phase: number;
}

function createRuntime(): BarRuntime {
  return {
    matchId: -1,
    visible: false,
    follow: createRacketBarFollowState(),
    slosh: createRacketBarSloshState(),
    shownFill: 1,
    heal: 0,
    damage: 0,
    shatter: 0,
    refill: 0,
    lastHealSeq: -1,
    lastDamageSeq: -1,
    lastBreakSeq: -1,
    lastResetSeq: -1,
    phase: 0,
  };
}

function createRacketHealthBarMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: RACKET_HEALTH_BAR_VERTEX_SHADER,
    fragmentShader: RACKET_HEALTH_BAR_FRAGMENT_SHADER,
    uniforms: {
      uFill: { value: 1 },
      uTilt: { value: 0 },
      uWave: { value: 0 },
      uImpulse: { value: 0 },
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uCracks: { value: 0 },
      uPulse: { value: 0 },
      uHeal: { value: 0 },
      uDamage: { value: 0 },
      uShatter: { value: 0 },
      uRefill: { value: 0 },
      uDetail: { value: 1 },
      uPhase: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
}

function RacketHealthBarVial({
  side,
  session,
}: {
  side: Side;
  session: MatchViewSession;
}) {
  const sessionRef = useRef(session);
  const groupRef = useRef<Group>(null);
  const meshRef = useRef<Mesh>(null);
  const runtimeRef = useRef<BarRuntime | null>(null);
  const quality = useUiStore((state) => state.quality);
  const detail = getRacketBarDetail(quality);
  const reducedMotion = useEffectiveReducedMotion();

  const material = useMemo(() => createRacketHealthBarMaterial(), []);
  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );

  useFrame((frameState, delta) => {
    const group = groupRef.current;
    const mesh = meshRef.current;
    if (!group || !mesh) {
      return;
    }
    if (!runtimeRef.current) {
      runtimeRef.current = createRuntime();
    }
    const runtime = runtimeRef.current;
    const store = useUiStore.getState();
    const state = sessionRef.current.engine.state;
    if (
      !isRacketBarVisible(
        store.screen === 'match' ? 'match' : 'menu',
        state.phase,
        store.debugFly,
      )
    ) {
      group.visible = false;
      runtime.visible = false;
      return;
    }

    const matchChanged = runtime.matchId !== store.matchId;
    const justShown = !runtime.visible;
    runtime.matchId = store.matchId;
    runtime.visible = true;

    const sessionState = sessionRef.current;
    const racket = side === 'player' ? sessionState.player.racket : sessionState.rival.racket;
    const elapsed = frameState.clock.getElapsedTime();
    const sideBobPhase = side === 'player' ? 0 : Math.PI;
    const sideBobSpeed = side === 'player' ? 2.3 : 2.1;
    const bob =
      racket.swing === 'idle' ? Math.sin(elapsed * sideBobSpeed + sideBobPhase) * 0.02 : 0;
    const chargeRatio = side === 'player' ? getSmashChargeRatio(racket) : 0;
    const pullback = side === 'player' ? getSmashPullback(racket) : 0;
    const lunge = side === 'player' ? getSmashLunge(racket) : 0;
    const targetX = racket.pos.x;
    const targetY =
      racket.pos.y + bob + (side === 'player' ? chargeRatio * 0.04 : 0) + RACKET_BAR.offsetY;
    const targetZ =
      racket.pos.z + getRacketHealthBarOffsetZ(side) + pullback - lunge;

    const hp = side === 'player' ? store.playerHp : store.rivalHp;
    const fx = side === 'player' ? store.playerHpFx : store.rivalHpFx;

    if (matchChanged || justShown) {
      snapRacketBarFollow(runtime.follow, targetX, targetY, targetZ);
      if (matchChanged) {
        runtime.slosh = createRacketBarSloshState();
        runtime.shownFill = getRacketBarFill(hp);
        runtime.heal = 0;
        runtime.damage = 0;
        runtime.shatter = 0;
        runtime.refill = 0;
        runtime.phase = getRacketBarPhase(side);
      }
      // Drop cues that happened while hidden / before this match.
      runtime.lastHealSeq = fx.heals;
      runtime.lastDamageSeq = fx.damages;
      runtime.lastBreakSeq = fx.breaks;
      runtime.lastResetSeq = fx.resets;
    }

    const dt = Math.min(Math.max(delta, 0), RACKET_BAR.maxDeltaSeconds);

    if (fx.heals !== runtime.lastHealSeq) {
      runtime.lastHealSeq = fx.heals;
      runtime.heal = 1;
      kickRacketBarSlosh(runtime.slosh, side === 'player' ? -0.32 : 0.32);
    }
    if (fx.damages !== runtime.lastDamageSeq) {
      runtime.lastDamageSeq = fx.damages;
      runtime.damage = 1;
      kickRacketBarSlosh(runtime.slosh, side === 'player' ? -0.6 : 0.6);
    }
    if (fx.breaks !== runtime.lastBreakSeq) {
      runtime.lastBreakSeq = fx.breaks;
      runtime.shatter = 1;
      runtime.damage = Math.max(runtime.damage, 0.8);
      kickRacketBarSlosh(runtime.slosh, side === 'player' ? -1 : 1);
    }
    if (fx.resets !== runtime.lastResetSeq) {
      runtime.lastResetSeq = fx.resets;
      runtime.refill = 1;
      runtime.heal = Math.max(runtime.heal, 0.85);
      kickRacketBarSlosh(runtime.slosh, side === 'player' ? 0.38 : -0.38);
    }

    runtime.heal = decayRacketBarTimer(runtime.heal, dt, RACKET_BAR.healDurationMs);
    runtime.damage = decayRacketBarTimer(runtime.damage, dt, RACKET_BAR.damageDurationMs);
    runtime.shatter = decayRacketBarTimer(runtime.shatter, dt, RACKET_BAR.breakDurationMs);
    runtime.refill = decayRacketBarTimer(runtime.refill, dt, RACKET_BAR.refillDurationMs);

    runtime.shownFill = approachRacketBarFill(
      runtime.shownFill,
      getRacketBarFill(hp),
      dt,
      reducedMotion,
    );
    updateRacketBarFollow(runtime.follow, targetX, targetY, targetZ, dt);
    updateRacketBarSlosh(runtime.slosh, dt, racket.vel.x, reducedMotion);

    const cracks = getLowHpCrackIntensity(hp);
    const pulse =
      cracks > 0 && !reducedMotion ? 0.5 + 0.5 * Math.sin(elapsed * 5.2) : 0;

    // Low-HP pulse + shatter pop + refill pop (all subtle, world units).
    const refillProgress = 1 - runtime.refill;
    const refillPop = runtime.refill > 0 ? Math.sin(refillProgress * Math.PI) * 0.055 : 0;
    const shatterStretch = runtime.shatter > 0 ? (1 - runtime.shatter) * 0.07 : 0;
    const scale =
      1 +
      cracks * (0.018 + 0.022 * pulse) +
      refillPop +
      shatterStretch;
    const damageShake = reducedMotion
      ? 0
      : Math.sin(elapsed * 72) * 0.012 * runtime.damage;

    group.position.set(
      runtime.follow.x + damageShake,
      runtime.follow.y,
      runtime.follow.z,
    );
    group.quaternion.copy(frameState.camera.quaternion);
    group.scale.setScalar(scale);
    group.visible = true;

    const activeMaterial = mesh.material as ShaderMaterial;
    const uniforms = activeMaterial.uniforms;
    uniforms.uFill.value = runtime.shownFill;
    uniforms.uTilt.value = runtime.slosh.tilt;
    uniforms.uWave.value = runtime.slosh.wave;
    uniforms.uImpulse.value = runtime.slosh.impulse;
    uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    uniforms.uMotion.value = reducedMotion ? 0 : 1;
    uniforms.uCracks.value = cracks;
    uniforms.uPulse.value = pulse;
    uniforms.uHeal.value = runtime.heal;
    uniforms.uDamage.value = runtime.damage;
    uniforms.uShatter.value = runtime.shatter;
    uniforms.uRefill.value = runtime.refill;
    uniforms.uDetail.value = detail;
    uniforms.uPhase.value = runtime.phase;
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh ref={meshRef} renderOrder={30} frustumCulled={false} material={material}>
        <planeGeometry args={[RACKET_BAR.width, RACKET_BAR.height]} />
      </mesh>
    </group>
  );
}

/**
 * [B-17] Racket HP liquid bars (`TASK-026`).
 *
 * Two billboarded procedural glass vials track the player and rival rackets,
 * reading HP + event impulses from the event-driven store (never mutating
 * simulation). Fill = HP/100; slosh responds to racket lateral velocity and
 * impacts; heals ripple, damage jolts, low HP cracks/pulses, breaks shatter,
 * and refills rise on a fresh racket. Zero per-frame allocations (shared
 * uniforms/geometry, direct writes), below the bloom threshold, quality-tiered
 * bubbles/crack detail, Reduced Motion calms slosh and freezes bubble time.
 */
export function RacketHealthBar({ session }: { session: MatchViewSession }) {
  return (
    <>
      {BAR_SIDES.map((side) => (
        <RacketHealthBarVial key={side} side={side} session={session} />
      ))}
    </>
  );
}
