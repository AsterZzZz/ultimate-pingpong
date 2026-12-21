import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import {
  AdaptiveDprGovernor,
  capPresetToDevice,
  getEffectiveDpr,
  getInitialDpr,
  getQualityPreset,
} from '../render/performance';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

function readDevicePixelRatio(): number {
  return typeof window !== 'undefined' && window.devicePixelRatio
    ? window.devicePixelRatio
    : 1;
}

/**
 * Adaptive DPR controller (`TASK-013`). Owns the renderer pixel ratio inside
 * the Canvas once mounted:
 * - starts at the device DPR clamped to the quality preset range,
 * - samples frame time and raises/lowers DPR to hold the 60 FPS target,
 * - scales DPR down while an impact sequence is active so the fullscreen
 *   impact frame + post FX render at a reduced resolution, restoring the
 *   adapted DPR when the sequence ends.
 *
 * Frame sampling is allocation-free and only calls `setDpr` when the ratio
 * actually changes.
 */
export function AdaptiveDpr({ director }: { director: ImpactDirector }) {
  const quality = useUiStore((state) => state.quality);
  const preset = getQualityPreset(quality);
  const setDpr = useThree((state) => state.setDpr);

  const governorRef = useRef<AdaptiveDprGovernor | null>(null);
  const baseDprRef = useRef(preset.dprMin);
  const appliedDprRef = useRef(0);
  const impactScaledRef = useRef(false);

  useEffect(() => {
    let deviceDpr = 0;

    const seedForDevice = () => {
      deviceDpr = readDevicePixelRatio();
      const devicePreset = capPresetToDevice(preset, deviceDpr);
      const initial = getInitialDpr(devicePreset, deviceDpr);
      governorRef.current = new AdaptiveDprGovernor(devicePreset, initial);
      baseDprRef.current = initial;
      impactScaledRef.current = false;
      if (appliedDprRef.current !== initial) {
        appliedDprRef.current = initial;
        setDpr(initial);
      }
    };
    seedForDevice();

    // TASK-015: moving the window to another display or changing browser zoom
    // fires resize with a new devicePixelRatio; reseed so DPR bounds follow it.
    const handleResize = () => {
      if (readDevicePixelRatio() !== deviceDpr) {
        seedForDevice();
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [preset, setDpr]);

  useFrame((_, delta) => {
    const governor = governorRef.current;
    if (!governor) {
      return;
    }

    const impactScaled =
      director.active && preset.impactResolutionScale < 1;
    if (impactScaled !== impactScaledRef.current) {
      impactScaledRef.current = impactScaled;
      const next = getEffectiveDpr(baseDprRef.current, preset, impactScaled);
      if (next !== appliedDprRef.current) {
        appliedDprRef.current = next;
        setDpr(next);
      }
    }

    if (impactScaled || !preset.adaptiveDpr) {
      return;
    }

    const nextBase = governor.sample(delta * 1000);
    if (nextBase === null) {
      return;
    }
    baseDprRef.current = nextBase;
    const next = getEffectiveDpr(nextBase, preset, false);
    if (next !== appliedDprRef.current) {
      appliedDprRef.current = next;
      setDpr(next);
    }
  });

  return null;
}
