type Camera = {
  readonly far: number;
  near: number;
  updateProjectionMatrix(): void;
};

export function updateNear(camera: Camera, distance: number): void {
  const fitted = camera.far / 10000;
  const near = Math.max(0.05, Math.min(fitted, (distance - 1) / 4));
  if (near === camera.near) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}
