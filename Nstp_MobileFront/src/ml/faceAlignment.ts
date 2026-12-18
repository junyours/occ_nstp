// src/ml/faceAlignment.ts

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Landmarks {
  leftEye?: { x: number; y: number };
  rightEye?: { x: number; y: number };
  noseBase?: { x: number; y: number };
  mouthLeft?: { x: number; y: number };
  mouthRight?: { x: number; y: number };
}

const MODEL_INPUT_SIZE = 112;

export function padBoundingBox(
  box: BoundingBox,
  frameWidth: number,
  frameHeight: number,
  paddingRatio = 0.2,
): BoundingBox {
  const padX = box.width * paddingRatio;
  const padY = box.height * paddingRatio;

  const x = Math.max(0, box.x - padX / 2);
  const y = Math.max(0, box.y - padY / 2);
  const width = Math.min(frameWidth - x, box.width + padX);
  const height = Math.min(frameHeight - y, box.height + padY);

  return { x, y, width, height };
}

export function getCropRegion(
  box: BoundingBox,
  frameWidth: number,
  frameHeight: number,
): { x: number; y: number; size: number; targetSize: number } {
  const padded = padBoundingBox(box, frameWidth, frameHeight);

  const side = Math.max(padded.width, padded.height);
  const cx = padded.x + padded.width / 2;
  const cy = padded.y + padded.height / 2;

  let x = cx - side / 2;
  let y = cy - side / 2;

  x = Math.max(0, Math.min(x, frameWidth - side));
  y = Math.max(0, Math.min(y, frameHeight - side));

  return { x, y, size: side, targetSize: MODEL_INPUT_SIZE };
}

export function computeEyeLevelAngle(landmarks: Landmarks): number {
  if (!landmarks.leftEye || !landmarks.rightEye) return 0;
  const dy = landmarks.rightEye.y - landmarks.leftEye.y;
  const dx = landmarks.rightEye.x - landmarks.leftEye.x;
  return Math.atan2(dy, dx) * (180 / Math.PI);
}