// The start page behind the sign-in card: letters of many alphabets drift, the Inky
// of the logo runs after them and throws his pencil. Now and then the letters build
// a monster, and he pulls out his ink pen.
const inkyChase = (room, card, canvas) => {
 const x = canvas.getContext('2d')
 let W = 0,
  H = 0,
  sharp = 1,
  dark = false,
  page = 'login',
  box = {x: 0, y: 0, w: 0, h: 0}
 const typing = () => card.contains(document.activeElement) && document.activeElement.tagName === 'INPUT'
 /* ---------- Inky, from the logo ---------- */
 const P = s => new Path2D(s),
  NAVY = '#191B40',
  IRIS = '#495DF3',
  CORAL = '#FF6047',
  IVORY = '#FFFEF5'
 const body = P('M63 145C53 103 77 85 103 64Q128 45 131 22Q133 11 144 21Q172 39 171 66Q186 68 192 90C228 127 207 185 159 194C115 204 72 188 63 145Z'),
  curl = P('M70 131Q62 98 105 68Q135 48 137 23Q156 42 146 63C137 85 79 79 70 131'),
  side = P('M169 78Q182 70 191 91Z'),
  low = P('M74 157C96 186 164 206 201 155Q183 192 141 191Q92 191 74 157Z'),
  shine = P('M103 80Q113 72 122 67'),
  wave = P('M52 143C64 123 47 112 47 126Q29 109 30 125Q15 125 28 138Q28 150 52 143'),
  fist = P('M-14 4Q-25 -7 -15 -18Q-4 -27 1 -20Q13 -21 11 -9Q20 5 3 7Q-8 15 -14 4')
 const pen = {
  all: P('M-126 -14Q-133 -14 -133 -7V7Q-133 14 -126 14H-33L0 0L-33 -14Z'),
  shade: P('M-103 5H-31L-10 1L-33 11H-103Z'),
  wood: P('M-33 -14L0 0L-33 14Q-28 8 -34 5Q-29 0 -34 -5Q-29 -8 -33 -14Z'),
  tip: P('M-12 -5L0 0L-12 5Q-9 0 -12 -5'),
  rub: P('M-115 -14H-126Q-133 -14 -133 -7V7Q-133 14 -126 14H-115Z'),
  band: P('M-115 -14H-102V14H-115Z'),
  line: P('M-93 -6H-44'),
 }
 const st = (p, c, w) => {
   x.strokeStyle = c
   x.lineWidth = w
   x.stroke(p)
  },
  fl = (p, c) => {
   x.fillStyle = c
   x.fill(p)
  }
 const drawPen = () => {
  if (dark) st(pen.all, IVORY, 13)
  fl(pen.all, CORAL)
  st(pen.all, NAVY, 5)
  fl(pen.shade, '#CC392A')
  fl(pen.wood, '#FFDBAD')
  st(pen.wood, NAVY, 3)
  fl(pen.tip, NAVY)
  st(pen.tip, NAVY, 2)
  fl(pen.rub, '#899CFF')
  st(pen.rub, NAVY, 4)
  fl(pen.band, '#FFF9E8')
  st(pen.band, NAVY, 4)
  st(pen.line, '#FFF9E8', 3)
 }
 const el = (a, b, r, s, c, t = 0) => {
  x.fillStyle = c
  x.beginPath()
  x.ellipse(a, b, r, s, t, 0, 7)
  x.fill()
 }
 const ink = {
  barrel: P('M-142 -17H-52V17H-142Q-158 17 -158 0Q-158 -17 -142 -17Z'),
  dark: P('M-150 8H-52V17H-142Q-149 16 -150 8Z'),
  ring: P('M-58 -18H-46V18H-58Z'),
  grip: P('M-46 -14L-28 -11V11L-46 14Z'),
  nib: P('M-29 -13Q-14 -12 0 0Q-14 12 -29 13Q-25 0 -29 -13Z'),
  slit: P('M-17 0H0'),
  clip: P('M-140 -9H-92'),
  gl: P('M-128 -2H-74'),
 }
 const drawInk = () => {
  if (dark) st(ink.barrel, IVORY, 13)
  fl(ink.barrel, IRIS)
  fl(ink.dark, '#343D9A')
  st(ink.barrel, NAVY, 5)
  st(ink.clip, '#DFE4FF', 4.5)
  fl(ink.grip, NAVY)
  st(ink.grip, NAVY, 4)
  fl(ink.ring, '#FFF9E8')
  st(ink.ring, NAVY, 4)
  fl(ink.nib, '#FFDBAD')
  st(ink.nib, NAVY, 4)
  st(ink.slit, NAVY, 2.4)
  el(-18, 0, 3, 3, NAVY)
 }
 /* one leg: hip, swing angle, how far the foot is lifted */
 const leg = (hx, sw, up) => {
  const fx = hx + Math.sin(sw) * 34,
   fy = 212 - up * 22,
   kx = hx + Math.sin(sw) * 12 + up * 9,
   ky = 196 - up * 8,
   go = (c, g) => {
    x.strokeStyle = c
    x.lineWidth = 8 + g
    x.beginPath()
    x.moveTo(hx, 178)
    x.quadraticCurveTo(kx, ky, fx, fy)
    x.stroke()
    el(fx + 8, fy + 2, 18 + g / 2, 10 + g / 2, c, -0.12 + up * 0.7)
   }
  if (dark) go(IVORY, 8)
  go(NAVY, 0)
 }
 const drawInky = I => {
  const k = I.k
  x.save()
  x.translate(I.x, I.y)
  x.fillStyle = dark ? '#0005' : '#191b4014'
  x.beginPath()
  x.ellipse(0, 2, 48 * k * (1 - I.up * 0.004), 8 * k, 0, 0, 7)
  x.fill()
  x.scale(I.face * k, k)
  x.translate(-135, -222 - I.up)
  x.lineCap = x.lineJoin = 'round'
  const r = I.run,
   p = I.phase,
   sw = Math.sin(p) * 0.95 * r,
   s2 = -sw
  x.save()
  leg(154, s2 + 0.12 * (1 - r), Math.max(0, Math.cos(p + Math.PI)) * r)
  leg(114, sw - 0.12 * (1 - r), Math.max(0, Math.cos(p)) * r)
  x.restore()
  x.translate(135, 190)
  x.rotate(0.1 * r + I.lean)
  x.scale(1 + I.sq * 0.5, 1 - I.sq)
  x.translate(-135, -190 - Math.abs(Math.sin(p)) * 7 * r)
  /* back arm */
  x.save()
  x.translate(87, 147)
  x.rotate(Math.sin(p) * 0.5 * r)
  x.translate(-87, -147)
  const arm = P('M87 145Q56 156 44 135')
  if (dark) {
   st(arm, IVORY, 17)
   st(wave, IVORY, 8)
  }
  st(arm, NAVY, 10)
  fl(wave, NAVY)
  x.restore()
  x.save()
  x.translate(135, 120)
  x.rotate(0.1222)
  x.translate(-135, -120)
  if (dark) st(body, IVORY, 12)
  fl(body, NAVY)
  st(body, NAVY, 4)
  fl(curl, IRIS)
  fl(side, IRIS)
  fl(low, '#343D9A')
  st(shine, '#899CFF', 5)
  const o = Math.max(0.08, 1 - I.blink),
   L = I.look
  for (const e of [125, 163]) {
   const big = I.mood < -1.5 ? 1.14 : 1
   el(e, 121, 16.5 * big, 25 * o * big, IVORY)
   if (o > 0.3) el(e + 3 + L[0] * 7, 124 + L[1] * 9, I.mood < -1.5 ? 4.5 : 7, (I.mood < -1.5 ? 7 : 13) * o, NAVY)
  }
  if (I.mood > 1.5) fl(P('M102 88L146 112L186 88L182 84L146 78L104 80Z'), NAVY)
  x.strokeStyle = IVORY
  x.lineWidth = 4.5
  if (I.mood < -1.5) el(146, 160, 8, 9, IVORY)
  else if (I.mood > 1.5) st(P('M134 157Q147 163 158 152'), IVORY, 4.5)
  else if (I.mood > 0.5) {
   fl(P('M132 151Q146 154 159 149Q158 169 146 169Q134 168 132 151Z'), IVORY)
  } else if (I.mood < -0.5) st(P('M136 158Q145 150 155 157'), IVORY, 4.5)
  else st(P('M135 153Q145 161 155 151'), IVORY, 4.5)
  el(98, 145, 8, 4.5, CORAL)
  el(190, 142, 7, 4, CORAL)
  x.restore()
  /* throwing arm: a = direction from the shoulder, 0 is straight ahead */
  const a = I.arm,
   R = 42 + 34 * Math.max(0, -Math.sin(a)),
   hx = 184 + Math.cos(a) * R,
   hy = 156 + Math.sin(a) * R
  if (I.pen) {
   x.save()
   x.translate(hx, hy)
   x.rotate(I.hold)
   if (I.tool) {
    const z = 1.16 * I.pop
    x.scale(z, z)
    x.translate(74, 0)
    drawInk()
   } else {
    x.scale(0.92, 0.92)
    x.translate(62, 0)
    drawPen()
   }
   x.restore()
  }
  const am = new Path2D()
  am.moveTo(178, 158)
  am.quadraticCurveTo(184 + Math.cos(a + 0.7) * R * 0.62, 158 + Math.sin(a + 0.7) * R * 0.62, hx, hy)
  if (dark) st(am, IVORY, 17)
  st(am, NAVY, 10)
  x.translate(hx, hy)
  x.translate(2, 6)
  st(fist, IVORY, 7)
  fl(fist, NAVY)
  x.restore()
 }

 /* ---------- letters ---------- */
 const rnd0 = (a, b) => a + Math.random() * (b - a)
 const SET = [
  ['A', 'Fig'],
  ['g', 'Georgia'],
  ['ن', 'Readex,sans-serif'],
  ['∑', 'Georgia'],
  ['&', 'Georgia'],
  ['{ }', 'Menlo,monospace'],
  ['文', 'sans-serif'],
  ['π', 'Georgia'],
  ['R', 'Fig'],
  ['ß', 'Georgia'],
  ['?', 'Fig'],
  ['∫', 'Georgia'],
  ['क', 'sans-serif'],
  ['x²', 'Georgia'],
  ['ع', 'sans-serif'],
  ['e', 'Fig'],
  ['Ж', 'Georgia'],
  ['∞', 'Georgia'],
  ['Q', 'Georgia'],
  ['あ', 'sans-serif'],
  ['7', 'Fig'],
  ['λ', 'Georgia'],
  ['</>', 'Menlo,monospace'],
  ['§', 'Georgia'],
  ['k', 'Fig'],
  ['한', 'sans-serif'],
  ['√', 'Georgia'],
  ['ñ', 'Fig'],
  ['ש', 'sans-serif'],
  ['Δ', 'Georgia'],
  ['%', 'Fig'],
  ['a', 'Georgia'],
  ['م', 'sans-serif'],
  ['=', 'Fig'],
  ['Ω', 'Georgia'],
  ['f', 'Georgia'],
  ['3', 'Georgia'],
  ['¶', 'Georgia'],
  ['S', 'Fig'],
  ['@', 'Fig'],
 ]
 let letters = [],
  drops = [],
  stains = [],
  later = [],
  turn = 0,
  B = null,
  due = rnd0(14, 24)
 const rnd = (a, b) => a + Math.random() * (b - a),
  TOP = 58
 const inCard = (a, b, m = 0) => a > box.x - m && a < box.x + box.w + m && b > box.y - m && b < box.y + box.h + m
 const place = m => {
  for (let i = 0; i < 60; i++) {
   const a = rnd(26, W - 26),
    b = rnd(TOP + 10, H - 24)
   if (!inCard(a, b, m) && !letters.some(l => Math.hypot(l.x - a, l.y - b) < (i < 40 ? 58 : 30))) return [a, b]
  }
  return [rnd(20, W - 20), H - 30]
 }
 const spawn = now => {
  const [t, f] = SET[turn++ % SET.length],
   [a, b] = place(20)
  const d = rnd(0, 7)
  letters.push({
   t,
   f,
   x: a,
   y: b,
   vx: Math.cos(d) * 9,
   vy: Math.sin(d) * 9,
   s: [24, 30, 38, 50][Math.floor(rnd(0, 4))],
   r: rnd(-0.3, 0.3),
   in: now ? 0 : 1,
   hot: 0,
   w: rnd(0, 7),
  })
 }
 const many = () => Math.round(Math.min(46, (W * H - box.w * box.h) / 9200)),
  fill = () => {
   if (B) return
   const n = many()
   letters = letters.slice(0, n)
   while (letters.length < n) spawn(false)
  }

 /* ---------- the chase ---------- */
 const I = {
   x: 120,
   y: 300,
   vx: 0,
   vy: 0,
   face: 1,
   k: 0.5,
   phase: 0,
   run: 0,
   lean: 0,
   sq: 0,
   up: 0,
   arm: 0.55,
   hold: -1.15,
   pen: true,
   tool: 0,
   pop: 1,
   look: [0, 0],
   blink: 0,
   mood: 0,
  },
  shot = {on: false}
 let mode = 'chase',
  since = 0,
  target = null,
  wish = null,
  nextBlink = 2.5
 const ARM = 0.55,
  HOLD = -1.15
 const set = m => {
  mode = m
  since = 0
 }
 const mid = () => [I.x, I.y - 62 * I.k * 2 * 0.62]
 const choose = () => {
  const [a, b] = mid()
  const free = letters.filter(l => l.in > 0.9 && !inCard(l.x, l.y, 8) && l.y > TOP + 50 && l.x > 40 && l.x < W - 40)
  free.sort((p, q) => Math.hypot(p.x - a, p.y - b) - Math.hypot(q.x - a, q.y - b))
  target = free[Math.min(free.length - 1, 2 + Math.floor(rnd(0, 7)))] || letters[0]
 }
 const steer = (tx, ty, sp, dt) => {
  const dx = tx - I.x,
   dy = ty - I.y,
   d = Math.hypot(dx, dy) || 1,
   s = Math.min(sp, d * 5)
  I.vx += ((dx / d) * s - I.vx) * Math.min(1, dt * 6)
  I.vy += ((dy / d) * s - I.vy) * Math.min(1, dt * 6)
  return d
 }
 const hit = l => {
  const c = dark ? '242,242,240' : '25,27,64'
  for (let i = 0; i < 16; i++) {
   const a = rnd(0, 6.3),
    v = rnd(30, 190)
   drops.push({x: l.x, y: l.y, vx: Math.cos(a) * v + shot.vx * 0.18, vy: Math.sin(a) * v + shot.vy * 0.18, r: rnd(1.2, 4.6), t: 0, c})
  }
  stains.push({l: {...l}, t: 0})
  letters.splice(letters.indexOf(l), 1)
  later.push(0.9)
 }
 const release = () => {
  const a = I.x + I.face * 50 * I.k * 2 * 0.55,
   b = I.y - 150 * I.k
  const aim = wish || {x: target.x + target.vx * 0.22, y: target.y + target.vy * 0.22}
  const d = Math.hypot(aim.x - a, aim.y - b) || 1,
   T = Math.max(0.24, d / 560)
  Object.assign(shot, {
   on: true,
   flying: true,
   x: a,
   y: b,
   x0: a,
   y0: b,
   tx: aim.x,
   ty: aim.y,
   T,
   t: 0,
   vx: (aim.x - a) / T,
   vy: (aim.y - b) / T,
   a: Math.atan2(aim.y - b, aim.x - a),
   spin: I.face * Math.PI * 2 * Math.max(1, Math.round(T * 2.6)),
   l: wish ? null : target,
   miss: !wish && Math.random() < 0.22,
  })
  I.pen = false
  wish = null
 }
 const land = () => {
  let a = shot.x + shot.vx * 0.05,
   b = shot.y + shot.vy * 0.05 + 16
  a = Math.max(46, Math.min(W - 46, a))
  b = Math.max(TOP + 200 * I.k, Math.min(H - 16, b))
  if (inCard(a, b - 20, 34)) {
   const o = [
    [a - (box.x - 52), 0],
    [box.x + box.w + 52 - a, 1],
    [b - (box.y - 14), 2],
    [box.y + box.h + 60 - b, 3],
   ]
    .filter(q => (q[1] === 0 ? box.x > 90 : q[1] === 1 ? W - box.x - box.w > 90 : q[1] === 2 ? box.y > TOP + 100 : H - box.y - box.h > 76))
    .sort((p, q) => p[0] - q[0])[0]
   if (o) {
    if (o[1] === 0) a = box.x - 52
    if (o[1] === 1) a = box.x + box.w + 52
    if (o[1] === 2) b = Math.max(TOP + 200 * I.k, box.y - 14)
    if (o[1] === 3) b = box.y + box.h + 60
   }
  }
  Object.assign(shot, {flying: false, fx: shot.x, fy: shot.y, lx: a, ly: b, lt: 0, a0: shot.ang})
 }

 /* ---------- the monsters ---------- */
 /* a monster is a set of round bones that move; every letter holds on to one bone */
 const mix = (a, b, t) => a + (b - a) * t,
  smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
 const limb = (B, g, a, b, c, r0, r1, n = 14, o = {}) => {
  for (let i = 0; i <= n; i++) {
   const t = i / n,
    v = 1 - t
   B.bones.push({g, x0: v * v * a[0] + 2 * v * t * b[0] + t * t * c[0], y0: v * v * a[1] + 2 * v * t * b[1] + t * t * c[1], r: mix(r0, r1, t), ...o})
  }
 }
 const roomy = () => box.y - TOP >= 100 && box.x > 120,
  sway = (B, b, t) => {
   b.x = b.x0 + B.kx
   b.y = b.y0 + Math.sin(t * 2.1) * 3 + B.ky
  }
 const KINDS = {
  giant: {
   fits: () => roomy() || H - box.y - box.h >= 190,
   build(B) {
    const hs = box.y - TOP,
     low = H - box.y - box.h
    let fx, fy, z
    if (roomy()) {
     const cx = box.x + box.w / 2,
      h = Math.min(hs, 210),
      R = Math.min(150, h * 0.95),
      y = box.y - h * 0.4,
      out = Math.min(box.x - 16, 230),
      q = out / 176
     limb(B, 0, [cx - R * 0.55, y + h * 0.12], [cx, y - h * 0.1], [cx + R * 0.55, y + h * 0.12], h * 0.42, h * 0.42)
     for (const d of [-1, 1]) {
      const e = cx + (d * box.w) / 2
      limb(B, 0, [cx + d * R * 0.62, y - h * 0.24], [cx + d * R * 1.02, y - h * 0.34], [cx + d * R * 1.05, y - h * 0.66], h * 0.12, 2, 10)
      limb(B, d, [cx + d * R * 0.7, box.y + 20], [e + d * out * 0.42, box.y - 34], [e + d * out * 0.56, box.y + box.h * 0.24], 46, 41 * q)
      limb(
       B,
       d,
       [e + d * out * 0.56, box.y + box.h * 0.24],
       [e + d * out * 0.74, box.y + box.h * 0.38],
       [e + d * out * 0.52, box.y + box.h * 0.5],
       37 * q,
       27 * q,
      )
      for (const k of [-1, 0, 1])
       limb(
        B,
        d,
        [e + d * out * 0.52 + k * 19 * q, box.y + box.h * 0.53],
        [e + d * out * 0.52 + k * 28 * q, box.y + box.h * 0.59],
        [e + d * out * 0.5 + k * 24 * q, box.y + box.h * 0.65],
        12 * q,
        2,
        8,
       )
      limb(B, 2, [cx + d * 78, box.y + box.h - 20], [cx + d * 88, H - 60], [cx + d * 88, H - 34], 34, 32, 8)
      limb(B, 2, [cx + d * 70, H - 20], [cx + d * 96, H - 20], [cx + d * 124, H - 20], 15, 11, 6)
     }
     fx = cx
     fy = y - h * 0.02
     z = h / 150
     B.look = {gap: 18, s: [18, 31]}
    } else {
     B.small = true
     const h = Math.min(low, 260),
      cx = W * 0.67,
      y0 = H - h,
      k = h / 215
     limb(B, 0, [cx - 26 * k, y0 + 74 * k], [cx, y0 + 66 * k], [cx + 26 * k, y0 + 74 * k], 48 * k, 48 * k)
     limb(B, 2, [cx, y0 + 120 * k], [cx, y0 + 140 * k], [cx, y0 + 162 * k], 62 * k, 54 * k, 6)
     for (const d of [-1, 1]) {
      limb(B, 0, [cx + d * 44 * k, y0 + 44 * k], [cx + d * 66 * k, y0 + 36 * k], [cx + d * 66 * k, y0 + 10 * k], 14 * k, 2, 8)
      limb(B, d, [cx + d * 50 * k, y0 + 112 * k], [cx + d * 104 * k, y0 + 90 * k], [cx + d * 98 * k, y0 + 140 * k], 20 * k, 15 * k)
      for (const j of [-1, 0, 1])
       limb(
        B,
        d,
        [cx + d * 98 * k + j * 9 * k, y0 + 146 * k],
        [cx + d * 98 * k + j * 12 * k, y0 + 158 * k],
        [cx + d * 96 * k + j * 11 * k, y0 + 170 * k],
        6 * k,
        1,
        5,
       )
      limb(B, 2, [cx + d * 28 * k, H - 40 * k], [cx + d * 30 * k, H - 26 * k], [cx + d * 34 * k, H - 18 * k], 19 * k, 15 * k, 5)
     }
     fx = cx
     fy = y0 + 70 * k
     z = k * 0.78
     B.look = {gap: 14, s: [13, 21]}
    }
    const b = B.bones[7]
    B.faces.push({b, ox: fx - b.x0, oy: fy - b.y0, z, type: 'angry'})
   },
   move(B, t) {
    for (const b of B.bones) {
     sway(B, b, t)
     if (b.g === 1 || b.g === -1) {
      b.x += b.g * (Math.sin(t * 2.6 + b.g) * 5 + B.rage * 8)
      b.y += Math.sin(t * 2.6 + b.g * 1.3) * 7 - B.rage * 34 * (b.y0 > box.y + 30 || B.small ? 1 : 0.4)
     }
    }
   },
   script(B) {
    const near = pickBone(B, b => b.g === B.side),
     far = pickBone(B, b => b.g === -B.side),
     head = pickBone(B, b => b.g === 0 && Math.abs(b.x0 - B.faces[0].b.x0) > 50 * B.faces[0].z)
    const R = B.small ? 34 : 62
    return [shootAt(0.12, near, R), shootAt(0.8, head, R), {at: 1.35, run: spit}, shootAt(2.35, far, R), {at: 2.95, run: spit}, {at: 3.9}]
   },
  },
  snake: {
   fits: () => roomy() && page === 'login',
   build(B) {
    const d = B.side,
     mid = W / 2,
     half = Math.min(mid - box.x * 0.5, box.w / 2 + 118),
     xn = mid + d * half,
     xf = mid - d * half,
     yt = TOP + (box.y - TOP) * 0.52,
     q = 70,
     P = []
    for (let y = H + 420; y > yt + q; y -= 6) P.push([xf, y])
    for (let a = 0; a <= 20; a++) {
     const g = ((a / 20) * Math.PI) / 2
     P.push([xf + d * q * (1 - Math.cos(g)), yt + q - q * Math.sin(g)])
    }
    for (let i = 1; i < 60; i++) P.push([mix(xf + d * q, xn - d * q, i / 60), yt])
    for (let a = 0; a <= 20; a++) {
     const g = ((a / 20) * Math.PI) / 2
     P.push([xn - d * q + d * q * Math.sin(g), yt + q - q * Math.cos(g)])
    }
    for (let y = yt + q; y < H; y += 6) P.push([xn, y])
    let L = 0
    const S = [0]
    for (let i = 1; i < P.length; i++) S.push((L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])))
    B.track = s => {
     s = Math.max(0, Math.min(L - 1, s))
     let a = 0,
      b = S.length - 1
     while (b - a > 1) {
      const m = (a + b) >> 1
      S[m] <= s ? (a = m) : (b = m)
     }
     const u = (s - S[a]) / (S[b] - S[a] || 1),
      A = P[a],
      C = P[b],
      n = Math.hypot(C[0] - A[0], C[1] - A[1]) || 1
     return [mix(A[0], C[0], u), mix(A[1], C[1], u), -(C[1] - A[1]) / n, (C[0] - A[0]) / n]
    }
    const at = (x, y) => S[P.reduce((k, p, i) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(P[k][0] - x, P[k][1] - y) ? i : k), 0)]
    B.rest = at(xn, box.y + box.h * 0.26)
    B.len = B.rest - at(xf, box.y + box.h * 0.72)
    B.reach = Math.max(60, H - 26 - 205 * I.k - 52 - (box.y + box.h * 0.26))
    for (let s = 0; s < B.len; s += 13) {
     const u = s / B.len
     B.bones.push({g: 0, s, r: s < 56 ? mix(52, 31, smooth(s / 56)) : mix(31, 5, Math.pow((s - 56) / (B.len - 56), 1.7)), u})
    }
    B.faces.push({b: B.bones[0], ox: 0, oy: 0, z: 0.86, type: 'snake'})
    B.look = {gap: 16, s: [16, 27]}
   },
   move(B, t) {
    const head = B.rest * mix(0.28, 1, smooth(Math.min(1, B.all / 2.6))) + Math.sin(t * 1.7) * 12 + B.att * B.reach - B.rage * 16
    for (const b of B.bones) {
     const [x0, y0, nx, ny] = B.track(head - b.s),
      w = Math.sin(b.s * 0.034 - t * 4.4) * (6 + 13 * Math.min(1, b.s / 120)) * (1 - B.att * 0.6)
     b.x = x0 + nx * w + B.kx
     b.y = y0 + ny * w + B.ky
    }
   },
   script(B) {
    const far = B.bones.find(b => b.u > 0.76),
     mid = B.bones.find(b => b.u > 0.4),
     cutAt = c => s => {
      lose(
       B.bones.filter(b => b.s >= c.s - 20),
       170,
      )
     }
    return [
     {at: 0.12, aim: far, run: () => fire(far, cutAt(far))},
     {at: 1.0, run: () => (B.attack = {t: 0, T: 1, duck: 1})},
     {at: 2.1, aim: mid, run: () => fire(mid, cutAt(mid))},
     {at: 2.95, run: () => (B.attack = {t: 0, T: 1, duck: 1})},
     {at: 4},
    ]
   },
  },
  octopus: {
   fits: roomy,
   build(B) {
    const cx = box.x + box.w / 2,
     h = Math.min(box.y - TOP, 190),
     out = Math.min(box.x - 12, 240)
    limb(B, 0, [cx - h * 0.36, box.y - h * 0.18], [cx, box.y - h * 0.66], [cx + h * 0.36, box.y - h * 0.18], h * 0.36, h * 0.36, 12)
    B.bones.push({g: 0, x0: cx, y0: box.y - h * 0.45, r: h * 0.46})
    B.arms = []
    for (const d of [-1, 1])
     [
      [0.05, -0.62, 0.95],
      [0.33, -0.12, 1.05],
      [0.6, 0.3, 1],
     ].forEach(([v, a, l], i) =>
      B.arms.push({
       x: cx + d * (box.w / 2 - 26),
       y: box.y + box.h * v,
       d,
       a,
       len: out * l * 1.12 + 26,
       ph: i * 2.1 + (d > 0 ? 1 : 0),
       low: i === 2,
       i,
      }),
     )
    for (const d of [-1, 1]) B.arms.push({x: cx + d * 62, y: box.y + box.h - 24, d, a: 1.0, len: 150, ph: d, foot: 1})
    B.arms.forEach((a, i) => {
     a.g = i + 1
     for (let k = 0; k <= 15; k++) B.bones.push({g: i + 1, k, r: mix(a.foot ? 25 : 28, 5, Math.pow(k / 15, 1.25))})
    })
    B.faces.push({b: B.bones[13], ox: 0, oy: h * 0.03, z: h / 150, type: 'eye'})
    B.look = {gap: 16, s: [16, 27]}
   },
   move(B, t) {
    for (const b of B.bones) if (!b.g) sway(B, b, t)
    for (const a of B.arms) {
     let x = a.x + B.kx,
      y = a.y + B.ky
     const hit = a.low && a.d === B.side ? B.att : 0,
      aim = Math.atan2(H - 34 - y, (I.x - x) * a.d)
     const st = (a.len / 15) * (1 + hit * 0.45)
     for (const b of B.bones)
      if (b.g === a.g) {
       b.x = x
       b.y = y
       const s = b.k / 15
       let f = a.a + Math.sin(t * 2.3 + a.ph - s * 3.4) * (0.18 + 0.75 * s) + (a.foot ? -0.9 * s : -0.5 * s) - B.rage * 0.5 * (a.foot ? 0 : 1)
       f = mix(f, aim, hit)
       x += Math.cos(f) * a.d * st
       y += Math.sin(f) * st
       if (a.foot) y = Math.min(y, H - 14)
      }
    }
   },
   script(B) {
    const arm = (d, i) => B.arms.find(a => a.d === d && a.i === i),
     hitArm = (at, d, i) => {
      const a = arm(d, i),
       b = B.bones.find(b => b.g === a.g && b.k === 8)
      return {
       at,
       aim: b,
       run: () =>
        fire(b, () =>
         lose(
          B.bones.filter(q => q.g === a.g),
          200,
         ),
        ),
      }
     },
     slap = at => ({at, run: () => (B.attack = {t: 0, T: 0.95, slap: 1})})
    return [hitArm(0.12, B.side, 0), slap(0.85), hitArm(1.95, -B.side, 1), hitArm(2.6, B.side, 1), slap(3.15), {at: 4.2}]
   },
  },
  gang: {
   fits: () => H - box.y - box.h >= 70,
   build(B) {
    const low = H - box.y - box.h,
     d = -B.side,
     tight = !roomy(),
     S = tight ? Math.min(98, low * 0.5) : Math.min(104, low + 8),
     from = tight ? 104 : Math.max(box.x + 14, 190),
     X = v => (B.side < 0 ? v : W - v),
     far = tight ? W - 52 : W - Math.max(92, Math.min(box.x * 0.5, 190))
    B.small = tight
    B.pals = [
     [from + S * 0.42, S * 0.86],
     [mix(from + S * 0.42, far, 0.46), S * 0.98],
     [far, tight ? S * 1.1 : Math.min(200, box.x * 0.8)],
    ].map(([v, s], i) => ({x: X(v), s, i, ph: i * 1.9}))
    B.pals.forEach((p, i) => {
     const s = p.s,
      g = i + 1,
      add = (x0, y0, r) => B.bones.push({g, x0: x0 * s, y0: y0 * s, r: r * s})
     p.body = B.bones.length
     add(0, -0.42, 0.36)
     if (i === 1) {
      add(0, -0.62, 0.27)
      add(0, -0.26, 0.33)
     }
     if (i === 2) {
      add(-0.16, -0.36, 0.31)
      add(0.16, -0.36, 0.31)
     }
     for (const e of [-1, 1]) {
      add(e * 0.2, -0.07, 0.09)
      add(e * 0.27, -0.06, 0.07)
      if (i === 0)
       for (const [a, b, r] of [
        [0.24, -0.72, 0.08],
        [0.3, -0.8, 0.06],
        [0.33, -0.89, 0.035],
       ])
        add(e * a, b, r)
      if (i === 2)
       for (const [a, b, r] of [
        [0.44, -0.5, 0.1],
        [0.53, -0.62, 0.08],
        [0.56, -0.74, 0.06],
        [0.26, -0.72, 0.09],
        [0.3, -0.82, 0.05],
       ])
        add(e * a, b, r)
     }
     if (i === 1)
      for (const [a, b, r] of [
       [0, -0.9, 0.04],
       [0.02, -0.97, 0.03],
       [0.05, -1.04, 0.06],
      ])
       add(a, b, r)
     B.faces.push({b: B.bones[p.body], g, ox: 0, oy: i === 1 ? -0.12 * s : -0.02 * s, z: s / (i === 1 ? 205 : 235), type: i === 1 ? 'eye' : 'angry'})
    })
    B.look = {gap: tight ? 8.5 : 9, s: [9, 15], by: g => (g === 3 && !tight ? {gap: 12.5, s: [13, 21]} : null)}
   },
   move(B, t) {
    for (const b of B.bones) {
     const p = B.pals[b.g - 1],
      hop = Math.abs(Math.sin(t * 4.6 + p.ph)),
      alone = B.faces.length === 1,
      walk = B.side * Math.min(B.p === 'fight' ? B.t * 7 : 0, 24),
      sq = 1 - 0.1 * (1 - hop) * (1 - B.rage)
     b.x = p.x + (alone ? -walk * 0.4 + Math.sin(t * 46) * 1.8 : walk) + b.x0 * (2 - sq) + B.kx * (b.g === B.last ? 1 : 0.15)
     b.y = H - 14 + b.y0 * sq * (1 + B.rage * 0.07) - hop * (alone ? 3 : 12)
    }
   },
   script(B) {
    const kill = (at, g) => ({
     at,
     aim: B.bones[B.pals[g - 1].body],
     run: () =>
      fire(B.bones[B.pals[g - 1].body], () => {
       B.last = g
       lose(
        B.bones.filter(b => b.g === g),
        300,
       )
       B.faces = B.faces.filter(f => f.g !== g)
       if (B.faces.length === 1) B.faces[0].sad = 1
      }),
    })
    return [kill(0.12, 1), {at: 0.95, run: spit}, kill(2.0, 2), {at: 3.1}]
   },
  },
 }
 const pickBone = (B, f) => {
   const g = B.bones.filter(f)
   return g[Math.floor(rnd(0.3, 0.75) * g.length)] || B.faces[0].b
  },
  shootAt = (at, b, R) => ({
   at,
   aim: b,
   run: () =>
    fire(b, s => {
     if (b.g === 1 || b.g === -1)
      lose(
       B.bones.filter(q => q.g === b.g && q.y0 > b.y0 - 8),
       200,
      )
     lose(
      B.bones.filter(q => q !== B.faces[0].b && Math.hypot(q.x - s.tx, q.y - s.ty) < R * 0.62),
      220,
     )
     for (const l of [...letters]) if (l.m && Math.hypot(l.x - s.tx, l.y - s.ty) < R) burst(l, 220)
    }),
  })
 const faceAt = f => [f.b.x + f.ox, f.b.y + f.oy],
  VOID = {angry: [70, 54, 58], eye: [52, 74, 54], snake: [50, 50, 66]}
 let bag = []
 const start = want => {
  if (page === 'settings') return false
  const can = Object.keys(KINDS).filter(k => KINDS[k].fits())
  if (want && !can.includes(want)) want = null
  if (!can.length) return false
  if (!want) {
   bag = bag.filter(k => can.includes(k))
   if (!bag.length) bag = can.sort(() => Math.random() - 0.5)
   want = bag.pop()
  }
  const tight = !roomy(),
   side = tight ? -1 : I.x < W / 2 ? -1 : 1,
   lane = tight ? 56 : Math.max(60, Math.min(box.x * 0.45, box.x - 16))
  B = {
   kind: want,
   K: KINDS[want],
   bones: [],
   faces: [],
   p: 'gather',
   t: 0,
   all: 0,
   side,
   home: [side < 0 ? lane : W - lane, H - (tight ? 26 : 22)],
   form: 0,
   eye: 0,
   mouth: 0,
   rage: 0,
   att: 0,
   attack: null,
   kx: 0,
   ky: 0,
   shots: [],
   spits: [],
   done: 0,
   charge: 0,
   dead: 0,
   glint: 0,
   steps: null,
  }
  B.K.build(B)
  /* find a place on the body for every letter, as it will stand when it is complete */
  B.all = 9
  B.K.move(B, 0)
  B.all = 0
  const pts = [],
   heavy = []
  let sum = 0
  for (const b of B.bones) heavy.push((sum += b.r * b.r + 30))
  for (let i = 0; i < 12000 && pts.length < 300; i++) {
   const q = Math.random() * sum,
    b = B.bones[heavy.findIndex(v => v >= q)],
    a = rnd(0, 6.3),
    e = Math.sqrt(Math.random()) * b.r * 0.94,
    dx = Math.cos(a) * e,
    dy = Math.sin(a) * e,
    u = b.x + dx,
    v = b.y + dy,
    look = B.look.by?.(b.g) || B.look
   if (u > box.x + 12 && u < box.x + box.w - 12 && v > box.y + 12 && v < box.y + box.h - 12) continue
   if (
    B.faces.some(f => {
     const [m, n] = faceAt(f),
      V = VOID[f.type]
     return Math.abs(u - m) < V[0] * f.z && v > n - V[1] * f.z && v < n + V[2] * f.z
    })
   )
    continue
   if (pts.some(p => (p.u - u) ** 2 + (p.v - v) ** 2 < look.gap ** 2)) continue
   pts.push({b, dx, dy, u, v, s: rnd(...look.s)})
  }
  pts.sort(() => Math.random() - 0.5)
  while (letters.length < pts.length) {
   spawn(true)
   const l = letters.at(-1),
    e = turn % 4
   l.in = 1
   l.x = e === 0 ? -30 : e === 1 ? W + 30 : rnd(0, W)
   l.y = e < 2 ? rnd(TOP, H) : H + 30
  }
  letters.forEach((l, i) => {
   const p = pts[i]
   l.s0 = l.s
   l.free = 0
   l.go = null
   if (p) l.m = {...p, wait: rnd(0, 1.1), v: 0}
  })
  if (!I.pen) {
   I.pen = true
   shot.on = false
  }
  I.up = 0
  set('battle')
  return true
 }
 const phase = p => {
  B.p = p
  B.t = 0
  B.done = 0
 }
 const spot = l => {
  const b = l.m.b,
   j = B.rage * 2.2
  return [b.x + l.m.dx + (j ? Math.sin(B.all * 61 + l.m.u) * j : 0), b.y + l.m.dy + (j ? Math.cos(B.all * 57 + l.m.u) * j : 0)]
 }
 const BLUE = '73,93,243',
  splash = (a, b, n, v, c = BLUE, al = 0.92, big = 6) => {
   if (drops.length > 900) n = Math.ceil(n / 3)
   for (let i = 0; i < n; i++) {
    const d = rnd(0, 6.3),
     q = rnd(0.15, 1) * v
    drops.push({x: a, y: b, vx: Math.cos(d) * q, vy: Math.sin(d) * q, r: rnd(1.3, big), t: rnd(0, 0.7), c, a: al})
   }
  }
 const nib = () => {
  const a = I.arm,
   R = 42 + 34 * Math.max(0, -Math.sin(a)),
   u = 184 + Math.cos(a) * R + Math.cos(I.hold) * 86,
   v = 156 + Math.sin(a) * R + Math.sin(I.hold) * 86
  return [I.x + I.face * (u - 135) * I.k, I.y + (v - 222 - I.up) * I.k]
 }
 const behind = (a, b) => roomy() && b < box.y + box.h && Math.abs(a - I.x) > box.x * 0.7
 const aimAt = (a, b, dt, sp = 14) => {
  const d = Math.max(-1.4, Math.min(0.3, Math.atan2(b - (I.y - 70 * I.k), (a - I.x) * I.face)))
  I.arm += (d - I.arm) * Math.min(1, dt * sp)
  I.hold += (d - I.hold) * Math.min(1, dt * sp)
 }
 /* ink goes up beside the login box and over it, or along the floor under it */
 const fire = (b, hit, big, ox = 0, oy = 0) => {
  const [u, v] = nib(),
   a = b.x + ox,
   c = b.y + oy,
   over = behind(a, c),
   low = roomy() && !over && c > box.y + box.h - 20
  B.shots.push({
   b,
   ox,
   oy,
   hit,
   x0: u,
   y0: v,
   cx: over ? u + (a - u) * 0.02 : (u + a) / 2,
   cy: over ? Math.min(c, box.y) - 150 : low ? Math.max(v, c) + 26 : Math.min(v, c) - 30,
   x: u,
   y: v,
   tx: a,
   ty: c,
   t: 0,
   T: over ? 0.5 : 0.32,
   big,
  })
  splash(u, v, big ? 14 : 6, big ? 190 : 120)
  I.lean = -0.24
  I.vx = -I.face * (big ? 260 : 110)
 }
 const curve = (s, t) => {
  const v = 1 - t
  return [v * v * s.x0 + 2 * v * t * s.cx + t * t * s.tx, v * v * s.y0 + 2 * v * t * s.cy + t * t * s.ty]
 }
 const burst = (l, v) => {
  splash(l.x, l.y, l.m && letters.length > 120 ? 3 : 6, v)
  letters.splice(letters.indexOf(l), 1)
 }
 const lose = (gone, v) => {
  const g = new Set(gone)
  if (!g.size) return
  for (const l of [...letters]) if (l.m && g.has(l.m.b)) burst(l, v)
  for (const b of g) if (Math.random() < 0.5) splash(b.x, b.y, 2, v)
  B.bones = B.bones.filter(b => !g.has(b) || B.faces.some(f => f.b === b && f.g !== b.g))
 }
 const strike = s => {
  const n = Math.hypot(s.tx - s.x0, s.ty - s.y0) || 1
  B.kx += ((s.tx - s.x0) / n) * (s.big ? 26 : 15)
  B.ky -= 6
  splash(s.tx, s.ty, s.big ? 70 : 26, s.big ? 430 : 260, BLUE, 0.95, s.big ? 11 : 8)
  if (s.big) return phase('hit')
  s.hit(s)
  for (const l of letters)
   if (l.m) {
    const d = Math.hypot(l.x - s.tx, l.y - s.ty) || 1
    if (d < 130) {
     l.vx += ((l.x - s.tx) / d) * 360
     l.vy += ((l.y - s.ty) / d) * 360
    }
   }
 }
 const spit = () => {
  const [fx, fy] = faceAt(B.faces.at(-1)),
   t = SET[Math.floor(rnd(0, SET.length))],
   over = behind(fx, fy)
  B.mouth = 1
  B.spits.push({
   l: {t: t[0], f: t[1], x: fx, y: fy, s: 34, r: 0, w: 0, hot: 1},
   x0: fx,
   y0: fy + 16,
   cx: over ? I.x : (fx + I.x) / 2,
   cy: over ? TOP - 40 : fy > box.y + box.h - 10 && roomy() ? H - 60 : fy - 70,
   tx: I.x,
   ty: I.y - 40 * I.k,
   t: 0,
   T: 0.72,
  })
 }
 const scatter = kill => {
  const [cx, fy] = faceAt(B.faces.at(-1)),
   n = many()
  const gang = letters.filter(l => l.m).sort(() => Math.random() - 0.5)
  let keep = Math.max(0, n - (letters.length - gang.length))
  const goals = []
  for (let i = 0; i < 2500 && goals.length < keep; i++) {
   const a = rnd(28, W - 28),
    b = rnd(TOP + 14, H - 26)
   if (!inCard(a, b, 24) && !goals.some(g => Math.hypot(g[0] - a, g[1] - b) < (i < 1500 ? 66 : 44))) goals.push([a, b])
  }
  for (const l of gang) {
   const a = l.x - cx,
    b = l.y - fy,
    d = Math.hypot(a, b) || 1,
    v = rnd(260, 760)
   if (keep-- > 0) {
    l.vx = (a / d) * v
    l.vy = (b / d) * v + rnd(-60, 60)
    l.m = null
    l.s = l.s0
    l.free = 2.1
    l.go = goals.pop()
   } else if (kill) burst(l, 360)
   else letters.splice(letters.indexOf(l), 1)
  }
  while (letters.length + later.length < n) later.push(rnd(0.3, 1.6))
 }
 const calmDown = () => {
  B = null
  due = rnd(45, 75)
  I.tool = 0
  I.pop = 1
  I.mood = 0
  I.up = 0
  target = null
  set('chase')
 }
 const battle = dt => {
  B.t += dt
  B.all += dt
  const t = B.t,
   p = B.p,
   d = dt * 60
  for (const b of B.bones) {
   b.px = b.x
   b.py = b.y
  }
  B.K.move(B, B.all)
  const boss = B.faces.at(-1),
   [fx, fy] = faceAt(boss)
  let see = {x: fx, y: fy}
  B.kx *= Math.exp(-dt * 6)
  B.ky *= Math.exp(-dt * 6)
  I.lean *= Math.exp(-dt * 8)
  I.vx *= Math.exp(-dt * 7)
  I.vy *= Math.exp(-dt * 7)
  B.glint = Math.max(0, B.glint - dt * 1.5)
  const face = () => {
    I.face = Math.abs(fx - I.x) < 34 ? -B.side : fx > I.x ? 1 : -1
   },
   rest = () => {
    I.arm += (ARM - I.arm) * Math.min(1, dt * 9)
    I.hold += (HOLD - I.hold) * Math.min(1, dt * 9)
   }
  if (p === 'gather') {
   B.form = smooth(t / 2.2)
   rest()
   if (t > 0.6) I.mood = -2
   if (t > 0.9) {
    const q = steer(...B.home, I.k * 620, dt)
    if (q > 22 && Math.abs(I.vx) > 14) I.face = I.vx > 0 ? 1 : -1
    else face()
   } else face()
   if (t > 2.7 && (Math.hypot(I.x - B.home[0], I.y - B.home[1]) < 26 || t > 4.5)) phase('roar')
  }
  if (p === 'roar') {
   face()
   rest()
   B.eye = t < 0.3 ? smooth(t / 0.3) * 1.25 : 1.25 - 0.25 * smooth((t - 0.3) / 0.2)
   const q = t < 0.45 ? 0 : t < 0.65 ? (t - 0.45) / 0.2 : t < 1.35 ? 1 : Math.max(0, 1 - (t - 1.35) / 0.2)
   B.mouth = q
   B.rage = q
   I.lean = q * -0.13 + Math.sin(t * 50) * 0.022
   I.vx = -I.face * q * 26
   if (t > 1.6) {
    B.rage = 0
    phase('pull')
   }
  }
  if (p === 'pull') {
   face()
   B.mouth = 0.15
   if (t < 0.36) {
    const q = smooth(t / 0.36)
    I.arm = mix(ARM, 2.1, q)
    I.hold = mix(HOLD, 1.9, q)
    I.mood = t > 0.2 ? 0 : -2
   } else {
    if (!I.tool) {
     I.tool = 1
     I.pop = 0.2
     I.mood = 2
     B.glint = 1
    }
    I.pop = Math.min(1, I.pop + dt * 4.5)
    const e = smooth((t - 0.36) / 0.3)
    I.arm = mix(2.1, -1.15, e)
    I.hold = mix(1.9, -1.15, e)
    I.lean = 0.05
   }
   if (t > 1.15) phase('fight')
  }
  if (p === 'fight') {
   face()
   I.vx += (B.home[0] - I.x) * 30 * dt
   const S = (B.steps = B.steps || B.K.script(B)),
    next = S.slice(B.done).find(s => s.aim),
    w = next ? next.aim : {x: fx, y: fy}
   see = w
   if (!B.spits.length && !B.attack) aimAt(w.x, behind(w.x, w.y) ? TOP : w.y, dt)
   const s = S[B.done]
   if (s && t > s.at) {
    B.done++
    s.run?.()
   }
   B.mouth += (0.15 - B.mouth) * Math.min(1, dt * 3)
   if (B.attack) {
    const a = B.attack
    a.t += dt / a.T
    const q = a.t
    B.att = q < 0.25 ? -0.14 * smooth(q / 0.25) : q < 0.5 ? mix(-0.14, 1, smooth((q - 0.25) / 0.25)) : Math.max(0, 1 - smooth((q - 0.56) / 0.44))
    B.mouth = q > 0.2 && q < 0.55 ? 1 : B.mouth
    see = {x: fx, y: fy}
    if (a.duck && q > 0.32 && q < 0.78) I.sq = Math.max(I.sq, 0.4 * Math.sin(((q - 0.32) / 0.46) * Math.PI))
    if (a.slap) {
     I.up = q > 0.34 && q < 0.86 ? Math.sin(((q - 0.34) / 0.52) * Math.PI) * 96 : 0
     if (q >= 0.5 && !a.hit) {
      a.hit = 1
      splash(I.x, H - 22, 22, 230, dark ? '242,242,240' : '25,27,64', 0.45, 5)
     }
    }
    if (q >= 1) {
     B.attack = null
     B.att = 0
     I.up = 0
     if (a.slap) I.sq = 0.15
    }
   }
   if (B.done >= S.length && !B.attack && !B.spits.length && !B.fired) {
    B.charge = Math.min(1, B.charge + dt * 1.15)
    I.lean = -0.1 + Math.sin(t * 70) * 0.018 * B.charge
    if (Math.random() < 0.5 * d) {
     const [u, v] = nib(),
      a = rnd(0, 6.3)
     drops.push({
      x: u + Math.cos(a) * 34,
      y: v + Math.sin(a) * 34,
      vx: -Math.cos(a) * 170,
      vy: -Math.sin(a) * 170,
      r: rnd(1.4, 3),
      t: 2.2,
      c: BLUE,
      a: 0.95,
     })
    }
    if (B.charge >= 1) {
     B.fired = 1
     B.charge = 0
     fire(boss.b, null, true, boss.ox, boss.oy)
    }
   }
   for (const s of [...B.spits]) {
    s.t += dt / s.T
    ;[s.l.x, s.l.y] = curve(s, Math.min(1, s.t))
    s.l.r += dt * 9
    see = s.l
    const h = (s.t - 0.68) / 0.5
    if (h > 0) I.up = Math.max(0, Math.sin(Math.min(1, h) * Math.PI)) * 70
    if (s.t >= 1 && !s.hit) {
     s.hit = 1
     splash(s.tx, s.ty + 20, 14, 170, dark ? '242,242,240' : '25,27,64', 0.45, 4)
    }
    if (s.t > 1.22) {
     B.spits.splice(B.spits.indexOf(s), 1)
     I.up = 0
     I.sq = 0.15
    }
   }
  }
  for (const s of [...B.shots]) {
   s.t += dt / s.T
   const q = Math.min(1, s.t)
   s.tx += (s.b.x + s.ox - s.tx) * Math.min(1, dt * 20)
   s.ty += (s.b.y + s.oy - s.ty) * Math.min(1, dt * 20)
   ;[s.x, s.y] = curve(s, q)
   if (Math.random() < 0.6 * d)
    drops.push({x: s.x, y: s.y, vx: rnd(-25, 25), vy: rnd(-10, 50), r: rnd(1.2, s.big ? 5 : 3.4), t: rnd(0.8, 1.6), c: BLUE, a: 0.9})
   if (q >= 1) {
    B.shots.splice(B.shots.indexOf(s), 1)
    strike(s)
   }
  }
  if (p === 'hit') {
   B.dead = 1
   B.rage = 1.6
   B.mouth = 0.5
   I.mood = 2
   if (t > 0.5) {
    B.eye = 0
    splash(fx, fy, Math.min(110, 60 + B.bones.length), 760, BLUE, 0.95, 13)
    for (const b of B.bones) if (Math.random() < 0.35) splash(b.x, b.y, 3, 300)
    scatter(true)
    B.form = 0
    phase('win')
   }
  }
  if (p === 'win') {
   B.rage = 0
   I.mood = t < 1.5 ? 1 : 0
   I.up = t < 1.3 ? Math.abs(Math.sin(t * 7.2)) * 30 : 0
   if (t < 1.35) {
    I.arm = -1.25 + Math.sin(t * 14) * 0.18
    I.hold = -1.25 + (t < 1 ? t * Math.PI * 4 : Math.PI * 4)
   } else if (t < 1.7) {
    const q = smooth((t - 1.35) / 0.3)
    I.arm = mix(-1.25, 2.1, q)
    I.hold = mix(-1.25, 1.9, q)
   } else {
    I.tool = 0
    rest()
   }
   if (t > 2) return (calmDown(), null)
  }
  return see
 }
 const bodyShade = () => {
  if (!B || B.form <= 0) return
  x.save()
  x.globalAlpha = 0.075 * B.form
  x.beginPath()
  for (const b of B.bones) {
   x.moveTo(b.x + b.r, b.y)
   x.arc(b.x, b.y, b.r, 0, 7)
  }
  x.fill()
  x.restore()
 }
 const drawFaces = () => {
  if (!B || B.eye <= 0) return
  const INKC = dark ? '#f2f2f0' : NAVY,
   RED = dark ? '#ff7d68' : '#e23f28'
  for (const f of B.faces) {
   const z = f.z,
    [X0, Y] = faceAt(f),
    X = X0 + (B.rage ? Math.sin(B.all * 60) * 3 * B.rage : 0),
    a = I.x - X,
    b = I.y - 60 - Y,
    n = Math.hypot(a, b) || 1,
    lx = B.dead ? 0 : (a / n) * 5 * z,
    ly = B.dead ? 0 : (b / n) * 3 * z,
    o = (5 + B.mouth * 11) * z,
    eye = B.dead ? '×' : '@',
    tilt = f.sad ? -0.42 : 0.42
   const put = (t, u, v, size, c, r = 0, fy = 1) => {
    x.save()
    x.translate(u, v)
    x.rotate(r)
    x.scale(1, fy)
    x.fillStyle = c
    x.font = `800 ${size}px Fig`
    x.fillText(t, 0, 0)
    x.restore()
   }
   x.save()
   x.translate(X, Y)
   x.scale(B.eye, B.eye)
   if (f.type === 'eye') {
    put(eye, lx * 1.6, -14 * z + ly * 1.6, (B.dead ? 92 : 80) * z, RED)
    put('–', 0, -58 * z - B.rage * 3, 74 * z, INKC, f.sad ? 0 : -0.06)
    for (let i = -1; i <= 1; i++) {
     put('V', i * 19 * z, 36 * z - o * 0.4, 25 * z, INKC)
     if (B.mouth > 0.3) put('V', i * 19 * z, 36 * z + o * 1.05, 25 * z, INKC, 0, -1)
    }
   } else if (f.type === 'snake') {
    for (const d of [-1, 1]) {
     put(eye, d * 24 * z + lx, -14 * z + ly, (B.dead ? 46 : 38) * z, RED)
     put('–', d * 24 * z, -38 * z - B.rage * 3, 42 * z, INKC, d * -0.42)
     put('V', d * 15 * z, 20 * z, 28 * z, INKC)
    }
    if (B.mouth > 0.05) put('Y', Math.sin(B.all * 9) * 3 * z, (32 + B.mouth * 16) * z, (24 + B.mouth * 18) * z, RED, Math.sin(B.all * 13) * 0.16, -1)
   } else {
    for (const d of [-1, 1]) {
     put(eye, d * 33 * z + lx, -15 * z + ly, (B.dead ? 54 : 46) * z, RED)
     put('–', d * 32 * z, -44 * z - B.rage * 3, 50 * z, INKC, d * -tilt)
    }
    for (let i = -2; i <= 2; i++) {
     put('V', i * 18 * z, 30 * z - o * 0.55 - Math.abs(i) * 1.5, 25 * z, INKC)
     if (i < 2 || B.mouth > 0.3) put('V', i * 18 * z + 9 * z * (1 - B.mouth), 30 * z + o * 0.95, 25 * z, INKC, 0, -1)
    }
   }
   x.restore()
  }
 }
 const step = dt => {
  since += dt
  for (let i = later.length; i--;)
   if ((later[i] -= dt) <= 0) {
    later.splice(i, 1)
    spawn(true)
   }
  if (!B) {
   due -= dt
   if (due <= 0 && mode === 'chase' && I.pen) {
    if (typing() || !start()) due = 4
   }
  }
  const [cx, cy] = mid()
  let lookAt = target
  if (mode === 'battle' && B) lookAt = battle(dt) || target
  I.sq *= Math.exp(-dt * 9)
  if (mode === 'chase') {
   if (wish) set('aim')
   else if (typing()) {
    I.vx *= Math.exp(-dt * 6)
    I.vy *= Math.exp(-dt * 6)
    since = 0
    target = null
    lookAt = {x: box.x + box.w / 2, y: box.y + box.h / 2}
   } else {
    if (!target || !letters.includes(target)) choose()
    const d = steer(target.x - Math.sign(target.x - I.x) * 66, target.y + 58 * I.k * 2, I.k * 430, dt),
     far = Math.hypot(target.x - cx, target.y - cy)
    if (since > 1.1 && far < 230 && far > 62 && !inCard(I.x, I.y - 50, 24) && !inCard(target.x, target.y, 6) && Math.abs(target.x - I.x) > 30)
     set('aim')
    else if (since > 6) (choose(), (since = 0.5))
   }
  }
  if (mode === 'aim') {
   I.vx *= Math.exp(-dt * 9)
   I.vy *= Math.exp(-dt * 9)
   const g = wish || target
   if (!g || (!wish && !letters.includes(g))) {
    set('chase')
   } else {
    lookAt = g
    I.face = g.x > I.x ? 1 : -1
    const q = Math.min(1, since / 0.34),
     e = q * q * (3 - 2 * q)
    I.arm = ARM + (-1.5 - ARM) * e
    I.hold = HOLD + (-0.12 - HOLD) * e
    I.lean = -0.17 * e
    if (since > 0.46) set('throw')
   }
  }
  if (mode === 'throw') {
   const q = Math.min(1, since / 0.13)
   I.arm = -1.5 + 1.55 * q
   I.hold = -0.12 + q * 0.35
   I.lean = -0.17 + 0.36 * q
   if (q >= 0.45 && I.pen) release()
   if (since > 0.34) set('watch')
  }
  if (mode === 'watch') {
   I.vx *= Math.exp(-dt * 8)
   I.vy *= Math.exp(-dt * 8)
   lookAt = shot
   I.lean *= Math.exp(-dt * 8)
   I.arm += (ARM - I.arm) * Math.min(1, dt * 7)
   if (!shot.flying && since > 0.1) {
    if (I.mood > 0.5 && since < 0.75) I.up = Math.abs(Math.sin(since * 9)) * 18
    else if (I.mood < -0.5 && since < 0.8) I.lean = Math.sin(since * 26) * 0.05
    else {
     I.up = 0
     shot.side = shot.lx > I.x ? 1 : -1
     set('fetch')
    }
   }
  }
  if (mode === 'fetch') {
   lookAt = {x: shot.lx, y: shot.ly}
   I.mood *= Math.exp(-dt * 1.5)
   const d = steer(shot.lx - shot.side * 18, Math.min(H - 12, shot.ly + 4), I.k * 430, dt)
   if (d < 16) {
    set('grab')
   }
  }
  if (mode === 'grab') {
   I.vx *= 0.8
   I.vy *= 0.8
   I.sq = Math.sin(Math.min(1, since / 0.26) * Math.PI) * 0.16
   I.arm = 1.1
   if (since > 0.13 && !I.pen) {
    I.pen = true
    shot.on = false
   }
   if (since > 0.27) {
    I.arm = ARM
    I.hold = HOLD
    I.mood = 0
    target = null
    set('chase')
   }
  }
  if (mode === 'chase' || mode === 'fetch') {
   I.arm += (ARM + Math.sin(I.phase) * 0.12 - I.arm) * Math.min(1, dt * 9)
   I.hold += (HOLD - I.hold) * Math.min(1, dt * 9)
   I.lean *= Math.exp(-dt * 7)
   if (Math.abs(I.vx) > 14) I.face = I.vx > 0 ? 1 : -1
  }
  I.x += I.vx * dt
  I.y += I.vy * dt
  I.x = Math.max(B ? 66 * I.k * 1.7 : 40, Math.min(W - (B ? 66 * I.k * 1.7 : 40), I.x))
  I.y = Math.max(TOP + 100 * I.k * 2, Math.min(H - 10, I.y))
  const sp = Math.hypot(I.vx, I.vy)
  I.run += (Math.min(1, sp / 110) - I.run) * Math.min(1, dt * 12)
  I.phase += dt * (4 + (sp / I.k) * 0.034) * (I.run > 0.05 ? 1 : 0)
  if (lookAt) {
   const a = lookAt.x - cx,
    b = lookAt.y - cy,
    d = Math.hypot(a, b) || 1
   I.look[0] += ((a / d) * I.face - I.look[0]) * Math.min(1, dt * 9)
   I.look[1] += (b / d - I.look[1]) * Math.min(1, dt * 9)
  }
  nextBlink -= dt
  I.blink = nextBlink < 0.16 ? Math.sin((Math.max(0, nextBlink) / 0.16) * Math.PI) : 0
  if (nextBlink < 0) nextBlink = rnd(2, 5)
  if (shot.on) {
   if (shot.flying) {
    shot.t += dt
    const q = Math.min(1, shot.t / shot.T)
    shot.x = shot.x0 + (shot.tx - shot.x0) * q
    shot.y = shot.y0 + (shot.ty - shot.y0) * q - Math.sin(q * Math.PI) * 26
    shot.ang = shot.a + shot.spin * (1 - q) * -1
    const l = shot.l
    if (l && letters.includes(l)) {
     if (shot.miss) {
      if (q > 0.62 && !l.dodge) {
       l.dodge = 1
       const n = Math.hypot(shot.vx, shot.vy)
       l.vx = (-shot.vy / n) * 330
       l.vy = (shot.vx / n) * 330
      }
     } else {
      shot.tx += (l.x - shot.tx) * Math.min(1, dt * 14)
      shot.ty += (l.y - shot.ty) * Math.min(1, dt * 14)
     }
    }
    if (q >= 1) {
     if (l && !shot.miss && letters.includes(l)) {
      hit(l)
      I.mood = 1
     } else {
      const n = letters.find(m => Math.hypot(m.x - shot.x, m.y - shot.y) < m.s * 0.7)
      if (n && !shot.miss) {
       hit(n)
       I.mood = 1
      } else I.mood = -1
      if (l) l.dodge = 0
     }
     land()
     since = 0
    }
   } else {
    shot.lt = Math.min(1, shot.lt + dt * 3.4)
    const q = shot.lt
    shot.x = shot.fx + (shot.lx - shot.fx) * q
    shot.y = shot.fy + (shot.ly - shot.fy) * q - Math.sin(q * Math.PI) * 24
    let d = 1.15 - shot.a0
    d = Math.atan2(Math.sin(d), Math.cos(d))
    shot.ang = shot.a0 + d * q
   }
  }
  for (const l of letters) {
   l.in = Math.min(1, l.in + dt * 0.9)
   if (l.free) {
    l.free = Math.max(0, l.free - dt)
    if (l.go) {
     if (l.free < 1.75) {
      l.vx += ((l.go[0] - l.x) * 16 - l.vx * 6.5) * dt
      l.vy += ((l.go[1] - l.y) * 16 - l.vy * 6.5) * dt
     }
     if (!l.free) l.go = null
    }
    l.hot *= Math.exp(-dt * 3)
    l.x = Math.max(14, Math.min(W - 14, l.x + l.vx * dt))
    l.y = Math.max(TOP, Math.min(H - 14, l.y + l.vy * dt))
    l.ma = Math.max(0, (l.ma || 0) - dt * 0.8)
    continue
   }
   if (l.m && B) {
    const m = l.m
    m.wait -= dt
    l.w += dt * 2
    l.hot += (0.25 - l.hot) * Math.min(1, dt * 4)
    if (m.wait <= 0) {
     m.v = Math.min(1, m.v + dt * 0.8)
     const [a, b] = spot(l),
      K = mix(9, 230, m.v),
      D = mix(4.2, 25, m.v),
      u = a - l.x,
      v = b - l.y
     l.vx += (u * K - v * (1 - m.v) * 7 - l.vx * D) * dt
     l.vy += (v * K + u * (1 - m.v) * 7 - l.vy * D) * dt
     l.s += (m.s - l.s) * Math.min(1, dt * 3)
    }
    const f = m.wait <= 0 && m.b.px !== undefined ? m.v * 0.85 : 0
    l.x += l.vx * dt + (f ? (m.b.x - m.b.px) * f : 0)
    l.y += l.vy * dt + (f ? (m.b.y - m.b.py) * f : 0)
    l.ma = m.v
    continue
   }
   l.ma = Math.max(0, (l.ma || 0) - dt * 0.8)
   const a = l.x - cx,
    b = l.y - cy,
    d = Math.hypot(a, b) || 1,
    prey = l === target && !B && (mode === 'chase' || mode === 'aim')
   let fear = Math.max(0, 1 - d / (prey ? 210 : 120))
   if (fear) {
    const f = (prey ? 560 : 420) * fear
    l.vx += (a / d) * f * dt
    l.vy += (b / d) * f * dt
   }
   l.hot += ((prey ? 1 : Math.min(0.7, fear * 1.3)) - l.hot) * Math.min(1, dt * 5)
   l.w += dt * (1 + l.hot * 13)
   const m = l.s * 0.6 + 8
   if (l.x < m) l.vx += (m - l.x) * 9 * dt
   if (l.x > W - m) l.vx -= (l.x - W + m) * 9 * dt
   if (l.y < TOP + m) l.vy += (TOP + m - l.y) * 9 * dt
   if (l.y > H - m) l.vy -= (l.y - H + m) * 9 * dt
   if (inCard(l.x, l.y, m)) {
    const s = [
     [l.x - box.x + m, -1, 0],
     [box.x + box.w + m - l.x, 1, 0],
     [l.y - box.y + m, 0, -1],
     [box.y + box.h + m - l.y, 0, 1],
    ].sort((p, q) => p[0] - q[0])[0]
    l.vx += s[1] * 260 * dt
    l.vy += s[2] * 260 * dt
   }
   for (const o of letters)
    if (o !== l && !o.m) {
     const u = l.x - o.x,
      v = l.y - o.y,
      e = u * u + v * v
     if (e < 2100 && e > 1) {
      l.vx += (u / e) * 900 * dt
      l.vy += (v / e) * 900 * dt
     }
    }
   const s = Math.hypot(l.vx, l.vy) || 1,
    cap = l.free ? 780 : l.dodge ? 330 : prey ? I.k * 265 : fear ? 100 : 10 + (s - 10) * Math.exp(-dt * 2)
   if (s > cap) {
    l.vx *= cap / s
    l.vy *= cap / s
   }
   if (s < 7) {
    l.vx *= 1.05
    l.vy *= 1.05
   }
   l.x = Math.max(l.s * 0.55, Math.min(W - l.s * 0.55, l.x + l.vx * dt))
   l.y = Math.max(TOP, Math.min(H - l.s * 0.5, l.y + l.vy * dt))
  }
  for (const d of drops) {
   d.t += dt
   d.x += d.vx * dt
   d.y += d.vy * dt
   d.vx *= Math.exp(-dt * 5)
   d.vy *= Math.exp(-dt * 5)
  }
  drops = drops.filter(d => d.t < 2.6)
  for (const s of stains) s.t += dt
  stains = stains.filter(s => s.t < 0.3)
 }
 const glyph = (l, al, sc = 1) => {
  x.save()
  x.translate(l.x, l.y - Math.abs(Math.sin(l.w)) * 7 * l.hot)
  x.rotate(l.r + Math.sin(l.w) * (0.05 + 0.17 * l.hot))
  x.scale(sc, sc)
  x.globalAlpha = al
  x.font = `600 ${l.s}px ${l.f},Fig,sans-serif`
  x.fillText(l.t, 0, 0)
  x.restore()
 }
 const paint = () => {
  x.setTransform(sharp, 0, 0, sharp, 0, 0)
  x.clearRect(0, 0, W, H)
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillStyle = dark ? '#f2f2f0' : NAVY
  bodyShade()
  for (const l of letters) glyph(l, Math.min(1, 0.13 + 0.27 * l.hot + 0.42 * (l.ma || 0)) * l.in)
  if (B) {
   x.font = ''
   for (const s of B.spits) if (!s.hit) glyph(s.l, 0.85)
  }
  drawFaces()
  for (const s of stains) glyph(s.l, 0.4 * (1 - s.t / 0.3), 1 + s.t * 3)
  for (const d of drops) {
   x.fillStyle = `rgba(${d.c},${(d.a || 0.42) * Math.min(1, (2.6 - d.t) / 1.6)})`
   x.beginPath()
   x.arc(d.x, d.y, d.r, 0, 7)
   x.fill()
  }
  const pencil = () => {
   if (!shot.on) return
   x.save()
   x.translate(shot.x, shot.y)
   x.rotate(shot.ang)
   x.scale(I.k * 0.92, I.k * 0.92)
   x.translate(shot.flying ? 66 : 66 * (1 - shot.lt), 0)
   x.lineJoin = x.lineCap = 'round'
   drawPen()
   x.restore()
  }
  if (B) {
   x.fillStyle = IRIS
   for (const s of B.shots)
    for (let i = 0; i < 9; i++) {
     const q = s.t - i * 0.028
     if (q < 0) continue
     const [a, b] = curve(s, Math.min(1, q))
     x.beginPath()
     x.arc(a, b, (s.big ? 19 : 9.5) * (1 - i / 10), 0, 7)
     x.fill()
    }
   if (B.charge) {
    const [a, b] = nib()
    x.beginPath()
    x.arc(a, b, 3 + 15 * B.charge + Math.sin(B.all * 40), 0, 7)
    x.fill()
   }
  }
  if (shot.on && !shot.flying && shot.ly < I.y) (pencil(), drawInky(I))
  else {
   drawInky(I)
   pencil()
  }
  if (B && B.glint > 0 && I.tool) {
   const [a, b] = nib(),
    q = Math.sin(B.glint * Math.PI) * 15
   x.save()
   x.translate(a, b)
   x.rotate(B.glint * 2)
   x.fillStyle = CORAL
   x.beginPath()
   for (let i = 0; i < 8; i++) {
    const g = (i * Math.PI) / 4,
     h = i % 2 ? q * 0.22 : q
    x.lineTo(Math.cos(g) * h, Math.sin(g) * h)
   }
   x.fill()
   x.restore()
  }
 }
 let last = 0,
  frame = 0
 const tick = n => {
  const dt = Math.min(0.033, (n - last) / 1000 || 0)
  last = n
  if (!document.hidden) {
   step(dt)
   paint()
  }
  frame = requestAnimationFrame(tick)
 }

 /* ---------- the page around it ---------- */
 const still = matchMedia('(prefers-reduced-motion:reduce)'),
  night = matchMedia('(prefers-color-scheme:dark)')
 const measure = () => {
  const w = room.getBoundingClientRect(),
   r = card.getBoundingClientRect()
  if (!w.width || !w.height) return
  box = {x: r.left - w.left, y: r.top - w.top, w: r.width, h: r.height}
  const s = Math.min(2, devicePixelRatio || 1)
  if (W !== w.width || H !== w.height || s !== sharp) {
   const first = !W
   W = w.width
   H = w.height
   sharp = s
   canvas.width = W * sharp
   canvas.height = H * sharp
   I.k = W < 560 ? 0.42 : W > 1000 ? 0.66 : 0.54
   if (first) {
    I.x = W < 560 ? 80 : Math.max(80, box.x * 0.42)
    I.y = W < 560 ? H - 60 : H * 0.62
   }
  }
  fill()
  if (still.matches) paint()
 }
 const endFight = () => {
  if (!B) return
  if (B.p !== 'win') scatter(false)
  calmDown()
 }
 const recolour = () => {
  dark = night.matches
  if (W) paint()
 }
 night.addEventListener('change', recolour)
 /* Inky throws his pencil where the reader clicks. */
 room.addEventListener('click', e => {
  if (card.contains(e.target) || still.matches || !I.pen || (mode !== 'chase' && mode !== 'aim')) return
  const r = room.getBoundingClientRect()
  wish = {x: e.clientX - r.left, y: Math.max(TOP, e.clientY - r.top)}
  const near = letters.map(l => [Math.hypot(l.x - wish.x, l.y - wish.y), l]).sort((p, q) => p[0] - q[0])[0]
  if (near && near[0] < 50) {
   wish = null
   target = near[1]
  }
  set('aim')
 })
 new ResizeObserver(measure).observe(room)
 new ResizeObserver(measure).observe(card)
 document.fonts?.ready.then(() => {
  if (W && !frame) paint()
 })
 return {
  /* The card shows another page: a fight ends, and none starts over the settings. */
  turn(to) {
   if (to !== page) {
    endFight()
    page = to
   }
   measure()
  },
  play() {
   recolour()
   measure()
   if (!frame && !still.matches) {
    last = performance.now()
    frame = requestAnimationFrame(tick)
   }
  },
  pause() {
   cancelAnimationFrame(frame)
   frame = 0
   endFight()
  },
  cheer() {
   I.mood = 1
  },
  /* For the test: what happens now, and time that passes at once. */
  fight: start,
  pass(seconds) {
   for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60)
   paint()
  },
  state: () => ({
   mode,
   running: !!frame,
   letters: letters.length,
   fight: B && B.kind,
   part: B && B.p,
   inky: [I.x, I.y],
   sound: [I.x, I.y, ...letters.flatMap(l => [l.x, l.y])].every(Number.isFinite),
  }),
 }
}
