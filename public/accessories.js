// Аксесуари: кожен робот впізнається за силуетом. Антена з маячком завжди лишається видимою, екран обличчя й бейдж вільні.
const { sin, cos, abs, max, PI } = Math;
const mix = (a, b, k) => a + (b - a) * k;

export const LOOKS = [
  { main: true, shell: '#f1efe8', accent: '#e8803f', accessory: 'sun' },
  { shell: '#e4ebea', accent: '#2f9fa0', accessory: 'cat', lady: true },
  { shell: '#f0e0cf', accent: '#d8483f', accessory: 'propeller' },
  { shell: '#3a4046', accent: '#6fa3d8', accessory: 'gentleman' },
  { shell: '#e6ead9', accent: '#6d9a45', accessory: 'sprout' },
  { shell: '#dcdcec', accent: '#6a56b8', accessory: 'wizard' },
  { shell: '#d3b48f', accent: '#8c3f2f', accessory: 'viking' },
  { shell: '#c4d3d6', accent: '#e39a2d', accessory: 'jetpack' },
  { shell: '#f3e9e2', accent: '#d8587a', accessory: 'ponytail', lady: true },
  { shell: '#e2e6f0', accent: '#8a5cc2', accessory: 'bob', lady: true },
  { shell: '#f4e7d2', accent: '#2f9a8a', accessory: 'buns', lady: true },
];
/** Ремонтна бригада. */
export const CREW = [
  { shell: '#e9e6dc', accent: '#f2b21f', accessory: 'mechanic-lamp', suit: '#2f5f9e' },
  { shell: '#cfd6d8', accent: '#f2b21f', accessory: 'mechanic-ears', suit: '#2f5f9e' },
  { shell: '#efdccb', accent: '#f2b21f', accessory: 'mechanic-tail', suit: '#2f5f9e', lady: true },
];

export function accessorize(kind, { head, torso }, accent, kit) {
  const { hoop, hull, around, THREE, HEAD, eggZ, headZ, pebble, turned, tube, ring, ball, grid, Parts, SHELL, RUBBER, GLASS, METAL, CLOTH, LED, FRAME, DARK, IRON } = kit;
  const tone = (k, c = accent) => new THREE.Color(c).multiplyScalar(k);
  // Точка на шоломі: t = кут (−PI/2 потилиця), y відносно центра голови, off = відступ назовні.
  const onHead = (t, y, off) => {
    const k = max(0, 1 - abs(y / HEAD.b) ** HEAD.n) ** (1 / HEAD.n), dx = cos(t), dz = sin(t), r = (abs(dx / HEAD.a) ** HEAD.n + abs(dz / HEAD.c) ** HEAD.n) ** (-1 / HEAD.n);
    return [dx * (r * k + off * Math.min(1, k * 3)), HEAD.y + y + off * (1 - k), dz * (r * k + off * Math.min(1, k * 3))];
  };
  // Край шапки спереду вищий за екран, ззаду опускається на потилицю.
  const edge = (t, front, back) => mix(back, front, 1 - ((1 - sin(t)) / 2) ** 1.7);
  const cap = (front, back, off, { a = 0, b = PI * 2, rows = 9, seg = 40 } = {}) => grid(rows, seg, (i, j) => { const t = -(a + (b - a) * j / seg) - PI / 2; return onHead(t, mix(edge(t, front, back), HEAD.b * .999, sin((1 - i / rows) * PI / 2)), off); });
  const band = (front, back, h, off, seg = 56) => grid(6, seg, (i, j) => { const t = -j / seg * PI * 2 - PI / 2, u = i / 6 * 2 - 1; return onHead(t, edge(t, front, back) - u * h, off * (1 - abs(u) ** 4 * .6)); });
  // Конічний хід уздовж кривої: роги, капелюх, листя.
  const horn = (pts, radii, seg = 20, side = 12) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), f = c.computeFrenetFrames(seg), r = new THREE.SplineCurve(radii.map((v, i) => new THREE.Vector2(i, v)));
    return grid(seg, side, (i, j) => { const p = c.getPoint(i / seg), a = -j / side * PI * 2, k = max(.0005, r.getPoint(i / seg).y), n = f.normals[i], m = f.binormals[i]; return [0, 1, 2].map((q) => p.getComponent(q) + (n.getComponent(q) * cos(a) + m.getComponent(q) * sin(a)) * k); });
  };
  const star = (r, depth, points = 5, inner = .45) => {
    const s = new THREE.Shape(); for (let i = 0; i < points * 2; i++) { const a = i / points * PI + PI / 2, q = i % 2 ? r * inner : r; s[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); } s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), index = Array.from({ length: g.attributes.position.count }, (_, i) => i); g.setIndex(index); return g;
  };
  const arcAt = (a, off) => { const x = cos(a), y = sin(a), r = (abs(x / (HEAD.a + off)) ** HEAD.n + abs(y / (HEAD.b + off)) ** HEAD.n) ** (-1 / HEAD.n); return [x * r, HEAD.y + y * r]; };

  if (kind === 'sun') {
    // Корона-сонце: промені різної довжини, антена стає найдовшим із них.
    const rays = [[30, .075], [43, .115], [55, .085], [67, .125], [79, .08], [101, .1], [113, .12], [125, .078], [137, .12], [150, .08]];
    head.add(tube(Array.from({ length: 25 }, (_, i) => { const [x, y] = arcAt(PI * (.13 + .74 * i / 24), .002); return [x, y, -.05]; }), .011, 48, 8), tone(.8), SHELL, {});
    for (const [deg, len] of rays) {
      const a = deg * PI / 180, [x, y] = arcAt(a, len / 2 - .004);
      head.add(pebble(.0145, len / 2 + .008, .011, 2.4, 12, 10), accent, SHELL, { rot: [0, 0, a - PI / 2], at: [x, y, -.05] });
      head.add(pebble(.0045, len * .32, .0118, 2.6, 8, 8), '#ffb469', LED, { rot: [0, 0, a - PI / 2], at: [x, y, -.05] });
    }
    // Той самий знак на спині, на темному диску поверх решітки.
    torso.add(pebble(.046, .046, .006, 2, 28, 10), DARK, FRAME, { at: [0, .326, -.187] });
    for (let i = 0; i < 11; i++) { const a = i / 11 * PI * 2, l = .026 + (i * 7 % 5) * .002; torso.add(pebble(.0036, l / 2, .003, 2.4, 8, 6), accent, LED, { rot: [0, 0, a - PI / 2], at: [cos(a) * (l / 2 + .004), .326 + sin(a) * (l / 2 + .004), -.194] }); }
    return null;
  }
  if (kind === 'cat') {
    head.add(tube(Array.from({ length: 21 }, (_, i) => { const [x, y] = arcAt(PI * (.11 + .78 * i / 20), .008); return [x, y, 0]; }), .0125, 48, 8), DARK, RUBBER, { scale: [1, 1, 1.7] });
    for (const s of [-1, 1]) {
      const a = PI / 2 - s * .62, [x, y] = arcAt(a, .024), rot = [0, 0, -s * .38];
      head.add(turned([[0, -.012], [.056, -.01], [.058, .004], [.044, .046], [.022, .092], [.008, .112], [0, .115]], 28, 16), accent, SHELL, { scale: [1, 1, .42], rot, at: [x, y, 0] });
      head.add(turned([[0, 0], [.036, .002], [.028, .034], [.012, .068], [0, .078]], 20, 10), '#ff8fb4', LED, { scale: [1, 1, .3], rot, at: [x + s * .002, y + .01, .016] });
      head.add(turned([[.05, 0], [.088, 0], [.096, .01], [.096, .026], [.086, .036], [.05, .036]], 34, 0), accent, SHELL, { rot: [0, 0, -s * PI / 2], at: [s * .222, HEAD.y, 0] });
    }
    head.add(tube([[-.262, .16, .03], [-.258, .1, .11], [-.2, .05, .2], [-.125, .04, .238]], .006, 18, 6), DARK, METAL).add(pebble(.024, .014, .014, 2.2, 12, 8), accent, LED, { at: [-.115, .04, .24] });
    return null;
  }
  if (kind === 'propeller') {
    const colours = [accent, '#f3c742', '#3f7fc4', accent, '#f3c742', '#3f7fc4'];
    colours.forEach((c, i) => head.add(cap(.172, .06, .017, { a: i / 6 * PI * 2, b: (i + 1) / 6 * PI * 2, seg: 10 }), c, CLOTH));
    head.add(band(.17, .056, .011, .025), tone(.8), CLOTH);
    head.add(turned([[0, 0], [.024, 0], [.02, .012], [.011, .03], [0, .03]], 18, 0), '#f3c742', SHELL, { at: [0, .4, 0] });
    const p = new Parts();
    p.add(turned([[0, -.012], [.017, -.01], [.019, 0], [.013, .012], [0, .014]], 18, 0), '#f3c742', SHELL);
    for (const s of [-1, 1]) p.add(pebble(.068, .0045, .025, 2.3, 22, 8), s > 0 ? accent : '#3f7fc4', SHELL, { rot: [s * .42, 0, 0], at: [s * .078, 0, 0] });
    return { spin: { geometry: p.build(), at: [0, .446, 0], speed: 7 } };
  }
  // Зачіска: шапка волосся, чубчик пасмами й хвіст, усе з гладкого пластику, як у іграшки.
  const hairCap = (c, back = -.03, off = .02) => head.add(cap(.176, back, off, { rows: 10, seg: 44 }), c, SHELL);
  const fringe = (c, from, list) => list.forEach(([t, y, r]) => head.add(horn([from, onHead(mix(from[3] ?? PI / 2, t, .55), .172, .026), onHead(t, y, .026)].map((q) => q.slice(0, 3)), [r * .7, r, .003], 14, 9), c, SHELL));
  const tail = (c, k = 1) => { // хвіст із пружною дугою, складений із трьох пасом
    for (const [x, d, r] of [[0, 0, 1], [-.03, .012, .72], [.03, .012, .72]]) head.add(horn([[x * .3, .33, -.17], [x, .375, -.245 - d], [x * 1.2, .3, -.32 - d * k], [x * 1.3, .17, -.325], [x, .06, -.27 - d], [x * .4, .035, -.235]], [.03, .05, .06, .054, .03, .002].map((v) => v * r * k), 26, 12), c, SHELL);
    head.add(ring(.036, .015, 8, 26), accent, CLOTH, { rot: [-.5, 0, 0], at: [0, .35, -.198] });
  };
  const earrings = (c = '#e7b84a') => { for (const s of [-1, 1]) head.add(ball(.0125, 14, 10), c, METAL, { at: [s * .243, HEAD.y - .1, .006] }).add(ring(.007, .0018, 5, 12), c, METAL, { rot: [0, PI / 2, 0], at: [s * .243, HEAD.y - .083, .006] }); };

  if (kind.startsWith('mechanic')) {
    // Будівельна каска: низ піднятий над екраном і опущений на потилицю, козирок, ребра жорсткості, темна підкладка.
    const yellow = accent, TOP = .47, low = (t) => mix(.268, .357, ((1 + sin(t)) / 2) ** 1.25), rim = (t) => { const x = cos(t), z = sin(t); return (abs(x / .226) ** 2.3 + abs(z / .212) ** 2.3) ** (-1 / 2.3); };
    const at = (t, u, off = 0) => { const a = u * PI / 2, r = rim(t) * cos(a) ** .62 + off * cos(a), y = mix(low(t), TOP, sin(a) ** .92) + off * sin(a); return [cos(t) * r, y, sin(t) * r - .004]; };
    const turnAt = (j, seg) => -j / seg * PI * 2 - PI / 2;
    head.add(grid(14, 48, (i, j) => at(turnAt(j, 48), 1 - i / 14)), yellow, SHELL);
    const lip = (t) => .012 + .068 * max(0, sin(t)) ** 2.2, brim = (y, flip) => grid(5, 56, (i, j) => { const t = turnAt(flip ? 56 - j : j, 56), u = i / 5, r = mix(rim(t) - .05, rim(t) + lip(t), u); return [cos(t) * r, low(t) + y - .02 * u * u * max(0, sin(t)), sin(t) * r - .004]; });
    head.add(brim(.005), yellow, SHELL).add(brim(-.004, true), tone(.55, yellow), SHELL);
    head.add(tube(Array.from({ length: 48 }, (_, j) => { const t = j / 48 * PI * 2, r = rim(t) + lip(t); return [cos(t) * r, low(t) - .02 * max(0, sin(t)), sin(t) * r - .004]; }), .0055, 90, 7, true), tone(.9, yellow), SHELL);
    for (const x of [-.062, 0, .062]) head.add(tube(Array.from({ length: 17 }, (_, i) => { const v = i / 16 * 2 - 1, z = v * .168, k = max(0, 1 - (abs(x) / .226) ** 2.3 - (abs(z) / .212) ** 2.3) ** .42; return [x, mix(.352, TOP + .004, k) - (v < 0 ? .018 * v * v : 0), z - .004]; }), x ? .0085 : .013, 30, 8), tone(.94, yellow), SHELL);
    head.add(tube(Array.from({ length: 40 }, (_, j) => { const t = j / 40 * PI * 2, r = rim(t) + .003; return [cos(t) * r, low(t) + .016, sin(t) * r - .004]; }), .005, 70, 6, true), '#2b3035', RUBBER);
    if (kind === 'mechanic-lamp') {
      const o = { rot: [PI / 2 - .22, 0, 0], at: [0, .408, .196] };
      head.add(turned([[0, -.01], [.03, -.01], [.034, 0], [.034, .022], [.028, .026], [0, .02]], 26, 0), '#22272b', FRAME, o).add(turned([[0, .0225], [.026, .0255], [0, .031]], 22, 0), '#fff3cf', LED, o);
    }
    if (kind === 'mechanic-ears') {
      head.add(tube(Array.from({ length: 21 }, (_, i) => { const a = PI * i / 20, c = cos(a); return [Math.sign(c) * abs(c) ** .72 * .268, .215 + sin(a) ** .72 * .285, -.012]; }), .0095, 40, 8), '#22272b', RUBBER);
      for (const s of [-1, 1]) head.add(turned([[0, 0], [.06, 0], [.074, .008], [.074, .028], [.058, .044], [0, .048]], 30, 0), '#d8483f', SHELL, { rot: [0, 0, -s * PI / 2], at: [s * .246, HEAD.y, 0] }).add(turned([[.056, -.012], [.078, -.012], [.08, .004], [.06, .006]], 30, 0), '#22272b', RUBBER, { rot: [0, 0, -s * PI / 2], at: [s * .25, HEAD.y, 0] });
    }
    if (kind === 'mechanic-tail') {
      const hair = '#8a3d22'; head.add(cap(.05, -.07, .014, { a: -1.15, b: 1.15, rows: 8, seg: 26 }), hair, SHELL); tail(hair, .92); earrings();
      // Захисні окуляри підняті на каску.
      for (const s of [-1, 1]) head.add(turned([[.022, -.006], [.036, -.006], [.038, .006], [.03, .012], [.024, .01]], 24, 0), '#22272b', FRAME, { rot: [PI / 2 - .3, 0, 0], at: [s * .04, .412, .19] }).add(turned([[0, .006], [.026, .004]], 20, 0), '#7fd0e8', GLASS, { rot: [PI / 2 - .3, 0, 0], at: [s * .04, .412, .19] });
    }

    // Сигнальний жилет поверх комбінезона: спереду розхристаний, зі світловідбивними смугами.
    const vest = (y0, y1, off, gap, rows = 6, seg = 40) => grid(rows, seg, (i, j) => { const y = mix(y1, y0, i / rows), [w, d] = hull(y), t = PI / 2 + gap + (PI * 2 - gap * 2) * (1 - j / seg), [x, z] = around(t, w + off, d + off); return [x, y, z]; });
    torso.add(vest(.236, .412, .0085, .5, 9), '#f0641e', CLOTH);
    for (const y of [.262, .35]) torso.add(vest(y - .009, y + .009, .0105, .52, 2), '#eef3d2', [-.35, 0, 0]);
    for (const s of [-1, 1]) torso.add(tube([.405, .37, .33, .29, .245].map((y) => { const [w, d] = hull(y), [x, z] = around(PI / 2 - s * .52, w + .009, d + .009); return [x, y, z]; }), .0045, 18, 6), '#eef3d2', [-.35, 0, 0]);

    // Пояс: шкіра, пряжка, підсумки, молоток, ключ, рулетка й рація.
    const Y = .078, hang = (t, off, y = Y) => { const [w, d] = hull(y), [x, z] = around(t, w + off, d + off); return [x, y, z]; }, face = (t) => PI / 2 - t, hide = '#7a4a28';
    torso.add(hoop(Y, .0085, .0145), hide, CLOTH).add(hoop(Y + .0105, .0098, .0016), '#d9a869', CLOTH).add(hoop(Y - .0105, .0098, .0016), '#d9a869', CLOTH);
    torso.add(pebble(.021, .0165, .005, 4, 14, 10), '#cfa444', METAL, { at: hang(PI / 2, .013) }).add(pebble(.012, .009, .0055, 4, 10, 8), hide, CLOTH, { at: hang(PI / 2, .014) });
    const pouch = (t, w = .031, h = .034) => { torso.add(pebble(w, h, .0175, 4, 16, 12), hide, CLOTH, { rot: [0, face(t), 0], at: hang(t, .023, Y - .012) }).add(pebble(w * 1.05, .011, .0195, 4, 14, 8), tone(.8, hide), CLOTH, { rot: [0, face(t), 0], at: hang(t, .024, Y + .012) }).add(ball(.0036, 8, 6), '#d9b45a', METAL, { at: hang(t, .044, Y + .008) }); };
    const L = PI / 2 + .72, R = PI / 2 - .72; pouch(L); pouch(-PI / 2 - .55, .034, .03); pouch(-PI / 2 + .55, .034, .03);
    for (const [k, c] of [[-.12, '#d8483f'], [.02, '#f0c23a'], [.15, '#3f8fd0']]) { const p = hang(L + k, .022, Y + .03); torso.add(turned([[0, -.02], [.0055, -.018], [.0075, 0], [.007, .022], [.004, .028], [0, .029]], 12, 0), c, SHELL, { at: p }); }
    torso.add(turned([[0, -.012], [.024, -.012], [.026, -.008], [.026, .008], [.024, .012], [0, .012]], 24, 0), '#f0c23a', SHELL, { rot: [PI / 2, face(R), 0, 'YXZ'], at: hang(R, .024, Y - .006) }).add(turned([[0, .012], [.012, .012], [0, .014]], 16, 0), '#22272b', RUBBER, { rot: [PI / 2, face(R), 0, 'YXZ'], at: hang(R, .024, Y - .006) });
    { const [x, y, z] = hang(-.42, .024); torso.add(ring(.013, .003, 6, 16), '#c3ccd2', METAL, { rot: [PI / 2, 0, 0], at: [x, y, z] }).add(turned([[0, -.1], [.0085, -.098], [.007, -.03], [.0065, .034], [0, .034]], 12, 0), '#c98a4b', CLOTH, { at: [x, y, z] }).add(pebble(.012, .0125, .034, 3.4, 12, 12), '#aab4ba', METAL, { rot: [0, .42, 0], at: [x, y + .036, z] }); }
    { const [x, y, z] = hang(PI + .42, .02); torso.add(pebble(.0065, .058, .0045, 4, 10, 12), '#c3ccd2', METAL, { rot: [0, PI / 2 - .42, 0], at: [x, y - .012, z] }).add(ring(.0125, .0055, 7, 20), '#c3ccd2', METAL, { rot: [0, PI / 2 - .42, 0], at: [x, y + .052, z] }).add(ring(.0125, .005, 7, 20), '#c3ccd2', METAL, { rot: [0, PI / 2 - .42, 0], at: [x, y - .074, z] }); }
    // Рація на грудях жилета.
    torso.add(pebble(.014, .025, .009, 4, 12, 10), '#22272b', RUBBER, { at: [-.118, .385, eggZ(-.118, .385) + .02] }).add(tube([[-.127, .405, eggZ(-.118, .385) + .02], [-.128, .455, eggZ(-.118, .385) + .016]], .0028, 5, 6), '#22272b', RUBBER).add(ball(.0032, 8, 6), '#7fe08a', LED, { at: [-.111, .402, eggZ(-.118, .385) + .028] });
    return null;
  }
  if (kind === 'ponytail') {
    const hair = '#b5482a'; hairCap(hair); tail(hair, 1.12); earrings(accent);
    fringe(hair, [.07, .392, .03, PI / 2 - .3], [[PI / 2 + .75, .105, .03], [PI / 2 + .45, .142, .028], [PI / 2 + 1.05, .05, .024], [PI / 2 - .85, .11, .022]]);
    return null;
  }
  if (kind === 'bob') {
    const hair = '#2c2636'; hairCap(hair, -.02, .022);
    // Каре: щільне полотно від вуха до вуха з підкрученими кінчиками.
    const sheet = (off, flip) => grid(12, 40, (i, j) => { const u = i / 12, t = -(.62 + (PI * 2 - 1.24) * (flip ? 1 - j / 40 : j / 40)) + PI / 2, y = mix(.172, -.185, u), side = abs(cos(t)), p = onHead(t, max(-.12, Math.min(.15, y)), off + .012 + side * .024 * sin(Math.min(1, u * 1.9) * PI / 2) - .16 * max(0, u - .8) ** 1.5); return [p[0], HEAD.y + y, p[2] - .004]; });
    head.add(sheet(.014), hair, SHELL).add(sheet(0, true), tone(.7, hair), SHELL);
    fringe(hair, [-.09, .39, .03, PI / 2 + .4], [[PI / 2 - .9, .09, .032], [PI / 2 - .55, .135, .03], [PI / 2 - .15, .15, .026], [PI / 2 + .9, .1, .026]]); earrings();
    // Бант збоку.
    const at = [.135, .372, .075]; for (const s of [-1, 1]) head.add(pebble(.034, .024, .013, 2.3, 16, 10), accent, CLOTH, { rot: [0, .35, s * .4], at: [at[0] + s * .031, at[1] + .008 * s * -1, at[2] - s * .012] }); head.add(ball(.0135, 12, 8), tone(.8), CLOTH, { at });
    return null;
  }
  if (kind === 'buns') {
    const hair = '#e0a94a'; hairCap(hair, -.04); earrings();
    for (const s of [-1, 1]) {
      head.add(ball(.066, 26, 18), hair, SHELL, { scale: [1, .92, 1], at: [s * .148, .408, -.05] }).add(ring(.045, .011, 8, 26), accent, CLOTH, { rot: [PI / 2, s * .5, 0], at: [s * .124, .368, -.045] });
      for (let i = 0; i < 3; i++) head.add(tube(Array.from({ length: 15 }, (_, k) => { const a = k / 14 * PI * 2.2 + i * 2.1, r = .0665 * cos((k / 14 - .5) * 2.2); return [s * .148 + cos(a) * r, .408 + (k / 14 - .5) * .11, -.05 + sin(a) * r]; }), .0045, 28, 5), tone(.86, hair), SHELL);
    }
    fringe(hair, [0, .394, .03, PI / 2], [[PI / 2 + .85, .1, .028], [PI / 2 + .42, .143, .027], [PI / 2 - .42, .143, .027], [PI / 2 - .85, .1, .028]]);
    // Круглі окуляри.
    for (const s of [-1, 1]) head.add(ring(.062, .0052, 8, 36), '#d6ab4c', METAL, { rot: [0, s * .2, 0], at: [s * .092, HEAD.y + .016, headZ(.092, HEAD.y) + .02] });
    head.add(tube([[-.032, HEAD.y + .024, HEAD.c + .02], [0, HEAD.y + .034, HEAD.c + .024], [.032, HEAD.y + .024, HEAD.c + .02]], .0045, 10, 6), '#d6ab4c', METAL);
    return null;
  }
  if (kind === 'gentleman') {
    // Циліндр набакир, монокль на ланцюжку й вуса під екраном.
    const hat = { rot: [-.08, 0, -.34], at: [.118, .372, -.01] }, felt = '#15181c';
    head.add(turned([[0, -.006], [.09, -.006], [.112, .004], [.116, .012], [.11, .01], [.09, .003], [.066, .004], [.064, .02], [.062, .07], [.07, .138], [.069, .144], [0, .145]], 36, 0), felt, CLOTH, hat);
    head.add(turned([[.0655, .008], [.068, .01], [.0665, .036], [.063, .038]], 36, 0), accent, SHELL, hat);
    const z = headZ(.09, HEAD.y + .01) + .02;
    head.add(ring(.066, .0065, 8, 40), '#d6ab4c', METAL, { rot: [0, .2, 0], at: [.09, HEAD.y + .012, z] });
    head.add(tube([[.15, .188, z - .012], [.205, .13, .165], [.238, .1, .09], [.25, .13, .03]], .0028, 22, 5), '#d6ab4c', METAL);
    for (const s of [-1, 1]) head.add(horn([[s * .002, .05, .172], [s * .04, .037, .176], [s * .085, .033, .168], [s * .12, .047, .165], [s * .127, .07, .172]], [.007, .0165, .0125, .007, .002], 20, 10), '#ebe7dd', CLOTH);
    for (const s of [-1, 1]) torso.add(turned([[0, 0], [.01, .002], [.025, .03], [.03, .05], [.02, .06], [0, .061]], 14, 12), accent, CLOTH, { scale: [1, 1, .5], rot: [-.3, 0, -s * PI / 2], at: [0, .421, eggZ(0, .421) + .008] });
    return null;
  }
  if (kind === 'sprout') {
    // Горщик на маківці: антена стає стеблом, а маячок серединкою квітки.
    head.add(turned([[0, -.012], [.056, -.012], [.06, -.006], [.076, .04], [.084, .042], [.086, .058], [.078, .06], [.072, .05], [0, .05]], 32, 0), '#c4693f', CLOTH, { at: [0, .368, 0] });
    head.add(turned([[.074, 0], [.03, .007], [0, .008]], 24, 0), '#3b281d', CLOTH, { at: [0, .414, 0] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * PI * 2 + .3, big = i % 2 ? 1 : .72, len = .13 * big;
      const leaf = grid(8, 6, (r, c) => { const u = r / 8, v = c / 6 * 2 - 1, w = sin(PI * u ** .8) * .027 * big + .002; return [v * w, .036 * big * sin(u * 2.9) + abs(v) * w * .35, .012 + u * len]; });
      const under = leaf.clone(); under.setIndex([...leaf.index.array].reverse()); under.computeVertexNormals();
      for (const g of [leaf, under]) head.add(g, i % 2 ? '#4d9440' : '#7fbf4f', CLOTH, { rot: [0, a, 0], at: [0, .418, 0] });
    }
    for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2; head.add(pebble(.017, .006, .029, 2.2, 10, 6), '#ff9fb8', SHELL, { rot: [-.35, -a + PI / 2, 0], at: [cos(a) * .042, .474, sin(a) * .042] }); }
    // Божа корівка збоку на шоломі.
    const bug = [.13, HEAD.y + .176, -.06]; head.add(pebble(.017, .012, .021, 2, 14, 8), '#d83a2f', SHELL, { at: bug }).add(ball(.009), DARK, RUBBER, { at: [bug[0], bug[1], bug[2] + .021] });
    for (const [x, z] of [[-.007, 0], [.008, .005], [0, -.012]]) head.add(ball(.0034, 8, 6), DARK, RUBBER, { at: [bug[0] + x, bug[1] + .0105, bug[2] + z] });
    return null;
  }
  if (kind === 'wizard') {
    // Ковпак відхилений назад, тому маячок сяє перед ним, як чарівна куля.
    const brim = (y) => grid(8, 56, (i, j) => { const t = -j / 56 * PI * 2 - PI / 2, u = i / 8, r = mix(.03, .29, u); return [cos(t) * r * 1.02, .386 + y + (sin(t) > 0 ? .012 * u * sin(t) : .05 * u * sin(t)) - .02 * u * u * abs(cos(t)), sin(t) * r * .9 - .012]; });
    const under = brim(-.007); under.setIndex([...under.index.array].reverse()); under.computeVertexNormals();
    const top = brim(0), up = top.attributes.normal; if (up.getY(100) < 0) { top.setIndex([...top.index.array].reverse()); top.computeVertexNormals(); under.setIndex([...under.index.array].reverse()); under.computeVertexNormals(); }
    head.add(top, accent, CLOTH).add(under, tone(.55), CLOTH);
    head.add(tube(Array.from({ length: 40 }, (_, j) => { const t = j / 40 * PI * 2, s = sin(t); return [cos(t) * .2958, .3825 + (s > 0 ? .012 * s : .05 * s) - .02 * abs(cos(t)), s * .261 - .012]; }), .006, 64, 6, true), '#e7b84a', CLOTH);
    // Кільця горизонтальні: перед ковпака круто йде назад і відкриває маячок.
    const path = new THREE.SplineCurve([[.36, -.022], [.39, -.026], [.425, -.062], [.47, -.112], [.54, -.148], [.61, -.168], [.67, -.172]].map((q) => new THREE.Vector2(...q))), width = new THREE.SplineCurve([.156, .148, .108, .068, .042, .02, .001].map((v, i) => new THREE.Vector2(i, v)));
    const hat = (u0, u1, rows, off) => grid(rows, 26, (i, j) => { const u = mix(u0, u1, i / rows), q = path.getPoint(u), r = width.getPoint(u).y + off, t = j / 26 * PI * 2 - PI / 2; return [cos(t) * r * 1.06 + max(0, u - .55) ** 2 * .42, q.x, q.y + sin(t) * r]; });
    const cone = hat(0, 1, 30, 0); head.add(cone.clone(), accent, CLOTH);
    head.add(hat(.1, .2, 4, .005), '#e7b84a', CLOTH);
    head.add(ball(.014, 12, 8), '#ffd76a', LED, { at: [.085, .672, -.172] });
    // Зірки лягають просто на поверхню ковпака: беремо вершину сітки разом із нормаллю.
    const P = cone.attributes.position, M = cone.attributes.normal, z0 = new THREE.Vector3(0, 0, 1);
    for (const [i, j, r] of [[9, 1, .018], [12, 6, .015], [8, 10, .018], [17, 14, .014], [8, 17, .018], [13, 20, .015], [9, 23, .016], [19, 3, .012], [22, 11, .011]]) {
      const v = i * 27 + j, n = new THREE.Vector3().fromBufferAttribute(M, v), g = star(r, .008).translate(0, 0, -.004); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(z0, n)); g.computeVertexNormals();
      head.add(g, '#ffd76a', LED, { at: [P.getX(v), P.getY(v), P.getZ(v)] });
    }
    return null;
  }
  if (kind === 'viking') {
    const steel = '#8f979c', gold = '#c9973f';
    head.add(cap(.172, .0, .014, { rows: 7, seg: 32 }), steel, METAL).add(band(.17, -.004, .014, .024, 40), gold, METAL);
    for (const a of [0, PI / 2, PI]) if (a !== PI / 2) head.add(tube(Array.from({ length: 9 }, (_, i) => { const t = a, y = mix(edge(t, .172, 0), HEAD.b * .99, sin(i / 8 * PI / 2)); return onHead(t, y, .017); }), .009, 18, 6), gold, METAL);
    head.add(tube(Array.from({ length: 13 }, (_, i) => onHead(-PI / 2, mix(0, HEAD.b * .99, sin(i / 12 * PI / 2)), .017)), .009, 20, 6), gold, METAL);
    for (let i = 0; i < 16; i++) { const t = i / 16 * PI * 2; head.add(ball(.0062, 6, 4), steel, METAL, { at: onHead(t, edge(t, .17, -.004), .026) }); }
    for (const s of [-1, 1]) {
      head.add(turned([[0, 0], [.047, 0], [.049, .012], [.041, .024], [0, .024]], 22, 0), gold, METAL, { rot: [0, 0, -s * 1.05], at: [s * .196, .322, -.03] });
      head.add(horn([[s * .2, .328, -.03], [s * .262, .362, -.03], [s * .315, .425, -.02], [s * .325, .505, 0], [s * .295, .575, .02]], [.038, .036, .029, .018, .0015], 18, 12), '#efe3c8', SHELL);
      for (const [x, y, r] of [[.262, .362, .0375], [.29, .39, .034]]) head.add(ring(r, .0035, 6, 20), '#a88a5c', SHELL, { rot: [PI / 2, s * -.95, 0], at: [s * x, y, -.027] });
    }
    // Хутряний комір лежить на грудях вище пластини.
    for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2; torso.add(pebble(.026, .021, .026, 2, 8, 5), i % 3 ? '#6b4a33' : '#86613f', CLOTH, { rot: [i, i * 2, 0], at: [cos(a) * .112, .428 + (i % 2) * .005, sin(a) * .092] }); }
    return null;
  }
  if (kind === 'jetpack') {
    for (const s of [-1, 1]) {
      const at = [s * .102, .3, -.19];
      torso.add(turned([[0, -.135], [.032, -.135], [.045, -.115], [.047, -.09], [.047, .075], [.043, .1], [.028, .13], [.01, .15], [0, .153]], 28, 0), '#e9e4d8', SHELL, { at });
      torso.add(turned([[.0445, .088], [.0445, .094], [.029, .131], [.011, .152], [0, .156]], 28, 0), accent, SHELL, { at });
      for (const y of [-.07, .055]) torso.add(turned([[.046, y - .008], [.0495, y - .006], [.0495, y + .006], [.046, y + .008]], 28, 0), DARK, METAL, { at });
      torso.add(turned([[.036, -.168], [.04, -.166], [.026, -.13], [.02, -.13], [.036, -.168]], 26, 0), IRON, METAL, { at });
      torso.add(turned([[0, -.146], [.029, -.158], [.031, -.15], [0, -.138]], 22, 0), '#ff8a2a', LED, { at });
      torso.add(pebble(.022, .038, .004, 3, 12, 10), accent, SHELL, { rot: [0, 0, s * .35], at: [s * .16, .205, -.195] });
      torso.add(pebble(.0045, .03, .0035, 3, 8, 8), accent, LED, { at: [s * .102, .3, -.2375] });
      // Лямки обходять бейдж збоку.
      torso.add(tube([[s * .1, .4, -.15], [s * .118, .445, -.04], [s * .125, .4, eggZ(.125, .4) + .006], [s * .146, .32, eggZ(.146, .32) + .008], [s * .142, .255, eggZ(.142, .255) + .008], [s * .162, .215, -.02], [s * .11, .2, -.14]], .0095, 26, 6), DARK, RUBBER);
    }
    // Льотні окуляри зсунуті на маківку перед антеною.
    head.add(band(.168, .045, .013, .012, 44), '#5a3a26', CLOTH);
    for (const s of [-1, 1]) {
      const o = { rot: [.62, 0, -s * .1], at: [s * .062, .383, .088] };
      head.add(turned([[0, -.016], [.05, -.016], [.056, -.008], [.056, .014], [.048, .02], [.043, .014], [0, .014]], 30, 0), '#5a3a26', CLOTH, o);
      head.add(turned([[.041, .012], [.05, .016], [.05, .024], [.041, .024]], 30, 0), '#d6ab4c', METAL, o);
      head.add(turned([[.042, .017], [.022, .024], [0, .026]], 26, 0), '#3fb6d6', GLASS, o);
    }
    head.add(pebble(.016, .008, .01, 2.6, 12, 8), '#d6ab4c', METAL, { rot: [.62, 0, 0], at: [0, .398, .096] });
    return null;
  }
  return null;
}
