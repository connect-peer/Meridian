/* Meridian Mentor Orbit — adapted from the supplied ThreeUI Orb Gallery source.
   Live mentor cards replace the sample gallery tiles; no sample image atlas or
   unrelated showcase UI is carried into Meridian. */
(function () {
  "use strict";
  var THREE_URL = "https://unpkg.com/three@0.149.0/build/three.min.js";
  var MAX_CARDS = 48;
  var LATITUDE_LIMIT = 42 * Math.PI / 180;
  var MAX_PITCH = 0.14;
  var COLS = 6, ROWS = 8, TILE_W = 384, TILE_H = 256;
  var latestMentors = [];
  var mentorSignature = "";
  var initialized = false, loading = false, failed = false;
  var panel = document.getElementById("mentorOrbitPanel");
  var toggle = document.getElementById("mentorOrbitToggle");
  var canvas = document.getElementById("mentorOrbitCanvas");
  var hint = document.getElementById("mentorOrbitHint");
  var count = document.getElementById("mentorOrbitCount");
  var stage = document.getElementById("mentorOrbitStage");
  var emptyState = document.getElementById("mentorOrbitEmpty");
  var renderer, scene, camera, group, texture, animationFrame = 0;
  var meshes = [], raycaster, pointer, pointerDown = null, hovered = null;
  var yaw = 0, pitch = 0, yawVelocity = 0, pitchVelocity = 0, scrollYaw = 0, scrollYawTarget = 0, lastTime = 0;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hoverCapable = window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;

  function showError(message) {
    var existing = stage.querySelector(".mentor-orbit-error");
    if (!existing) { existing = document.createElement("p"); existing.className = "mentor-orbit-error"; existing.setAttribute("role", "status"); stage.after(existing); }
    existing.textContent = message;
  }
  function clearError() { var error = panel.querySelector(".mentor-orbit-error"); if (error) error.remove(); }
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (window.__meridianThreeLoad) return window.__meridianThreeLoad;
    window.__meridianThreeLoad = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = THREE_URL; script.async = true;
      script.onload = function () { window.THREE ? resolve(window.THREE) : reject(new Error("Three.js did not start.")); };
      script.onerror = function () { reject(new Error("Three.js could not load.")); };
      document.head.appendChild(script);
    });
    return window.__meridianThreeLoad;
  }
  function initials(name) {
    return String(name || "Meridian Mentor").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0).toUpperCase(); }).join("") || "M";
  }
  function drawRounded(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawTile(ctx, mentor, index) {
    var lightTheme = document.documentElement.dataset.theme === "light";
    var tileBackground = lightTheme ? "#FFE94A" : "#111110";
    var borderColor = lightTheme ? "#171715" : "rgba(255,233,74,.72)";
    var primaryText = lightTheme ? "#171715" : "#F4F1E8";
    var secondaryText = lightTheme ? "#34320F" : "#C8C4BA";
    var x = (index % COLS) * TILE_W, y = Math.floor(index / COLS) * TILE_H;
    ctx.save(); ctx.translate(x, y);
    ctx.clearRect(0, 0, TILE_W, TILE_H);
    drawRounded(ctx, 9, 9, TILE_W - 18, TILE_H - 18, 13);
    ctx.fillStyle = tileBackground; ctx.fill();
    ctx.strokeStyle = borderColor; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = lightTheme ? "#171715" : "#FFE94A"; ctx.fillRect(25, 26, 4, 42);
    ctx.fillStyle = lightTheme ? "#171715" : "#FFE94A"; ctx.font = "600 17px ui-monospace, SFMono-Regular, Consolas, monospace";
    ctx.fillText("VERIFIED MERIDIAN MENTOR", 44, 49, 305);
    ctx.beginPath(); ctx.arc(340, 43, 22, 0, Math.PI * 2); ctx.fillStyle = "#FFE94A"; ctx.fill();
    ctx.fillStyle = "#111"; ctx.font = "700 18px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(initials(mentor.n), 340, 50, 42); ctx.textAlign = "left";
    ctx.fillStyle = primaryText; ctx.font = "700 30px system-ui, sans-serif";
    var name = typeof publicName === "function" ? publicName(mentor.n) : String(mentor.n || "Meridian Mentor");
    ctx.fillText(name, 28, 116, 326);
    ctx.fillStyle = lightTheme ? "#171715" : "#FFE94A"; ctx.font = "600 18px system-ui, sans-serif";
    var grade = String(mentor.g || "Meridian Mentor").replace(/^Learner\s*[·/]\s*/i, "");
    ctx.fillText(grade, 28, 153, 328);
    ctx.fillStyle = secondaryText; ctx.font = "500 17px system-ui, sans-serif";
    var subjects = (mentor.s || []).slice(0, 3).join("  ·  ") || "Guidance from experience";
    ctx.fillText(subjects, 28, 194, 326);
    ctx.strokeStyle = lightTheme ? "rgba(23,23,21,.18)" : "rgba(244,241,232,.2)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(28, 215); ctx.lineTo(356, 215); ctx.stroke();
    ctx.fillStyle = lightTheme ? "#77736A" : "#B8B4AA"; ctx.font = "500 13px system-ui, sans-serif";
    ctx.fillText("A FEW STEPS AHEAD · MERIDIAN", 28, 238, 328);
    ctx.restore();
  }
  function buildTexture(mentors) {
    var atlas = document.createElement("canvas"); atlas.width = TILE_W * COLS; atlas.height = TILE_H * ROWS;
    var context = atlas.getContext("2d");
    mentors.forEach(function (mentor, index) { drawTile(context, mentor, index); });
    var next = new THREE.CanvasTexture(atlas);
    next.flipY = false; next.encoding = THREE.sRGBEncoding;
    next.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    next.minFilter = THREE.LinearMipmapLinearFilter; next.magFilter = THREE.LinearFilter; next.generateMipmaps = true; next.needsUpdate = true;
    if (texture) texture.dispose();
    texture = next;
    return texture;
  }
  function cardPositions(length) {
    var positions = [], golden = Math.PI * (3 - Math.sqrt(5));
    if (length === 1) return [{ lat: 0, lon: 0 }];
    var span = Math.sin(LATITUDE_LIMIT);
    for (var i = 0; i < length; i++) {
      var y = -span + 2 * span * ((i + 0.5) / length);
      positions.push({ lat: Math.asin(y), lon: i * golden });
    }
    return positions;
  }
  function addCards(mentors) {
    while (group.children.length) {
      var old = group.children[0]; group.remove(old);
      if (old.geometry) old.geometry.dispose();
      if (old.material) old.material.dispose();
    }
    meshes = [];
    if (!mentors.length) return;
    buildTexture(mentors);
    var coords = cardPositions(mentors.length), sphereRadius = 2;
    var width = Math.max(0.34, Math.min(0.72, 0.76 - Math.sqrt(mentors.length) * 0.055));
    var height = width * (TILE_H / TILE_W);
    mentors.forEach(function (mentor, index) {
      var geo = new THREE.PlaneGeometry(1, 1, 1, 1);
      var uv = geo.attributes.uv;
      var col = index % COLS, row = Math.floor(index / COLS);
      for (var i = 0; i < uv.count; i++) {
        var u = uv.getX(i), v = uv.getY(i);
        uv.setXY(i, (col + u) / COLS, (row + (1 - v)) / ROWS);
      }
      uv.needsUpdate = true;
      var material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
      var mesh = new THREE.Mesh(geo, material), c = coords[index];
      var cl = Math.cos(c.lat), normal = new THREE.Vector3(cl * Math.sin(c.lon), Math.sin(c.lat), cl * Math.cos(c.lon));
      mesh.position.copy(normal).multiplyScalar(sphereRadius);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      mesh.scale.set(width, height, 1);
      mesh.userData.mentor = mentor; mesh.userData.baseWidth = width; mesh.userData.index = index;
      group.add(mesh); meshes.push(mesh);
    });
  }
  function resize() {
    if (!renderer || !stage) return;
    var width = stage.clientWidth, height = stage.clientHeight;
    if (width < 2 || height < 2) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
  }
  function canvasPointer(event) {
    var rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  }
  function updateScrollBearing() {
    if (!panel || panel.hidden || reduceMotion || !stage) { scrollYawTarget = 0; return; }
    var rect = stage.getBoundingClientRect();
    var progress = Math.max(0, Math.min(1, (window.innerHeight - rect.top) / Math.max(1, window.innerHeight + rect.height)));
    scrollYawTarget = (progress - 0.5) * 0.12;
  }
  window.addEventListener("scroll", updateScrollBearing, { passive: true });
  function selectAtPointer() {
    if (!meshes.length) return;
    raycaster.setFromCamera(pointer, camera);
    var hit = raycaster.intersectObjects(meshes, false)[0];
    if (hit && hit.object.userData.mentor && typeof window.showTutorProfile === "function") window.showTutorProfile(hit.object.userData.mentor);
  }
  function bindInput() {
    canvas.addEventListener("pointerdown", function (event) {
      pointerDown = { x: event.clientX, y: event.clientY, moved: false };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", function (event) {
      canvasPointer(event);
      if (pointerDown) {
        var dx = event.clientX - pointerDown.x, dy = event.clientY - pointerDown.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) pointerDown.moved = true;
        var k = 2.25 / Math.max(240, Math.min(canvas.clientWidth, canvas.clientHeight));
        yaw += dx * k; yawVelocity = dx * k * 5;
        pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch + dy * k * 0.48));
        pitchVelocity = dy * k * 0.6;
        pointerDown.x = event.clientX; pointerDown.y = event.clientY;
      } else if (hoverCapable) {
        raycaster.setFromCamera(pointer, camera);
        var hit = raycaster.intersectObjects(meshes, false)[0];
        hovered = hit ? hit.object : null;
        canvas.style.cursor = hovered ? "pointer" : "grab";
      }
    });
    canvas.addEventListener("pointerup", function (event) {
      if (pointerDown && !pointerDown.moved) { canvasPointer(event); selectAtPointer(); }
      pointerDown = null;
    });
    canvas.addEventListener("pointercancel", function () { pointerDown = null; });
    canvas.addEventListener("keydown", function (event) {
      if ((event.key === "Enter" || event.key === " ") && meshes.length) { event.preventDefault(); window.showTutorProfile(meshes[0].userData.mentor); }
    });
  }
  function tick(time) {
    if (!panel || panel.hidden || !initialized) { animationFrame = 0; return; }
    animationFrame = window.requestAnimationFrame(tick);
    var dt = lastTime ? Math.min(0.06, (time - lastTime) / 1000) : 0; lastTime = time;
    if (!pointerDown) {
      if (!reduceMotion) yaw += dt * 0.12;
      yaw += yawVelocity * dt; yawVelocity *= Math.pow(0.025, dt);
      pitch += pitchVelocity * dt; pitchVelocity *= Math.pow(0.025, dt);
      pitch *= Math.pow(0.16, dt);
    }
    scrollYaw += (scrollYawTarget - scrollYaw) * Math.min(1, dt * 1.4);
    pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
    group.rotation.set(pitch, yaw + scrollYaw, 0);
    meshes.forEach(function (mesh) {
      var target = mesh === hovered ? 1.12 : 1;
      var current = mesh.userData.hoverScale || 1;
      current += (target - current) * Math.min(1, dt * 12); mesh.userData.hoverScale = current;
      mesh.scale.set(mesh.userData.baseWidth * current, mesh.userData.baseWidth * (TILE_H / TILE_W) * current, 1);
    });
    renderer.render(scene, camera);
  }
  function start() {
    if (!initialized || animationFrame || panel.hidden) return;
    lastTime = 0; animationFrame = window.requestAnimationFrame(tick);
  }
  async function openPanel(forceOpen) {
    var open = forceOpen === true || panel.hidden;
    panel.hidden = !open; toggle.setAttribute("aria-expanded", String(open));
    if (!open) { scrollYawTarget = 0; if (animationFrame) cancelAnimationFrame(animationFrame); animationFrame = 0; return; }
    updateScrollBearing();
    if (!latestMentors.length) {
      emptyState.hidden = false; canvas.hidden = true; hint.hidden = true;
      count.textContent = "0 Mentors"; return;
    }
    emptyState.hidden = true; canvas.hidden = false; hint.hidden = false;
    if (failed) return;
    if (initialized) { addCards(latestMentors.slice(0, MAX_CARDS)); start(); return; }
    if (loading) return;
    loading = true; hint.textContent = "Preparing the Mentor orbit…";
    try {
      await loadThree();
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "low-power" });
      renderer.outputEncoding = THREE.sRGBEncoding; renderer.setClearColor(0x000000, 0);
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(42, 1, 0.1, 30); camera.position.set(0, 0, 5.2);
      group = new THREE.Group(); scene.add(group); raycaster = new THREE.Raycaster(); pointer = new THREE.Vector2();
      bindInput(); if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); window.addEventListener("resize", resize);
      initialized = true; clearError(); hint.textContent = reduceMotion ? "Drag to explore · select a Mentor to open their Journey map" : "Drag to explore · select a Mentor to open their Journey map";
      addCards(latestMentors.slice(0, MAX_CARDS)); resize(); start();
    } catch (error) {
      failed = true; hint.textContent = "";
      showError("The visual browser could not load right now. The verified Mentor list below is still available.");
      console.warn("Meridian Mentor Orbit unavailable:", error);
    } finally { loading = false; }
  }
  function setMentors(mentors) {
    latestMentors = (mentors || []).filter(function (mentor) { return mentor && mentor.verified; });
    if (count) count.textContent = latestMentors.length > MAX_CARDS ? "Showing " + MAX_CARDS + " of " + latestMentors.length + " Mentors" : latestMentors.length + (latestMentors.length === 1 ? " verified Mentor" : " verified Mentors");
    var signature = latestMentors.slice(0, MAX_CARDS).map(function (mentor) { return [mentor.user_id, mentor.n, mentor.g, (mentor.s || []).join("|")].join("~"); }).join("\n");
    var changed = signature !== mentorSignature; mentorSignature = signature;
    if (changed && initialized && panel && !panel.hidden) { addCards(latestMentors.slice(0, MAX_CARDS)); }
    if (panel && !panel.hidden) {
      var empty = !latestMentors.length;
      emptyState.hidden = !empty; canvas.hidden = empty; hint.hidden = empty;
      if (!empty && !initialized && !loading) openPanel(true);
    }
  }
  document.addEventListener("meridian-themechange", function () {
    if (initialized && panel && !panel.hidden && latestMentors.length) addCards(latestMentors.slice(0, MAX_CARDS));
  });
  if (toggle) toggle.addEventListener("click", openPanel);
  document.addEventListener("meridian:view-change", function (event) {
    if (event.detail && event.detail.route !== "home") {
      scrollYawTarget = 0;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    } else if (panel && !panel.hidden) { updateScrollBearing(); start(); }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (animationFrame) cancelAnimationFrame(animationFrame); animationFrame = 0; }
    else if (panel && !panel.hidden) start();
  });
  if (canvas) canvas.setAttribute("tabindex", "0");
  window.MeridianMentorOrbit = { setMentors: setMentors };
})();
