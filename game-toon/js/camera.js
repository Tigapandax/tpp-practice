// Rearguard — over-shoulder third-person camera.
// The pose is computed in the step (RGState.cameraPose: arithmetic pull-in
// against the yard AABBs, smoothed inside the fold). This file only copies
// state.cam onto the THREE camera and eases the FOV toward the state's
// target (70 hip / 52 ADS). No raycast here, no mesh state.
(function () {
  function create(camera) {
    return {
      apply: function (state) {
        var c = state.cam;
        camera.position.set(c.x, c.y, c.z);
        camera.lookAt(c.lookX, c.lookY, c.lookZ);
        var targetFov = c.fov;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * 0.18;
          camera.updateProjectionMatrix();
        }
      }
    };
  }

  window.RGThirdPersonCamera = { create: create };
})();
