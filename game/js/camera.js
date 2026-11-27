// Rearguard — over-shoulder third-person camera.
// Follows behind the character, orbits with the mouse, zooms with the wheel,
// and pulls in when a wall or crate would block the view (raycast from the
// character's head to the desired camera spot). Same lesson as the TPS
// references: multi-ray collision + conservative clipping prevention.
(function () {
  function create(camera) {
    var ray = new THREE.Raycaster();
    var desired = new THREE.Vector3();
    var head = new THREE.Vector3();
    var dir = new THREE.Vector3();
    var lookAt = new THREE.Vector3();
    var curPos = new THREE.Vector3(0, 3, -6);
    var curDist = 5;
    var smooth = 1;

    return {
      // yaw: camera orbit angle (0 = looking along +Z), pitch: elevation of the
      // camera above the character, dist: desired boom length, aiming: tighter.
      update: function (dt, headPos, yaw, pitch, dist, aiming) {
        var targetDist = aiming ? Math.min(dist, 3.2) : dist;
        var fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
        var rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
        var cp = Math.cos(pitch), sp = Math.sin(pitch);

        head.copy(headPos);
        desired.set(
          head.x - fwdX * cp * targetDist + rightX * 0.75,
          head.y + sp * targetDist + 0.35,
          head.z - fwdZ * cp * targetDist + rightZ * 0.75
        );

        // Collision: ray from the head toward the desired spot; pull in on a hit.
        dir.copy(desired).sub(head);
        var fullLen = dir.length();
        var useLen = fullLen;
        if (fullLen > 0.01) {
          dir.normalize();
          ray.set(head, dir);
          ray.far = fullLen;
          var hits = ray.intersectObjects(window.RGWorld.obstacleMeshes, false);
          if (hits.length > 0) useLen = Math.max(1.1, hits[0].distance - 0.35);
        }
        var k = fullLen > 0.01 ? useLen / fullLen : 1;
        desired.set(
          head.x + (desired.x - head.x) * k,
          head.y + (desired.y - head.y) * k,
          head.z + (desired.z - head.z) * k
        );
        if (desired.y < 0.55) desired.y = 0.55;

        // Smooth follow; snap on the first frame (stage mode sets smooth=1).
        if (smooth < 1) {
          smooth = Math.min(1, smooth + dt * 7);
          curPos.lerp(desired, 1 - Math.pow(0.0001, dt));
        } else {
          curPos.copy(desired);
        }
        curDist = useLen;
        camera.position.copy(curPos);
        lookAt.set(head.x + fwdX * 3, head.y + 0.25, head.z + fwdZ * 3);
        camera.lookAt(lookAt);
      },
      snap: function () { smooth = 1; },
      unsnap: function () { smooth = 0; },
      forward: function (yaw) {
        return { x: Math.sin(yaw), z: Math.cos(yaw) };
      }
    };
  }

  window.RGThirdPersonCamera = { create: create };
})();
