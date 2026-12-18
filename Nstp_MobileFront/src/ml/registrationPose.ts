import type {FacePose} from '../types/face';

// The detector and JS hold must agree about which current frame can be captured.
export const REGISTRATION_OBSERVATION_MAX_GAP_MS = 1500;
export const REGISTRATION_WOBBLE_MS = 500;
export const REGISTRATION_ANALYSIS_MS = 150;

export function registrationPoseMatches(yaw: number, target: FacePose | null, holding = false): boolean {
  'worklet';
  if (!Number.isFinite(yaw)) return false;
  if (target === 'front') return Math.abs(yaw) <= 15;
  // A small, distinct side turn preserves more visible facial detail than a full profile.
  // After entering, tolerate small angle jitter without accepting a frontal/opposite pose.
  const turn = target === 'left' ? yaw : target === 'right' ? -yaw : NaN;
  return turn >= (holding ? 16 : 18) && turn <= (holding ? 55 : 50);
}
