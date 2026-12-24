// Alex and Claude as real 3D models in a real 3D room. Runs in the browser page HyperFrames renders.
// Everything is a pure function of time, so any frame can be drawn in any order. Needs three.iife.js first.
(function () {
  const T = THREE;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
  const spring = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(7.5 * k));
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (t, seed) => { const i = Math.floor(t); return lerp(hash(i + seed * 57), hash(i + 1 + seed * 57), smooth(t - i)) * 2 - 1; };

  /* ---------- low-poly building blocks ---------- */

  /** Splits a shape into flat facets with slightly different shades, like folded card. */
  function facet(geo, color, { shade = 0.07, jitter = 0, rough = 0.78, seed = 1, metal = 0 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    if (jitter) {
      for (let i = 0; i < p.count; i++) {
        const k = Math.round(p.getX(i) * 997) + Math.round(p.getY(i) * 991) * 3 + Math.round(p.getZ(i) * 983) * 7;
        p.setXYZ(i, p.getX(i) + (hash(k + seed) - 0.5) * jitter, p.getY(i) + (hash(k + seed + 9) - 0.5) * jitter, p.getZ(i) + (hash(k + seed + 19) - 0.5) * jitter);
      }
    }
    const base = new T.Color(color);
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      const s = 1 + (hash(i * 1.7 + seed * 13) - 0.5) * 2 * shade;
      for (let j = 0; j < 3; j++) col.set([base.r * s, base.g * s, base.b * s], (i + j) * 3);
    }
    g.setAttribute("color", new T.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: rough, metalness: metal }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** A tube through rings [y, radiusX, radiusZ, offsetZ, offsetX], closed at both ends. */
  function loft(rings, segs = 9, power = 1) {
    const pos = [];
    const at = (r, i) => {
      const a = (i / segs) * Math.PI * 2 + Math.PI / segs;
      const c = Math.cos(a), s = Math.sin(a);
      const sq = (v) => Math.sign(v) * Math.abs(v) ** power;
      return [sq(c) * r[1] + (r[4] || 0), r[0], sq(s) * r[2] + (r[3] || 0)];
    };
    const mid = (r) => [r[4] || 0, r[0], r[3] || 0];
    const up = rings[rings.length - 1][0] > rings[0][0];
    const tri = (a, b, c) => (up ? pos.push(...a, ...c, ...b) : pos.push(...a, ...b, ...c));
    for (let i = 0; i < segs; i++) {
      for (let r = 0; r < rings.length - 1; r++) {
        const a = at(rings[r], i), b = at(rings[r], i + 1), c = at(rings[r + 1], i), d = at(rings[r + 1], i + 1);
        tri(a, b, c);
        tri(b, d, c);
      }
      tri(mid(rings[0]), at(rings[0], i + 1), at(rings[0], i));
      const e = rings[rings.length - 1];
      tri(mid(e), at(e, i), at(e, i + 1));
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    return g;
  }

  /** Keeps only the triangles whose middle passes the test. */
  function pick(geo, keep) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const out = [];
    for (let i = 0; i < p.count; i += 3) {
      const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      if (keep(x, y, z)) for (let j = 0; j < 3; j++) out.push(p.getX(i + j), p.getY(i + j), p.getZ(i + j));
    }
    const r = new T.BufferGeometry();
    r.setAttribute("position", new T.Float32BufferAttribute(out, 3));
    return r;
  }
  const bend = (geo, fn) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i)));
    return geo;
  };
  const ico = (r, d) => new T.IcosahedronGeometry(r, d);
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const put = (parent, mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); parent.add(mesh); return mesh; };
  const flat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.6, ...o });

  /* ---------- hands and limbs ---------- */

  function makeHand(color, side) {
    const g = new T.Group(); // fingers point to -y, palm faces +z, thumb towards side
    put(g, facet(loft([[0.012, 0.024, 0.018], [-0.02, 0.036, 0.019], [-0.075, 0.041, 0.017], [-0.088, 0.034, 0.012]], 8, 0.8), color, { seed: 3, shade: 0.05 }));
    const fingers = [];
    for (let i = 0; i < 4; i++) {
      const f = new T.Group();
      const len = [0.036, 0.042, 0.039, 0.031][i];
      put(f, facet(loft([[0, 0.0098, 0.0105], [-len, 0.009, 0.0095]], 6), color, { seed: 4 + i, shade: 0.05 }));
      const tip = new T.Group();
      put(tip, facet(loft([[0.002, 0.009, 0.0095], [-len * 0.75, 0.0075, 0.008], [-len * 0.92, 0.004, 0.004]], 6), color, { seed: 9 + i, shade: 0.05 }));
      put(f, tip, 0, -len, 0);
      put(g, f, side * (0.029 - i * 0.0195), -0.082 + Math.abs(i - 1.3) * 0.004, 0);
      fingers.push([f, tip]);
    }
    const thumb = new T.Group();
    put(thumb, facet(loft([[0, 0.012, 0.012], [-0.035, 0.0105, 0.011], [-0.06, 0.006, 0.006]], 6), color, { seed: 21, shade: 0.05 }));
    put(g, thumb, side * 0.034, -0.026, 0.006, 0, 0, side * 0.75);
    // curl: 0 open, 1 fist; point keeps the first finger straight
    g.userData.shape = (curl, point) => {
      fingers.forEach(([f, tip], i) => {
        const c = point && i === 0 ? 0.08 : curl;
        f.rotation.x = -c * 1.45;
        tip.rotation.x = -c * 1.6;
      });
      thumb.rotation.x = -curl * 0.7;
    };
    return g;
  }

  /** Two-bone limb that always reaches its target. The bend points towards pole. */
  function makeLimb(upper, lower, a, b, end) {
    const g = new T.Group();
    g.add(upper, lower, end);
    const down = V(0, -1, 0);
    g.userData.reach = (from, target, pole) => {
      const d = target.clone().sub(from);
      const len = clamp(d.length(), 0.05, (a + b) * 0.998);
      d.normalize();
      const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
      const side = pole.clone().sub(d.clone().multiplyScalar(pole.dot(d))).normalize();
      const joint = from.clone().add(d.clone().multiplyScalar(a * cos)).add(side.multiplyScalar(a * Math.sqrt(1 - cos * cos)));
      const tip = from.clone().add(d.multiplyScalar(len));
      upper.position.copy(from);
      upper.quaternion.setFromUnitVectors(down, joint.clone().sub(from).normalize());
      lower.position.copy(joint);
      const fore = tip.clone().sub(joint).normalize();
      lower.quaternion.setFromUnitVectors(down, fore);
      end.position.copy(tip);
      return fore;
    };
    return g;
  }
  /** Turns a hand so its fingers point along f and its palm faces n. */
  function aim(hand, f, n) {
    const y = f.clone().normalize().negate();
    const z = n.clone().sub(y.clone().multiplyScalar(n.dot(y))).normalize();
    const x = y.clone().cross(z);
    hand.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
  }

  /* ---------- faces ---------- */

  function makeEye(lidColor, r, irisColor) {
    const g = new T.Group();
    const white = new T.Mesh(new T.SphereGeometry(r, 20, 14), flat("#f7f3ea", { roughness: 0.35 }));
    const look = new T.Group();
    // iris, pupil and glint are thin caps that hug the eyeball, so the lids can close over them
    const cap = (size, lift, mat) => { const m = new T.Mesh(new T.SphereGeometry(r * lift, 22, 5, 0, Math.PI * 2, 0, Math.asin(size)), mat); m.rotation.x = Math.PI / 2; return m; };
    look.add(cap(0.56, 1.012, flat(irisColor, { roughness: 0.3 })), cap(0.33, 1.02, new T.MeshBasicMaterial({ color: "#0b0705" })));
    const glint = new T.Group();
    glint.add(cap(0.12, 1.03, new T.MeshBasicMaterial({ color: "#ffffff" })));
    glint.rotation.set(-0.22, 0.2, 0);
    look.add(glint);
    const lid = (flip) => {
      const m = facet(new T.SphereGeometry(r * 1.1, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), lidColor, { shade: 0.03, seed: flip ? 5 : 6 });
      const h = new T.Group();
      m.rotation.x = flip ? Math.PI : 0;
      h.add(m);
      return h;
    };
    const top = lid(false), low = lid(true);
    g.add(white, look, top, low);
    // open: 1 wide open, 0 shut
    g.userData.set = (open, gx, gy) => {
      look.rotation.set(-gy * 0.5, gx * 0.55, 0);
      top.rotation.x = lerp(0.42, -0.95, clamp(open, 0, 1.15));
      low.rotation.x = lerp(-0.32, 0.72, clamp(open, 0, 1.15));
    };
    return g;
  }

  function makeMouth(w, lipColor, dark = "#3a0f0c") {
    const g = new T.Group();
    const hole = new T.Mesh(new T.SphereGeometry(1, 18, 12), new T.MeshBasicMaterial({ color: dark }));
    const teeth = new T.Mesh(box(1, 1, 1), flat("#f4efe6", { roughness: 0.4 }));
    const tongue = new T.Mesh(new T.SphereGeometry(1, 12, 8), flat("#b4473c"));
    const up = facet(loft([[-1, 0.12, 0.3], [-0.5, 0.62, 0.8], [0, 0.72, 1], [0.5, 0.62, 0.8], [1, 0.12, 0.3]], 6).rotateZ(Math.PI / 2), lipColor, { shade: 0.03 });
    const lowLip = up.clone();
    g.add(hole, teeth, tongue, up, lowLip);
    g.userData.set = (open, wide, smile) => {
      const h = 0.006 + open * w * 0.62;
      const ww = w * (0.86 + wide * 0.26 + Math.max(0, smile) * 0.16);
      hole.scale.set(ww * 0.94, h, 0.03);
      const show = open > 0.12;
      teeth.visible = tongue.visible = show;
      teeth.scale.set(ww * 1.15, Math.min(h * 0.55, 0.055), 0.03);
      teeth.position.set(0, h * 0.62, 0.018);
      tongue.scale.set(ww * 0.55, h * 0.42, 0.03);
      tongue.position.set(0, -h * 0.55, 0.014);
      up.scale.set(ww, 0.02, 0.045);
      lowLip.scale.set(ww * 0.9, open < 0.04 ? 0.012 : 0.026, 0.05);
      up.position.y = h + 0.006;
      lowLip.position.y = -h - 0.008;
      const curve = smile * 0.35;
      g.rotation.x = 0;
      up.rotation.z = lowLip.rotation.z = 0;
      hole.position.y = curve * 0.02;
    };
    return g;
  }

  /* ---------- Alex ---------- */

  function makeAlex() {
    const SKIN = "#b26b3b", HAIR = "#17120f", SHIRT = "#9a3a16", JEAN = "#24405c", SHOE = "#e9e0d2";
    const root = new T.Group(), hips = new T.Group(), chest = new T.Group(), head = new T.Group();
    root.add(hips);
    // body
    put(hips, facet(loft([[-0.09, 0.135, 0.1], [0, 0.165, 0.115], [0.09, 0.158, 0.108]], 10), JEAN, { seed: 2, jitter: 0.006 }));
    put(hips, chest, 0, 0.06, 0);
    put(chest, facet(loft([[-0.055, 0.176, 0.124], [0.05, 0.168, 0.118], [0.19, 0.186, 0.126, 0.006], [0.32, 0.205, 0.128, 0.004], [0.405, 0.19, 0.112, -0.004], [0.455, 0.115, 0.085, -0.008], [0.475, 0.078, 0.07, -0.006]], 12, 0.86), SHIRT, { seed: 7, jitter: 0.012, shade: 0.09 }));
    put(chest, facet(loft([[0.44, 0.068, 0.064, -0.006], [0.58, 0.062, 0.062, 0.008]], 9), SKIN, { seed: 8 }));
    put(chest, facet(new T.TorusGeometry(0.076, 0.012, 5, 12), "#7a2a10", { seed: 3 }), 0, 0.474, -0.004, Math.PI / 2 - 0.12);
    // head: built at radius 1, then scaled down
    const S = 0.178;
    const skull = (x, y, z, k = 1) => {
      const jaw = y < 0 ? 1 - 0.3 * (-y) ** 1.5 : 1 - 0.06 * y * y;
      return [x * 0.87 * jaw * k, y * 1.13 * k, z * 0.94 * (z > 0 ? 0.97 : 1.02) * k];
    };
    const H = new T.Group();
    H.scale.setScalar(S);
    head.add(H);
    put(chest, head, 0, 0.555, 0.012);
    const base = (d, k) => bend(ico(1, d), (x, y, z) => skull(x, y, z, k));
    H.position.y = 0.175;
    H.add(facet(base(4, 1), SKIN, { seed: 11, shade: 0.045 }));
    const ang = (x, z) => Math.atan2(Math.abs(x), z);
    // trimmed full beard: chin, jaw and sideburns, with a gap for the mouth
    H.add(facet(pick(base(9, 1.05), (x, y, z) => {
      const a = ang(x, z);
      if (a > 1.62) return false;
      const edge = a < 0.3 ? -0.62 : a < 0.62 ? lerp(-0.62, -0.3, (a - 0.3) / 0.32) : lerp(-0.3, 0.12, (a - 0.62) / 0.9);
      return y < edge && y > -1.2;
    }), HAIR, { seed: 12, shade: 0.22, jitter: 0.03, rough: 0.95 }));
    // moustache
    for (const s of [-1, 1]) put(H, facet(loft([[0, 0.05, 0.05], [0.12, 0.075, 0.06], [0.27, 0.055, 0.05], [0.36, 0.03, 0.03]], 6), HAIR, { seed: 14, shade: 0.2 }), s * 0.015, -0.315, 0.915, 0.12, s * 0.42, -s * 1.78);
    // hair: a cap, then swept tufts
    H.add(facet(pick(base(7, 1.075), (x, y, z) => {
      const a = ang(x, z);
      return y > (a < 0.9 ? 0.62 : a < 1.45 ? lerp(0.62, 0.02, (a - 0.9) / 0.55) : lerp(0.02, -0.5, clamp((a - 1.45) / 0.7)));
    }), HAIR, { seed: 15, shade: 0.25, jitter: 0.03, rough: 0.9 }));
    for (let i = 0; i < 90; i++) {
      const u = hash(i + 1), w = hash(i + 101);
      const a = u * Math.PI * 2, up = 0.55 + w * 0.42;
      const r = Math.sqrt(1 - up * up);
      const dir = V(Math.sin(a) * r, up, Math.cos(a) * r);
      const [x, y, z] = skull(dir.x, dir.y, dir.z, 1.0);
      const len = 0.2 + hash(i + 201) * 0.17 + (z > 0.2 ? 0.07 : 0);
      const tuft = facet(new T.ConeGeometry(0.15 + hash(i + 301) * 0.07, len, 4), i % 5 ? HAIR : "#2b211b", { seed: i, shade: 0.2, rough: 0.85 });
      const lean = V(dir.x * 0.75 + 0.32 + (hash(i + 401) - 0.5) * 0.7, 0.85 + dir.y * 0.4, dir.z * 0.7 + 0.18 + (hash(i + 501) - 0.5) * 0.6).normalize();
      tuft.quaternion.setFromUnitVectors(V(0, 1, 0), lean);
      tuft.position.set(x, y, z).add(lean.multiplyScalar(len * 0.32));
      H.add(tuft);
    }
    for (const s of [-1, 1]) {
      put(H, facet(bend(ico(0.2, 1), (x, y, z) => [x * 0.45, y * 1.15, z * 0.8]), SKIN, { seed: 17 }), s * 0.88, -0.02, -0.04, 0, s * 0.35);
      put(H, facet(bend(ico(0.11, 1), (x, y, z) => [x * 0.4, y * 1.2, z * 0.8]), "#96562c", { seed: 18 }), s * 0.95, -0.02, 0, 0, s * 0.35);
    }
    // nose
    const nose = facet(bend(new T.ConeGeometry(0.15, 0.42, 5), (x, y, z) => [x * (1 - y * 0.6), y, z * 1.2 + (y < 0 ? 0.07 : 0)]), "#b8703f", { seed: 19, shade: 0.06 });
    put(H, nose, 0, -0.05, 0.93, -0.18, Math.PI);
    const eyes = [-1, 1].map((s) => put(H, makeEye("#96532a", 0.165, "#4a2a16"), s * 0.335, 0.115, 0.745));
    const brows = [-1, 1].map((s) => {
      const b = new T.Group();
      put(b, facet(loft([[-0.2, 0.03, 0.03], [-0.08, 0.055, 0.04], [0.1, 0.05, 0.04], [0.2, 0.02, 0.03]], 6).rotateZ((s * Math.PI) / 2), HAIR, { seed: 22, shade: 0.2 }));
      return put(H, b, s * 0.35, 0.41, 0.85);
    });
    // glasses
    const rim = new T.Shape();
    const rr = (sh, w, h, r) => { sh.moveTo(-w + r, -h); sh.lineTo(w - r, -h); sh.quadraticCurveTo(w, -h, w, -h + r); sh.lineTo(w, h - r); sh.quadraticCurveTo(w, h, w - r, h); sh.lineTo(-w + r, h); sh.quadraticCurveTo(-w, h, -w, h - r); sh.lineTo(-w, -h + r); sh.quadraticCurveTo(-w, -h, -w + r, -h); };
    rr(rim, 0.3, 0.225, 0.07);
    const hole = new T.Path();
    rr(hole, 0.258, 0.182, 0.05);
    rim.holes.push(hole);
    const black = flat("#14110f", { roughness: 0.35 });
    const specs = new T.Group();
    for (const s of [-1, 1]) {
      const m = new T.Mesh(new T.ExtrudeGeometry(rim, { depth: 0.05, bevelEnabled: false, curveSegments: 4 }), black);
      m.castShadow = true;
      put(specs, m, s * 0.345, 0, 0, 0, s * 0.1);
      const lens = new T.Mesh(new T.PlaneGeometry(0.52, 0.37), new T.MeshPhysicalMaterial({ color: "#cfe4ff", transparent: true, opacity: 0.07, roughness: 0.05 }));
      put(specs, lens, s * 0.345, 0, 0.02, 0, s * 0.1);
      const temple = new T.Mesh(box(0.035, 0.05, 0.98), black);
      put(specs, temple, s * 0.79, 0.06, -0.48, 0, s * -0.2);
    }
    put(specs, new T.Mesh(box(0.12, 0.045, 0.05), black), 0, 0.05, 0.03);
    put(H, specs, 0, 0.1, 0.985);
    const mouth = put(H, makeMouth(0.2, "#94492f"), 0, -0.475, 0.885);
    put(H, facet(loft([[-0.1, 0.24, 0.05], [0.1, 0.27, 0.05]], 8), "#9b572d", { seed: 30, shade: 0.03 }), 0, -0.47, 0.835);

    // arms
    const arm = (s) => {
      const up = new T.Group(), low = new T.Group();
      put(up, facet(loft([[0.05, 0.058, 0.06], [-0.03, 0.08, 0.08], [-0.13, 0.082, 0.082], [-0.185, 0.086, 0.086]], 9), SHIRT, { seed: 31 + s, jitter: 0.008, shade: 0.09 }));
      put(up, facet(loft([[-0.15, 0.05, 0.052], [-0.27, 0.044, 0.046]], 8), SKIN, { seed: 33 + s }));
      put(low, facet(loft([[0.02, 0.044, 0.046], [-0.07, 0.049, 0.05], [-0.2, 0.034, 0.034], [-0.245, 0.028, 0.028]], 8), SKIN, { seed: 35 + s }));
      const hand = makeHand(SKIN, -s);
      const g = makeLimb(up, low, 0.27, 0.245, hand);
      chest.add(g);
      return { g, hand, shoulder: V(s * 0.215, 0.375, -0.004), s };
    };
    const arms = [arm(1), arm(-1)]; // left arm is on +x when facing the camera
    // legs
    const leg = (s) => {
      const up = new T.Group(), low = new T.Group(), foot = new T.Group();
      put(up, facet(loft([[0.05, 0.085, 0.092], [-0.08, 0.092, 0.095], [-0.36, 0.064, 0.068], [-0.43, 0.058, 0.062]], 9), JEAN, { seed: 41 + s, jitter: 0.008, shade: 0.1 }));
      put(low, facet(loft([[0.03, 0.06, 0.064], [-0.12, 0.062, 0.066], [-0.34, 0.056, 0.06], [-0.375, 0.066, 0.07], [-0.41, 0.062, 0.068]], 9), JEAN, { seed: 43 + s, jitter: 0.008, shade: 0.12 }));
      put(foot, facet(loft([[-0.012, 0.056, 0.13, 0.05], [0.02, 0.057, 0.13, 0.05], [0.065, 0.049, 0.095, 0.025], [0.1, 0.044, 0.056, -0.012]], 10), SHOE, { seed: 45, jitter: 0.004, shade: 0.05 }), 0, -0.062, 0);
      put(foot, facet(loft([[-0.085, 0.061, 0.138, 0.05], [-0.06, 0.061, 0.138, 0.05]], 10), "#ffffff", { seed: 46, shade: 0.02 }));
      for (let i = 0; i < 3; i++) put(foot, facet(box(0.05, 0.008, 0.012), "#cfc4b2", { seed: i }), 0, 0.022 - i * 0.014, 0.05 + i * 0.024, 0.6);
      const g = makeLimb(up, low, 0.43, 0.42, foot);
      root.add(g);
      return { g, foot, s };
    };
    const legs = [leg(1), leg(-1)];

    root.userData.pose = (p) => {
      hips.position.set(p.sway * 0.03, 0.905 - p.crouch * 0.1 + p.bob * 0.006, 0);
      hips.rotation.set(0, p.twist * 0.25, -p.sway * 0.05);
      chest.rotation.set(p.lean + p.breath * 0.012, p.twist * 0.5, p.tilt * 0.4);
      head.rotation.set(-p.look[1] * 0.6 + p.nod - p.lean * 0.5, p.look[0] * 0.75 - p.twist * 0.4, p.tilt);
      head.updateMatrix();
      const breath = V(0, p.breath * 0.004, 0);
      arms.forEach((a, i) => {
        const h = p.hands[i];
        const fore = a.g.userData.reach(a.shoulder.clone().add(breath), V(...h.at), V(...(h.pole || [a.s * 0.7, -0.5, -0.7])));
        aim(a.hand, h.f ? V(...h.f) : fore, V(...(h.n || [-a.s, 0, 0.35])));
        a.hand.userData.shape(h.curl ?? 0.35, h.point);
      });
      legs.forEach((l) => {
        const hip = V(l.s * 0.085, -0.04, 0).applyEuler(hips.rotation).add(hips.position);
        const step = p.feet?.[l.s > 0 ? 0 : 1] || [0, 0];
        l.g.userData.reach(hip, V(l.s * 0.115, 0.085 + step[0], 0.012 + step[1]), V(l.s * 0.12, 0, 1));
        l.foot.rotation.set(0, l.s * 0.22, 0);
      });
      eyes.forEach((e) => e.userData.set(p.eyes * (1 - p.blink), p.gaze[0], p.gaze[1]));
      brows.forEach((b, i) => {
        const s = i ? 1 : -1;
        b.position.y = 0.41 + p.brow * 0.1 + (p.oneBrow && s > 0 ? 0.09 : 0);
        b.rotation.z = s * p.angry * 0.42 - s * p.worry * 0.38;
      });
      mouth.userData.set(p.mouth, p.wide, p.smile);
      mouth.position.y = -0.475 - p.mouth * 0.03;
    };
    return root;
  }

  /* ---------- Claude ---------- */

  function makeClaude() {
    const O = "#ec7a12", PETAL = "#e35c10", HOOD = "#14305a", PANT = "#1d2329";
    const root = new T.Group(), body = new T.Group(), head = new T.Group();
    root.add(body);
    // hoodie
    put(body, facet(loft([[0.72, 0.135, 0.105], [0.755, 0.158, 0.122], [0.86, 0.165, 0.128], [1.0, 0.158, 0.12], [1.1, 0.14, 0.102], [1.165, 0.085, 0.075]], 11, 0.88), HOOD, { seed: 51, jitter: 0.012, shade: 0.1 }));
    put(body, facet(loft([[0.7, 0.138, 0.108], [0.735, 0.142, 0.112]], 11, 0.88), "#16304f", { seed: 52 }));
    put(body, facet(loft([[0.775, 0.1, 0.02], [0.85, 0.075, 0.018]], 8, 0.7), "#1a355a", { seed: 53 }), 0, 0, 0.117, -0.05);
    put(body, facet(bend(new T.TorusGeometry(0.098, 0.036, 6, 12), (x, y, z) => [x, y * 0.95, z + (y < 0 ? y * -0.1 : y * 0.35)]), "#214471", { seed: 54, shade: 0.1 }), 0, 1.158, 0.002, Math.PI / 2 - 0.24);
    for (const s of [-1, 1]) {
      put(body, facet(loft([[0, 0.006, 0.006], [-0.1, 0.005, 0.005]], 5), "#14263f"), s * 0.034, 1.118, 0.108, 0.1);
      put(body, facet(loft([[0, 0.008, 0.008], [-0.018, 0.007, 0.007]], 5), O), s * 0.034, 1.02, 0.12);
    }
    const star = new T.Group();
    for (let i = 0; i < 3; i++) put(star, facet(box(0.021, 0.115, 0.012), "#ff7a22", { seed: 55 + i, shade: 0.04 }), 0, 0, 0, 0, 0, (i * Math.PI) / 3);
    put(body, star, 0, 0.955, 0.124, -0.02);
    put(body, facet(loft([[1.13, 0.05, 0.05], [1.24, 0.046, 0.046]], 8), O, { seed: 58 }));
    // head: a faceted disc with two rings of petals
    put(body, head, 0, 1.215, 0.01);
    const F = new T.Group();
    put(head, F, 0, 0.205, 0);
    F.add(facet(bend(ico(0.2, 3), (x, y, z) => [x, y * 0.98, z * (z > 0 ? 0.6 : 0.5)]), O, { seed: 61, shade: 0.05 }));
    const petal = (w, h, d) => bend(ico(1, 2), (x, y, z) => { const n = (y + 1) / 2; const wid = Math.sin(Math.PI * clamp(0.16 + n * 0.8)) ** 0.8; return [x * w * wid, n * h, z * d * wid + n * n * 0.012]; });
    const petals = [];
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (ring ? Math.PI / 8 : 0);
        const hinge = new T.Group();
        hinge.rotation.z = -a;
        const m = facet(petal(ring ? 0.082 : 0.092, ring ? 0.17 : 0.165, 0.034), ring ? "#d95a13" : PETAL, { seed: 70 + ring * 10 + i, shade: 0.09 });
        put(hinge, m, 0, 0.145, ring ? -0.055 : -0.012);
        F.add(hinge);
        petals.push([m, a, ring]);
      }
    }
    const eyes = [-1, 1].map((s) => put(F, makeEye("#cf6310", 0.05, "#1a1310"), s * 0.073, 0.022, 0.083));
    const brows = [-1, 1].map((s) => put(F, facet(box(0.07, 0.011, 0.012), "#a34e0c", { seed: 91 }), s * 0.074, 0.092, 0.115));
    const mouth = new T.Group();
    mouth.scale.setScalar(0.21);
    const mm = makeMouth(0.24, "#a34a10", "#401407");
    mouth.add(mm);
    put(F, mouth, 0, -0.082, 0.112);

    const arm = (s) => {
      const up = new T.Group(), low = new T.Group();
      put(up, facet(loft([[0.045, 0.045, 0.05], [-0.03, 0.062, 0.062], [-0.2, 0.058, 0.058], [-0.225, 0.054, 0.054]], 8), HOOD, { seed: 81 + s, jitter: 0.008, shade: 0.1 }));
      put(low, facet(loft([[0.03, 0.055, 0.055], [-0.08, 0.06, 0.06], [-0.175, 0.05, 0.05], [-0.19, 0.04, 0.04], [-0.215, 0.04, 0.04]], 8), HOOD, { seed: 83 + s, jitter: 0.008, shade: 0.1 }));
      const hand = makeHand(O, -s);
      hand.scale.setScalar(1.12);
      const g = makeLimb(up, low, 0.225, 0.215, hand);
      body.add(g);
      return { g, hand, shoulder: V(s * 0.16, 1.075, 0), s };
    };
    const arms = [arm(1), arm(-1)];
    const legs = [1, -1].map((s) => {
      const up = new T.Group(), low = new T.Group(), foot = new T.Group();
      put(up, facet(loft([[0.06, 0.066, 0.07], [-0.1, 0.066, 0.07], [-0.31, 0.05, 0.052]], 8), PANT, { seed: 85 + s, shade: 0.12 }));
      put(low, facet(loft([[0.02, 0.05, 0.052], [-0.2, 0.046, 0.048], [-0.235, 0.056, 0.058], [-0.275, 0.055, 0.057]], 8), PANT, { seed: 87 + s, shade: 0.12 }));
      put(foot, facet(loft([[-0.035, 0.048, 0.1, 0.035], [0.0, 0.05, 0.1, 0.035], [0.045, 0.043, 0.07, 0.015], [0.075, 0.038, 0.045, -0.005]], 9), "#1c3350", { seed: 89, shade: 0.08 }), 0, -0.03, 0);
      put(foot, facet(loft([[-0.085, 0.052, 0.107, 0.035], [-0.062, 0.053, 0.108, 0.035]], 9), "#ff7a22", { seed: 90, shade: 0.04 }));
      const g = makeLimb(up, low, 0.31, 0.29, foot);
      body.add(g);
      return { g, foot, s };
    });
    root.userData.pose = (p) => {
      body.position.set(0, p.float, 0);
      body.rotation.set(p.lean, p.twist * 0.4, p.tilt * 0.25);
      head.rotation.set(-p.look[1] * 0.5 + p.nod, p.look[0] * 0.7, p.tilt);
      petals.forEach(([m, a, ring]) => { m.rotation.x = (ring ? -0.16 : 0.02) + Math.sin(p.t * 1.7 + a * 2 + ring) * 0.035 + p.flare * 0.3; });
      arms.forEach((a, i) => {
        const h = p.hands[i];
        const fore = a.g.userData.reach(a.shoulder, V(...h.at), V(...(h.pole || [a.s * 0.8, -0.5, -0.5])));
        aim(a.hand, h.f ? V(...h.f) : fore, V(...(h.n || [-a.s, 0, 0.35])));
        a.hand.userData.shape(h.curl ?? 0.25, h.point);
      });
      legs.forEach((l) => {
        const dangle = Math.sin(p.t * 1.3 + l.s) * 0.02;
        l.g.userData.reach(V(l.s * 0.065, 0.7, 0), V(l.s * 0.095, 0.125 + (l.s > 0 ? 0.03 : 0), -0.03 + dangle), V(l.s * 0.1, 0, 1));
        l.foot.rotation.set(0.42, l.s * 0.25, 0);
      });
      eyes.forEach((e) => e.userData.set(p.eyes * (1 - p.blink), p.gaze[0], p.gaze[1]));
      brows.forEach((b, i) => { b.position.y = 0.09 + (i ? p.oneBrow * 0.026 : 0) + p.brow * 0.015; b.rotation.z = i ? -p.oneBrow * 0.22 : 0; });
      mm.userData.set(p.mouth, p.wide, p.smile);
    };
    return root;
  }

  /* ---------- the room ---------- */

  function screenTexture(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    return { c, x: c.getContext("2d"), tex };
  }

  function makeRoom(scene) {
    const wall = "#0f2756";
    put(scene, facet(new T.PlaneGeometry(7, 4.4, 9, 6), wall, { shade: 0.05, jitter: 0.03 }), 0, 2.2, -1.9);
    put(scene, facet(new T.PlaneGeometry(5, 4.4, 6, 6), "#0d2149", { shade: 0.05, jitter: 0.03 }), -2.5, 2.2, 0.4, 0, Math.PI / 2);
    put(scene, facet(new T.PlaneGeometry(5, 4.4, 6, 6), "#0d2149", { shade: 0.05, jitter: 0.03 }), 2.5, 2.2, 0.4, 0, -Math.PI / 2);
    for (let i = 0; i < 16; i++) put(scene, facet(box(0.45, 0.04, 6), i % 3 ? "#5b3823" : "#6a4229", { shade: 0.05, seed: i }), -3.4 + i * 0.452, -0.02, 0.4);
    put(scene, facet(box(7, 0.12, 0.05), "#0d1a33"), 0, 0.06, -1.87);
    // rug
    put(scene, facet(new T.CylinderGeometry(1.12, 1.14, 0.022, 14), "#23406b", { shade: 0.05 }), 0, 0.011, 0.25);
    put(scene, facet(new T.CylinderGeometry(0.94, 0.94, 0.026, 14), "#c9622a", { shade: 0.05 }), 0, 0.012, 0.25);
    put(scene, facet(new T.CylinderGeometry(0.86, 0.86, 0.03, 14), "#1b3358", { shade: 0.05 }), 0, 0.012, 0.25);
    // window with a night city
    const win = new T.Group();
    put(win, new T.Mesh(new T.PlaneGeometry(0.9, 1.35), new T.MeshBasicMaterial({ color: "#1c3d78" })));
    for (let i = 0; i < 9; i++) {
      const h = 0.25 + hash(i + 3) * 0.55;
      put(win, new T.Mesh(new T.PlaneGeometry(0.1, h), new T.MeshBasicMaterial({ color: "#0c1a36" })), -0.4 + i * 0.1, -0.675 + h / 2, 0.005);
      for (let j = 0; j < 7; j++) if (hash(i * 9 + j) > 0.45) put(win, new T.Mesh(new T.PlaneGeometry(0.02, 0.028), new T.MeshBasicMaterial({ color: hash(i + j * 3) > 0.5 ? "#ffd38a" : "#8fc1ff" })), -0.425 + i * 0.1 + (j % 2) * 0.045, -0.62 + (j * h) / 8, 0.008);
    }
    for (const [w, h, x, y] of [[1, 0.06, 0, 0.7], [1, 0.08, 0, -0.7], [0.06, 1.44, -0.48, 0], [0.06, 1.44, 0.48, 0], [0.035, 1.36, 0, 0]]) put(win, facet(box(w, h, 0.07), "#6b4630", { shade: 0.06 }), x, y, 0.02);
    put(scene, win, -1.62, 1.75, -1.86);
    // shelf with books and a plant
    const shelf = new T.Group();
    for (const y of [0, 0.46]) {
      put(shelf, facet(box(0.95, 0.04, 0.24), "#6b4229"), 0, y, 0);
      let x = -0.42;
      for (let i = 0; x < (y ? 0.1 : 0.36); i++) {
        const w = 0.035 + hash(i + y * 40) * 0.035, h = 0.2 + hash(i + 20 + y * 40) * 0.12;
        put(shelf, facet(box(w, h, 0.16), ["#c4572a", "#2d5c8f", "#e0a03a", "#3f7a66", "#8a3b2a", "#d9cdb8"][Math.floor(hash(i + 7 + y * 30) * 6)], { shade: 0.05, seed: i }), x + w / 2, y + 0.02 + h / 2, 0);
        x += w + 0.006;
      }
    }
    const plant = new T.Group();
    put(plant, facet(loft([[0, 0.06, 0.06], [0.11, 0.08, 0.08]], 8), "#d9cdb8"));
    for (let i = 0; i < 16; i++) put(plant, facet(bend(ico(1, 1), (x, y, z) => [x * 0.035, (y + 1) * 0.09, z * 0.012]), i % 2 ? "#3f8a55" : "#2f6d45", { seed: i, shade: 0.12 }), 0, 0.11, 0, 0.35 + hash(i) * 0.75, (i / 16) * Math.PI * 2, 0).rotation.order = "YXZ";
    put(shelf, plant, 0.28, 0.48, 0);
    put(scene, shelf, 1.62, 1.45, -1.76);
    // floor plant
    const big = new T.Group();
    put(big, facet(loft([[0, 0.14, 0.14], [0.3, 0.19, 0.19]], 9), "#c4572a"));
    for (let i = 0; i < 18; i++) { const m = facet(bend(ico(1, 1), (x, y, z) => [x * 0.09, (y + 1) * 0.32, z * 0.02 - (y + 1) ** 2 * 0.05]), i % 2 ? "#2f7a4c" : "#245f3c", { seed: i, shade: 0.12 }); m.rotation.order = "YXZ"; put(big, m, 0, 0.28, 0, -0.15 - hash(i) * 0.6, i * 2.4); m.rotation.order = "YXZ"; }
    put(scene, big, -1.72, 0, -1.3);

    // wall monitor
    const wallScreen = screenTexture(1200, 760);
    const mon = new T.Group();
    put(mon, facet(box(1.86, 1.2, 0.06), "#0a0f1c", { shade: 0.02, rough: 0.4 }));
    put(mon, new T.Mesh(new T.PlaneGeometry(1.78, 1.127), new T.MeshBasicMaterial({ map: wallScreen.tex, toneMapped: false })), 0, 0, 0.032);
    put(scene, mon, 0.02, 2.45, -1.82);

    // standing desk with a laptop, mug and lamp
    const desk = new T.Group();
    put(desk, facet(box(1.25, 0.05, 0.55), "#8a5630", { shade: 0.05 }), 0, 1.0, 0);
    for (const s of [-1, 1]) { put(desk, facet(box(0.06, 0.98, 0.06), "#222b3a"), s * 0.54, 0.49, 0); put(desk, facet(box(0.08, 0.04, 0.5), "#222b3a"), s * 0.54, 0.02, 0); }
    const lap = new T.Group();
    put(lap, facet(box(0.42, 0.018, 0.28), "#9aa6b8", { shade: 0.03, rough: 0.4, metal: 0.3 }), 0, 0.009, 0.0);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) put(lap, facet(box(0.027, 0.006, 0.027), "#1b2230", { shade: 0.03 }), -0.165 + k * 0.033, 0.02, -0.075 + r * 0.034);
    put(lap, facet(box(0.12, 0.003, 0.07), "#7f8b9d"), 0, 0.019, 0.095);
    const lid = new T.Group();
    put(lid, facet(box(0.42, 0.28, 0.012), "#8d99ab", { shade: 0.03, rough: 0.4, metal: 0.3 }), 0, 0.14, -0.007);
    const lapScreen = screenTexture(900, 590);
    put(lid, new T.Mesh(new T.PlaneGeometry(0.4, 0.262), new T.MeshBasicMaterial({ map: lapScreen.tex, toneMapped: false })), 0, 0.141, 0.0005);
    put(lap, lid, 0, 0.015, -0.14, -0.28);
    put(desk, lap, 0.02, 1.025, 0.04);
    const mug = new T.Group();
    put(mug, facet(loft([[0, 0.034, 0.034], [0.09, 0.038, 0.038]], 10), "#f0e6d4", { shade: 0.03 }));
    put(mug, facet(new T.CylinderGeometry(0.033, 0.033, 0.004, 10), "#3a2114"), 0, 0.089, 0);
    put(mug, facet(new T.TorusGeometry(0.026, 0.007, 5, 10), "#f0e6d4"), 0.044, 0.045, 0);
    put(desk, mug, 0.36, 1.025, 0.12);
    put(scene, desk, 0.02, 0, -0.62);
    return { wallScreen, lapScreen, desk, lap };
  }

  function lights(scene) {
    scene.add(new T.HemisphereLight("#9db8ff", "#3a2417", 0.8));
    const key = new T.SpotLight("#ffe2bd", 40, 9, 0.62, 0.65, 1.7);
    key.position.set(-1.7, 3.5, 2.9);
    key.target.position.set(0, 1.0, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 5;
    scene.add(key, key.target);
    const rim = new T.SpotLight("#5fa0ff", 34, 8, 0.8, 0.8, 1.7);
    rim.position.set(1.9, 2.9, -1.3);
    rim.target.position.set(-0.1, 1.2, 0.2);
    scene.add(rim, rim.target);
    const rim2 = new T.PointLight("#ff8a3c", 3.2, 4, 1.8);
    rim2.position.set(-1.25, 1.9, -0.95);
    scene.add(rim2);
    const lamp = new T.PointLight("#ffb765", 2.4, 3, 1.7);
    lamp.position.set(-0.36, 1.38, -0.68);
    scene.add(lamp);
    const fill = new T.DirectionalLight("#ffe9d2", 0.55);
    fill.position.set(0.8, 1.6, 4);
    scene.add(fill);
  }

  /* ---------- the player ---------- */

  const HANDS = {
    rest: { at: [0.25, -0.08, 0.05], curl: 0.35 },
    explain: { at: [0.27, 0.18, 0.27], curl: 0.12, f: [0.25, 0.35, 0.9], n: [-0.4, 0.9, 0.1] },
    shrug: { at: [0.4, 0.2, 0.17], curl: 0.05, f: [0.85, 0.15, 0.45], n: [0, 1, 0.1] },
    hip: { at: [0.215, 0.0, 0.035], curl: 0.55, pole: [1, 0, -0.45], f: [-0.75, -0.55, 0.3], n: [-0.5, 0.2, -0.8] },
    point: { at: [0.2, 0.3, 0.34], curl: 0.95, point: true, f: [0.35, 0.2, 0.9], n: [-0.7, -0.6, 0] },
    up: { at: [0.23, 0.44, 0.24], curl: 0.95, point: true, f: [0, 1, 0.12], n: [0, -0.1, 1] },
    face: { at: [0.07, 0.6, 0.22], curl: 0.25, f: [-0.45, 0.85, 0.1], n: [-0.1, 0.05, -1], pole: [0.8, -0.9, 0.3] },
    cross: { at: [-0.07, 0.19, 0.2], curl: 0.4, f: [-1, 0.12, 0.1], n: [0.1, 0, -1], pole: [0.7, -0.7, 0.1] },
  };
  /** A named hand position, mirrored for the other side. */
  function hand(name, side, dy = 0) {
    const h = typeof name === "string" ? HANDS[name] || HANDS.rest : name;
    const flip = (a) => a && [a[0] * side, a[1], a[2]];
    const at = flip(h.at);
    return { ...h, at: [at[0], at[1] + dy, at[2]], f: flip(h.f), n: flip(h.n), pole: flip(h.pole) };
  }
  const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  function mixHand(a, b, k) {
    const dir = (x, y) => (x && y ? mix3(x, y, k) : k < 0.5 ? x : y);
    return { at: mix3(a.at, b.at, k), f: dir(a.f, b.f), n: dir(a.n, b.n), pole: dir(a.pole, b.pole), curl: lerp(a.curl ?? 0.35, b.curl ?? 0.35, k), point: k < 0.5 ? a.point : b.point };
  }

  const MOOD = {
    calm: { eyes: 0.8, brow: 0, angry: 0, worry: 0, smile: 0.25, oneBrow: 0 },
    happy: { eyes: 0.72, brow: 0.35, angry: 0, worry: 0, smile: 1, oneBrow: 0 },
    curious: { eyes: 0.95, brow: 0.5, angry: 0, worry: 0.2, smile: 0.1, oneBrow: 1 },
    annoyed: { eyes: 0.6, brow: -0.45, angry: 1, worry: 0, smile: -0.4, oneBrow: 0 },
    shocked: { eyes: 1.15, brow: 1.1, angry: 0, worry: 0.7, smile: -0.2, oneBrow: 0 },
    firm: { eyes: 0.74, brow: -0.15, angry: 0.55, worry: 0, smile: 0, oneBrow: 0 },
    deadpan: { eyes: 0.42, brow: 0, angry: 0, worry: 0, smile: 0, oneBrow: 0 },
    smug: { eyes: 0.34, brow: 0, angry: 0, worry: 0, smile: 0.6, oneBrow: 1 },
    alert: { eyes: 0.85, brow: 0.8, angry: 0, worry: 0, smile: 0, oneBrow: 0 },
  };

  /**
   * data = { fps, beats: [{ start, end, speaker, cam: { from, to, at, atTo, fov }, alex: {...}, claude: {...}, screen, laptop }], mouth: { alex: [...], claude: [...] }, draw }
   * Each character part: { x, z, turn, mood, look: [x, y], hands: [left, right], lean, crouch, ... }
   */
  window.Studio3D = function (canvas, data) {
    const W = canvas.width, H = canvas.height;
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    const scene = new T.Scene();
    scene.background = new T.Color("#070f20");
    scene.fog = new T.Fog("#0a1730", 5.5, 11);
    const cam = new T.PerspectiveCamera(30, W / H, 0.05, 40);
    const room = makeRoom(scene);
    lights(scene);
    const lak = makeAlex(), cla = makeClaude();
    scene.add(lak, cla);

    const beatAt = (t) => { let i = data.beats.findIndex((b) => t < b.end); return i < 0 ? data.beats.length - 1 : i; };
    const envelope = (list, t) => { const f = t * data.fps, i = Math.floor(f); return lerp(list?.[i]?.[0] || 0, list?.[i + 1]?.[0] || 0, f - i); };
    const wideOf = (list, t) => list?.[Math.round(t * data.fps)]?.[1] || 0;
    const blinkAt = (t, seed) => { const cyc = 2.9, i = Math.floor(t / cyc), at = i * cyc + 0.5 + hash(i + seed) * 1.8; return 1 - smooth(Math.abs(t - at) / 0.085); };

    function state(who, t) {
      const i = beatAt(t);
      const b = data.beats[i][who], a = (data.beats[i - 1] || data.beats[i])[who];
      // Within a beat, steps change the pose part-way: [{ at: seconds after the beat starts, ...changes }]
      let from = { ...a, ...(a.steps || []).reduce((s, x) => ({ ...s, ...x }), {}) }, to = b, t0 = data.beats[i].start;
      if (data.beats[i].cut && !b.carry) from = b;
      for (const s of b.steps || []) if (t >= data.beats[i].start + s.at) { from = to; to = { ...to, ...s }; t0 = data.beats[i].start + s.at; }
      return { from, to, k: clamp((t - t0) / (to.time || 0.34)), i };
    }

    function character(model, who, t) {
      const s = state(who, t);
      const k = smooth(s.k), sp = spring(s.k);
      const num = (key, d = 0, e = k) => lerp(s.from[key] ?? d, s.to[key] ?? d, e);
      const pair = (key, e = k) => mix3(s.from[key] || [0, 0], s.to[key] || [0, 0], e);
      const me = who === "claude";
      const seed = me ? 40 : 10;
      const talk = envelope(data.mouth[who], t);
      const ma = MOOD[s.from.mood] || MOOD[me ? "deadpan" : "calm"], mb = MOOD[s.to.mood] || MOOD[me ? "deadpan" : "calm"];
      const mood = Object.fromEntries(Object.keys(ma).map((key) => [key, lerp(ma[key], mb[key], sp)]));
      const energy = me ? 0.25 : 1;
      // Hands beat with the voice, so talking looks like talking.
      const beatHand = talk * 0.045 * energy;
      const ha = s.from.hands || ["rest", "rest"], hb = s.to.hands || ["rest", "rest"];
      const off = me ? 0.7 : 0;
      const px = num("x"), pz = num("z"), turn = num("turn");
      // A hand can be sent to a point in the room, such as a laptop key.
      const local = (w) => { const dx = w[0] - px, dz = w[2] - pz, c = Math.cos(turn), n = Math.sin(turn); return [dx * c - dz * n, w[1] - (me ? 0 : 0.965), dx * n + dz * c]; };
      const mk = (n, sd, idx) => { if (n.world) return { ...n, at: local(n.world) }; const h = hand(n, sd, off + beatHand * (idx ? 1 : 0.7)); h.at[0] += noise(t * 0.9, seed + idx) * 0.008; h.at[2] += noise(t * 0.8, seed + 5 + idx) * 0.008; return h; };
      const look = pair("look");
      model.position.set(px, 0, pz);
      model.rotation.y = turn;
      model.userData.pose({
        t, look: [look[0] + noise(t * 0.5, seed) * 0.05, look[1] + noise(t * 0.45, seed + 2) * 0.04],
        gaze: pair("gaze", smooth(s.k * 2.2)), nod: talk * 0.05 * energy + noise(t * 1.6, seed + 3) * 0.012 * energy + num("nod"),
        tilt: num("tilt", 0, sp) + noise(t * 0.4, seed + 4) * 0.02, lean: num("lean"), twist: num("twist"), crouch: num("crouch"),
        sway: num("sway") + Math.sin(t * 0.9) * 0.22 * energy, bob: talk * energy, breath: Math.sin(t * 1.9 + seed),
        hands: [mixHand(mk(ha[0], 1, 0), mk(hb[0], 1, 0), sp), mixHand(mk(ha[1], -1, 1), mk(hb[1], -1, 1), sp)],
        feet: s.to.walk && s.k < 1 ? [0, 1].map((n) => { const ph = s.k * s.to.walk * Math.PI * 2 + n * Math.PI; return [Math.max(0, Math.sin(ph)) * 0.09, -Math.cos(ph) * 0.13 * Math.sin(Math.PI * clamp(s.k))]; }) : null,
        blink: s.to.stare ? 0 : clamp(Math.max(blinkAt(t, seed), num("shut"))), mouth: talk * (me ? 0.62 : 0.9), wide: wideOf(data.mouth[who], t),
        float: 0.11 + Math.sin(t * 1.45) * 0.028 + num("rise"), flare: num("flare", 0, sp), ...mood,
      });
    }

    const at = new T.Vector3();
    return {
      render(t) {
        t = clamp(t, 0, data.beats[data.beats.length - 1].end - 0.001);
        const i = beatAt(t), b = data.beats[i], c = b.cam;
        const k = smooth((t - b.start) / Math.max(0.3, (b.end - b.start) * (c.ease || 1)));
        const p = mix3(c.from, c.to || c.from, k), q = mix3(c.at, c.atTo || c.at, k);
        cam.position.set(p[0] + noise(t * 0.35, 1) * 0.012, p[1] + noise(t * 0.3, 2) * 0.01, p[2]);
        cam.lookAt(at.set(q[0], q[1], q[2]));
        cam.rotateZ((c.roll || 0) * k);
        cam.fov = lerp(c.fov || 30, c.fovTo || c.fov || 30, k);
        cam.updateProjectionMatrix();
        character(lak, "alex", t);
        character(cla, "claude", t);
        data.draw.wall(room.wallScreen.x, room.wallScreen.c, b, t - b.start, t);
        data.draw.laptop(room.lapScreen.x, room.lapScreen.c, b, t - b.start, t);
        room.wallScreen.tex.needsUpdate = room.lapScreen.tex.needsUpdate = true;
        renderer.render(scene, cam);
      },
    };
  };
})();
