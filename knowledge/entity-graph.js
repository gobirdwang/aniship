/* ============================================================
   实体建模 · 三维知识图谱视窗
   数据源：knowledge/graph-data.json（规则层 / 动作层 / 语义层）
   用法：ENT.show(parsed) → 参数注入；ENT.start() → 三层→二层→一层 动画；
        ENT.close() → 关闭视窗，恢复特性展示栏
   ============================================================ */
(function () {
  "use strict";

  var DATA = {
    layers: [
      { id: "rule",     name: "规则层", color: "#F5A93B", y: 5.3 },
      { id: "action",   name: "动作层", color: "#3FD3EC", y: 0 },
      { id: "semantic", name: "语义层", color: "#5AE0A6", y: -5.7 }
    ],
    nodes: [
      { id: "rule_confidence",   name: "可信度",     layer: "rule" },
      { id: "rule_time",         name: "评估时间",   layer: "rule" },
      { id: "rule_rcs_target",   name: "RCS建模指标", layer: "rule" },
      { id: "rule_sar_target",   name: "SAR建模指标", layer: "rule" },
      { id: "act_rcs_model",     name: "RCS生成模型", layer: "action" },
      { id: "sem_sea_state",     name: "海况",       layer: "semantic" },
      { id: "sem_jam_type",      name: "干扰类型",   layer: "semantic" },
      { id: "sem_chaff_cartridge", name: "箔条弹",   layer: "semantic" },
      { id: "sem_chaff_type",    name: "箔条类型",   layer: "semantic" },
      { id: "sem_band",          name: "电磁波段",   layer: "semantic" },
      { id: "sem_polarization",  name: "极化方式",   layer: "semantic" },
      { id: "sem_grazing_angle", name: "入射余角",   layer: "semantic" }
    ],
    links: [
      { source: "rule_confidence",    target: "act_rcs_model" },
      { source: "rule_time",          target: "act_rcs_model" },
      { source: "rule_rcs_target",    target: "act_rcs_model" },
      { source: "rule_sar_target",    target: "act_rcs_model" },
      { source: "sem_sea_state",      target: "act_rcs_model" },
      { source: "sem_jam_type",       target: "act_rcs_model" },
      { source: "sem_chaff_cartridge",target: "act_rcs_model" },
      { source: "sem_chaff_type",     target: "act_rcs_model" },
      { source: "sem_band",           target: "act_rcs_model" },
      { source: "sem_polarization",   target: "act_rcs_model" },
      { source: "sem_grazing_angle",  target: "act_rcs_model" }
    ]
  };

  var CYCLE = 6.0;          // 单轮总时长
  var A_END = 3.0;          // 语义层 → 动作层（3s）
  var B_START = 3.0;        // 动作层 → 语义层（紧接第一阶段）
  var B_END = 6.0;          // 第二阶段结束
  var DURATION = 6500;      // 6s 动画 + 0.5s 收尾
  var TOTAL_TXT = "6.0";    // 时间显示用
  var PLATE_R = 8.9;

  var LAYERS = {}, NODES = {}, LAYER_Y = {};
  DATA.layers.forEach(function (l) { LAYERS[l.id] = l; LAYER_Y[l.id] = l.y; });
  DATA.nodes.forEach(function (n) { NODES[n.id] = n; });

  /* ---------- 运行态 ---------- */
  var mode = "idle";        // idle | run
  var tRun = 0, tAll = 0;
  var values = {}, parsedRef = null;
  var injected = false;     // false：实体无参数（初始态）
  var shown = false, inited = false, rafId = 0;

  var card = null, col = null, host = null;
  var stageEl = null, stageText = null, progEl = null, timeEl = null;
  var subEl = null;

  var renderer = null, scene = null, camera = null, clockObj = null;
  var nodeObjs = [], linkObjs = [], positions = {};
  var camCur, camTgt;
  var drag = false, lx = 0, ly = 0;

  var FOV = 42;
  var BASE_R = 26.2;

  /* ================= 文字 / 贴图 ================= */
  function canvasTex(cv) {
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  function glowTex() {
    var size = 192;
    var cv = document.createElement("canvas");
    cv.width = cv.height = size;
    var ctx = cv.getContext("2d");
    var g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,.95)");
    g.addColorStop(.22, "rgba(255,255,255,.42)");
    g.addColorStop(.55, "rgba(255,255,255,.12)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return canvasTex(cv);
  }

  var GLOW = null;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 两行标签：实体名 + 参数值（值用层色）；无参数时只显示实体名
  function labelSprite(name, value, accent, sizeK) {
    var fN = '600 30px "Microsoft YaHei","PingFang SC","Segoe UI",sans-serif';
    var fV = '700 40px "Microsoft YaHei","PingFang SC","Segoe UI",sans-serif';
    var hasVal = !!(value && value.length);
    var mc = document.createElement("canvas").getContext("2d");
    mc.font = fN;
    var wN = mc.measureText(name).width;
    mc.font = fV;
    var wV = hasVal ? mc.measureText(value).width : 0;

    var padX = 22, padY = 9, gap = 3, lhN = 37, lhV = 48;
    var w = Math.ceil(hasVal ? Math.max(wN, wV) : wN) + padX * 2;
    var h = padY * 2 + lhN + (hasVal ? gap + lhV : 0);

    var dpr = 2;
    var cv = document.createElement("canvas");
    cv.width = w * dpr;
    cv.height = h * dpr;
    var ctx = cv.getContext("2d");
    ctx.scale(dpr, dpr);

    roundRect(ctx, .8, .8, w - 1.6, h - 1.6, 11);
    ctx.fillStyle = "rgba(6,16,30,.76)";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = .45;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = fN;
    ctx.fillStyle = "#C9DDF5";
    ctx.fillText(name, w / 2, hasVal ? padY + 2 : (h - lhN) / 2 + 2);
    if (hasVal) {
      ctx.font = fV;
      ctx.fillStyle = accent;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10;
      ctx.fillText(value, w / 2, padY + lhN + gap);
    }

    var mat = new THREE.SpriteMaterial({
      map: canvasTex(cv), transparent: true, depthWrite: false, depthTest: false, opacity: 1
    });
    var sp = new THREE.Sprite(mat);
    var worldH = 1.22 * (sizeK || 1);
    sp.scale.set(worldH * (w / h), worldH, 1);
    sp.renderOrder = 6;
    sp.userData.aspect = w / h;
    return sp;
  }

  /* ================= 场景搭建 ================= */
  function init() {
    if (inited || !window.THREE) return;
    inited = true;

    host = document.getElementById("entCanvas");
    card = document.getElementById("entityCard");
    col = document.querySelector(".res-col");
    stageEl = document.getElementById("entStage");
    stageText = stageEl ? stageEl.querySelector("b") : null;
    progEl = document.getElementById("entProg");
    timeEl = document.getElementById("entTime");
    subEl = document.getElementById("entSub");

    GLOW = glowTex();

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06101f, 0.017);

    camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    camCur = { r: BASE_R, phi: 1.17, th: 0.26 };
    camTgt = { r: BASE_R, phi: 1.17, th: 0.26 };

    scene.add(new THREE.AmbientLight(0x93b4e8, .9));
    var key = new THREE.DirectionalLight(0xdceaff, 1.05); key.position.set(6, 12, 10); scene.add(key);
    var fill = new THREE.DirectionalLight(0x4a7bd0, .45); fill.position.set(-9, -6, -8); scene.add(fill);
    var lR = new THREE.PointLight(0xF5A93B, .85, 26); lR.position.set(0, 7.2, 2); scene.add(lR);
    var lA = new THREE.PointLight(0x3FD3EC, 1.3, 28); lA.position.set(0, .6, 3); scene.add(lA);
    var lS = new THREE.PointLight(0x5AE0A6, .8, 26); lS.position.set(0, -6.6, 3); scene.add(lS);

    buildPlates();
    buildLayout();
    buildNodes();
    buildLinks();
    buildDust();

    clockObj = new THREE.Clock();
    bindPointer();
    resize();

    window.addEventListener("resize", function () { if (shown) resize(); });
  }

  function buildPlates() {
    DATA.layers.forEach(function (l) {
      var color = new THREE.Color(l.color);
      var disc = new THREE.Mesh(
        new THREE.CircleGeometry(PLATE_R, 96),
        new THREE.MeshBasicMaterial({
          color: color, transparent: true, opacity: .035, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = LAYER_Y[l.id];
      disc.renderOrder = 1;
      scene.add(disc);

      var pts = new THREE.EllipseCurve(0, 0, PLATE_R, PLATE_R, 0, Math.PI * 2, false).getPoints(140);
      var ring = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts.map(function (p) { return new THREE.Vector3(p.x, 0, p.y); })),
        new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: .26, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.position.y = LAYER_Y[l.id];
      scene.add(ring);

      var ip = new THREE.EllipseCurve(0, 0, PLATE_R * .62, PLATE_R * .62, 0, Math.PI * 2, false).getPoints(120);
      var inner = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(ip.map(function (p) { return new THREE.Vector3(p.x, 0, p.y); })),
        new THREE.LineDashedMaterial({
          color: color, transparent: true, opacity: .14, dashSize: .22, gapSize: .28,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      inner.computeLineDistances();
      inner.position.y = LAYER_Y[l.id];
      scene.add(inner);
    });
  }

  function buildLayout() {
    var g = { rule: [], action: [], semantic: [] };
    DATA.nodes.forEach(function (n) { (g[n.layer] || g.semantic).push(n); });

    g.rule.forEach(function (n, i) {
      var x = (i - (g.rule.length - 1) / 2) * 5.4;
      positions[n.id] = new THREE.Vector3(x, LAYER_Y.rule, i % 2 ? -.45 : .45);
    });

    g.action.forEach(function (n, i) {
      var x = (i - (g.action.length - 1) / 2) * 7.9;
      positions[n.id] = new THREE.Vector3(x, LAYER_Y.action, -2.1);
    });

    g.semantic.forEach(function (n, i) {
      var a = (i / g.semantic.length) * Math.PI * 2 + .18;
      positions[n.id] = new THREE.Vector3(Math.sin(a) * 6.0, LAYER_Y.semantic, Math.cos(a) * 6.0);
    });
  }

  function labelOffset(n, r) {
    var y = r + .26 + .61;
    if (n.layer === "semantic") {
      // 语义层标签沿半径向外挪，贴近自身节点，避免压到动作层
      var p = positions[n.id];
      var len = Math.sqrt(p.x * p.x + p.z * p.z) || 1;
      return new THREE.Vector3(p.x / len * 2.8, r + .42, p.z / len * 2.8);
    }
    return new THREE.Vector3(0, y, 0);
  }
  var R_NODE = { rule: .34, action: .72, semantic: .34 };

  function buildNodes() {
    var group = new THREE.Group();
    scene.add(group);

    DATA.nodes.forEach(function (n, idx) {
      var layer = LAYERS[n.layer];
      var color = new THREE.Color(layer.color);
      var r = R_NODE[n.layer] || .34;

      var g = new THREE.Group();
      g.position.copy(positions[n.id]);

      var mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 32, 24),
        new THREE.MeshStandardMaterial({
          color: color.clone().offsetHSL(0, 0, .1),
          emissive: color, emissiveIntensity: n.layer === "action" ? 1.2 : .85,
          roughness: .3, metalness: .15, transparent: true, opacity: 1
        })
      );
      g.add(mesh);

      var glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: GLOW, color: color, transparent: true, opacity: .6,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.scale.setScalar(r * 5.4);
      g.add(glow);

      var halos = [];
      if (n.layer === "action") {
        var h1 = new THREE.Mesh(
          new THREE.TorusGeometry(r * 1.5, .012, 8, 96),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: .5, blending: THREE.AdditiveBlending })
        );
        h1.rotation.x = Math.PI / 2;
        g.add(h1); halos.push(h1);
        var h2 = new THREE.Mesh(
          new THREE.TorusGeometry(r * 2.1, .008, 8, 96),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: .24, blending: THREE.AdditiveBlending })
        );
        h2.rotation.x = Math.PI / 2.9;
        g.add(h2); halos.push(h2);
      }

      var label = labelSprite(n.name, valOf(n.id), layer.color, n.layer === "semantic" ? .9 : 1);
      label.position.copy(labelOffset(n, r));
      g.add(label);

      group.add(g);

      nodeObjs.push({
        data: n, group: g, mesh: mesh, glow: glow, label: label, halos: halos,
        value: valOf(n.id),
        baseGlow: .6, phase: idx * .9,
        curGlow: .6, curOpacity: 1
      });
    });
  }

  function buildLinks() {
    var group = new THREE.Group();
    scene.add(group);

    DATA.links.forEach(function (l) {
      var a = positions[l.source], b = positions[l.target];
      if (!a || !b) return;

      var cA = new THREE.Color(LAYERS[l.source === "act_rcs_model" ? "action" : NODES[l.source].layer].color);
      var cB = new THREE.Color(LAYERS[NODES[l.target].layer].color);

      var lowIsA = a.y <= b.y;
      var from = lowIsA ? a : b;
      var to = lowIsA ? b : a;

      var mid = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      mid.x *= 1.32; mid.z *= 1.32;
      if (Math.abs(mid.x) < .6 && Math.abs(mid.z) < .6) mid.z += 1.2;

      var curve = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
      var geo = new THREE.TubeGeometry(curve, 60, .02, 6, false);

      var pos = geo.attributes.position;
      var cols = new Float32Array(pos.count * 3);
      var yMin = from.y, yMax = to.y;
      for (var i = 0; i < pos.count; i++) {
        var t = yMax - yMin < 1e-4 ? .5 : (pos.getY(i) - yMin) / (yMax - yMin);
        var c = cA.clone().lerp(cB, t);
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));

      var mat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: .2,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var tube = new THREE.Mesh(geo, mat);
      tube.renderOrder = 2;
      group.add(tube);

      var particles = [];
      var dot = cA.clone().lerp(new THREE.Color(0xffffff), .78);
      for (var k = 0; k < 3; k++) {
        var pm = new THREE.SpriteMaterial({
          map: GLOW, color: dot, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        var sp = new THREE.Sprite(pm);
        sp.scale.setScalar(.5);
        sp.renderOrder = 5;
        group.add(sp);
        particles.push({ sprite: sp, offset: k / 3 });
      }

      linkObjs.push({
        curve: curve, mat: mat, particles: particles,
        phase: NODES[l.source].layer === "semantic" ? "S" : "R",
        cur: .2
      });
    });
  }

  function buildDust() {
    var g = new THREE.BufferGeometry();
    var n = 260, arr = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - .5) * 44;
      arr[i * 3 + 1] = (Math.random() - .5) * 26;
      arr[i * 3 + 2] = (Math.random() - .5) * 36 - 5;
    }
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({
      color: 0x88aef0, size: .05, transparent: true, opacity: .38,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    })));
  }

  /* ================= 交互 ================= */
  function bindPointer() {
    var el = renderer.domElement;
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", function (e) {
      drag = true; lx = e.clientX; ly = e.clientY;
      if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
      el.style.cursor = "grabbing";
    });
    window.addEventListener("pointerup", function () {
      drag = false; el.style.cursor = "grab";
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag) return;
      camTgt.th -= (e.clientX - lx) * .006;
      camTgt.phi -= (e.clientY - ly) * .0045;
      camTgt.phi = Math.max(.45, Math.min(1.7, camTgt.phi));
      lx = e.clientX; ly = e.clientY;
    });
    el.addEventListener("dblclick", function () {
      camTgt.r = BASE_R; camTgt.phi = 1.17; camTgt.th = .26;
    });
  }

  function resize() {
    if (!renderer || !host) return;
    var w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    var aspect = w / h;
    camTgt.r = BASE_R * Math.max(1, 1.45 / Math.max(aspect, .1));
    if (Math.abs(camCur.r - camTgt.r) > 4) camCur.r = camTgt.r;
  }

  /* ================= 数值注入 ================= */
  function hhmm() {
    var d = new Date();
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function setValues(parsed) {
    parsedRef = parsed || null;
    var v = (parsed && parsed.vals) || {};
    var num = function (x, fb) { var n = Number(x); return Number.isFinite(n) ? n : fb; };

    values = {
      sem_sea_state: num(v.sea, 1) + " 级",
      sem_jam_type: v.jam ? String(v.jam) : "未指定",
      sem_chaff_cartridge: num(v.chaff, 0) + " 枚",
      sem_chaff_type: (v.chaffType ? v.chaffType : "V") + " 型",
      sem_band: v.band ? String(v.band) : "X",
      sem_polarization: (parsed && parsed.pol) ? parsed.pol : "待补",
      sem_grazing_angle: num(v.graze, 60) + "°",
      act_rcs_model: "待运行",
      rule_confidence: (parsed && parsed.confidence ? parsed.confidence : 90) + "%",
      rule_time: hhmm(),
      rule_rcs_target: "误差 ≤ 1.2 dB",
      rule_sar_target: "0.15 m"
    };
    refreshLabels();
  }

  function valOf(id) {
    if (!injected) return "";
    return values[id] || "—";
  }

  function refreshLabels() {
    if (!nodeObjs.length) return;
    nodeObjs.forEach(function (o) {
      var val = valOf(o.data.id);
      if (o.value === val) return;
      o.value = val;
      var layer = LAYERS[o.data.layer];
      var mat = o.label.material;
      var sp = labelSprite(o.data.name, val, layer.color, o.data.layer === "semantic" ? .9 : 1);
      var old = o.label;
      old.parent.remove(old);
      mat.map.dispose();
      mat.dispose();
      var r = R_NODE[o.data.layer] || .34;
      sp.position.copy(labelOffset(o.data, r));
      o.group.add(sp);
      o.label = sp;
    });
  }

  /* ================= 动画 ================= */
  function chip(text, cls) {
    if (!stageEl) return;
    stageText.textContent = text;
    stageEl.className = "ent-stage" + (cls ? " " + cls : "");
  }

  function start() {
    init();
    if (!inited || !renderer) return;
    mode = "run";
    tRun = 0;
    injected = true;
    values.act_rcs_model = "计算中";
    refreshLabels();
    chip("语义层 → 动作层", "on");
    if (progEl) progEl.style.width = "0%";
    if (timeEl) timeEl.textContent = "0.0 / " + TOTAL_TXT + " s";
    if (!shown) { card.hidden = false; col.classList.add("entity-on"); shown = true; }
    resize();
    if (clockObj) clockObj.getDelta();
    if (!rafId) { rafId = requestAnimationFrame(tick); }
  }

  function show(parsed) {
    init();
    if (!inited || !renderer) return;
    injected = true;
    setValues(parsed);
    mode = "idle";
    tRun = 0;
    card.hidden = false;
    col.classList.add("entity-on");
    shown = true;
    if (subEl) {
      subEl.textContent = "知识图谱 · " + DATA.nodes.length + " 实体 / " + DATA.links.length + " 关系 · 参数已注入";
    }
    chip("参数注入完成", "");
    if (progEl) progEl.style.width = "0%";
    if (timeEl) timeEl.textContent = "0.0 / " + TOTAL_TXT + " s";
    requestAnimationFrame(function () {
      resize();
      if (clockObj) clockObj.getDelta();
      if (!rafId) rafId = requestAnimationFrame(tick);
    });
  }

  /* 初始进入页面：右侧直接展示图谱，实体不带参数 */
  function mount() {
    init();
    if (!inited || !renderer) return;
    injected = false;
    values = {};
    mode = "idle";
    tRun = 0;
    card.hidden = false;
    col.classList.add("entity-on");
    shown = true;
    if (subEl) {
      subEl.textContent = "知识图谱 · " + DATA.nodes.length + " 实体 / " + DATA.links.length + " 关系 · 等待参数注入";
    }
    chip("等待参数注入", "");
    if (progEl) progEl.style.width = "0%";
    if (timeEl) timeEl.textContent = "0.0 / " + TOTAL_TXT + " s";
    refreshLabels();
    requestAnimationFrame(function () {
      resize();
      if (clockObj) clockObj.getDelta();
      if (!rafId) rafId = requestAnimationFrame(tick);
    });
  }

  function close() {
    mode = "idle";
    tRun = 0;
    shown = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (card) card.hidden = true;
    if (col) col.classList.remove("entity-on");
  }

  function tick() {
    rafId = requestAnimationFrame(tick);
    if (!shown) return;
    var dt = Math.min(clockObj.getDelta(), .05);
    tAll += dt;
    if (mode === "run") {
      tRun += dt;
      if (tRun > CYCLE) tRun = CYCLE;
    }

    /* 相机 */
    if (!drag) camTgt.th += dt * .035;
    var k = .075;
    camCur.r += (camTgt.r - camCur.r) * k;
    camCur.phi += (camTgt.phi - camCur.phi) * k;
    camCur.th += (camTgt.th - camCur.th) * k;
    camera.position.setFromSphericalCoords(camCur.r, camCur.phi, camCur.th);
    camera.lookAt(0, -1.45, 0);

    var running = mode === "run";
    var t = tRun;
    var pA = running && t < A_END;                    // 第一阶段：语义层 → 动作层（0–3s）
    var pB = running && t >= B_START && t < B_END;    // 第二阶段：动作层 → 语义层（3–6s）
    var done = running && t >= B_END;                 // 动画结束：保持亮态，不切文案

    /* 节点 */
    nodeObjs.forEach(function (o) {
      var boost = 0;
      if (pA) {
        if (o.data.layer === "semantic") boost = .30;
        else if (o.data.layer === "action") boost = .20;
      } else if (pB) {
        if (o.data.layer === "action") boost = .32;
        else if (o.data.layer === "semantic") boost = .18;
      } else if (done) {
        boost = .16;
      }
      var pulse = Math.sin(tAll * 1.3 + o.phase) * .08;
      o.curGlow += (o.baseGlow + boost - o.curGlow) * .12;
      o.glow.material.opacity = Math.max(0, o.curGlow + pulse);
      var s = 1 + (boost ? .05 : 0);
      o.group.scale.setScalar(o.group.scale.x + (s - o.group.scale.x) * .1);
      if (o.halos.length) {
        o.halos[0].rotation.z = tAll * (running ? .9 : .4);
        if (o.halos[1]) o.halos[1].rotation.z = -tAll * .3;
      }
    });

    /* 连线与流动光点：S 链路两阶段分别上行 / 下行，结束后只保留亮线 */
    linkObjs.forEach(function (l) {
      var isS = l.phase === "S";
      var lit = isS && (pA || pB || done);
      var flowing = isS && (pA || pB);
      var target = !running ? .16 : (isS ? (lit ? (done ? .9 : .82) : .13) : .1);
      l.cur += (target - l.cur) * .12;
      l.mat.opacity = l.cur;

      var local = pB ? t - B_START : t;
      l.particles.forEach(function (p) {
        var showP = running && flowing && local > 0;
        if (!showP) {
          p.sprite.material.opacity += (0 - p.sprite.material.opacity) * .2;
          return;
        }
        var u = ((local * .5 + p.offset) % 1 + 1) % 1;
        if (pB) u = 1 - u;               // 第二阶段反向：动作层 → 语义层
        var pt = l.curve.getPointAt(Math.min(.999, Math.max(.001, u)));
        p.sprite.position.copy(pt);
        var fade = Math.sin(Math.PI * u);
        p.sprite.material.opacity = .95 * fade;
        p.sprite.scale.setScalar(.46 + .3 * fade);
      });
    });

    if (running) updateUI(t, pA, pB);

    renderer.render(scene, camera);
  }

  function updateUI(t, pA, pB) {
    var pct = Math.min(1, t / CYCLE);
    if (progEl) progEl.style.width = (pct * 100).toFixed(1) + "%";
    if (timeEl) timeEl.textContent = t.toFixed(1) + " / " + TOTAL_TXT + " s";

    if (pA) {
      chip("语义层 → 动作层", "on");
    } else if (pB) {
      chip("动作层 → 语义层", "on");
    } else if (t >= B_END && values.act_rcs_model !== "计算完成") {
      values.act_rcs_model = "计算完成";
      refreshLabels();
    }
  }

  function setPol(pol) {
    if (!pol) return;
    values.sem_polarization = pol;
    if (parsedRef) parsedRef.pol = pol;
    refreshLabels();
  }

  /* 调试：定位动画进度（仅用于截图核对） */
  function seek(sec) {
    init();
    mode = "run";
    tRun = Math.max(0, Math.min(CYCLE, sec));
    injected = true;
    values.act_rcs_model = tRun >= B_END ? "计算完成" : "计算中";
    refreshLabels();
    shown = true;
    card.hidden = false;
    col.classList.add("entity-on");
    resize();
    if (clockObj) clockObj.getDelta();
    tickOnce();
  }

  function tickOnce() {
    if (!renderer) return;
    var running = true, t = tRun;
    var pA = t < A_END, pB = t >= B_START && t < B_END, done = t >= B_END;
    nodeObjs.forEach(function (o) {
      var boost = 0;
      if (pA) {
        if (o.data.layer === "semantic") boost = .3;
        else if (o.data.layer === "action") boost = .2;
      } else if (pB) {
        if (o.data.layer === "action") boost = .32;
        else if (o.data.layer === "semantic") boost = .18;
      } else {
        boost = .16;
      }
      o.glow.material.opacity = .6 + boost;
    });
    linkObjs.forEach(function (l) {
      var isS = l.phase === "S";
      var lit = isS && (pA || pB || done);
      var flowing = isS && (pA || pB);
      l.mat.opacity = isS ? (lit ? (done ? .9 : .74) : .13) : .1;
      var local = pB ? t - B_START : t;
      l.particles.forEach(function (p) {
        if (!flowing || local <= 0) { p.sprite.material.opacity = 0; return; }
        var u = ((local * .5 + p.offset) % 1 + 1) % 1;
        if (pB) u = 1 - u;
        var pt = l.curve.getPointAt(Math.min(.999, Math.max(.001, u)));
        p.sprite.position.copy(pt);
        p.sprite.material.opacity = .95 * Math.sin(Math.PI * u);
      });
    });
    updateUI(t, pA, pB);
    camera.position.setFromSphericalCoords(camTgt.r, camTgt.phi, camTgt.th);
    camera.lookAt(0, -1.45, 0);
    renderer.render(scene, camera);
  }

  window.ENT = {
    DURATION: DURATION,
    CYCLE: CYCLE,
    mount: mount,
    show: show,
    start: start,
    close: close,
    setPol: setPol,
    seek: seek
  };
})();
