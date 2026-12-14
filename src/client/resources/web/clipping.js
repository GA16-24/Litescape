export function updateNear(camera, distance) {
  const fitted = camera.far / 10000;
  const near = Math.max(0.05, Math.min(fitted, (distance - 1) / 4));
  if (near === camera.near) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}
