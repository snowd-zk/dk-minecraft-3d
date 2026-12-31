import type { PlayerState } from '../core/contracts';

// Shared by the animated model and the camera's torso sight line.
export function pivotHeight(p: PlayerState) {
  return p.isGliding ? 0.46 : p.isSneaking ? 0.71 : 0.92;
}
