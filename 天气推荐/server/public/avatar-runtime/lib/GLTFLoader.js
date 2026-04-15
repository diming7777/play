(function () {
  if (!window.THREE) return;
  if (window.THREE.GLTFLoader) return;
  // Legacy non-module loader is intentionally omitted.
  // Runtime will fallback to GLTFLoader.mjs in module mode.
  console.warn('[avatar-runtime] Legacy GLTFLoader.js is not bundled, fallback to module loader.');
})();
