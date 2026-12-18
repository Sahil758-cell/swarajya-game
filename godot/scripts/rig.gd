class_name Rig
extends Node3D
## A low-poly Maratha-era character built from simple shapes and animated in code
## (walk, run, crouch, climb, ride, sword swings, block, aim a bow, die).

static var _meshes = {}
static var _mats = {}

var hips: Node3D; var spine: Node3D; var neck: Node3D; var head: Node3D
var L = {}; var R = {}; var LL = {}; var RL = {}
var skirt: MeshInstance3D
var weapon: Node3D; var shield: Node3D; var flame: Node3D
var cloth: StandardMaterial3D; var pag_mat: StandardMaterial3D; var sash_mat: StandardMaterial3D
var bow: Node3D; var sheath: Node3D; var back_shield: Node3D
var phase = randf() * TAU
var dead_t = 0.0
var _time = 0.0

static func col(c: int) -> Color:
	return Color.hex((c << 8) | 0xff)

static func mat(c: int, unique := false) -> StandardMaterial3D:
	if not unique and _mats.has(c):
		return _mats[c]
	var m = StandardMaterial3D.new()
	m.albedo_color = col(c); m.roughness = 0.85
	if not unique:
		_mats[c] = m
	return m

static func shape(key: String) -> Mesh:
	if _meshes.has(key):
		return _meshes[key]
	var m: Mesh
	match key:
		"torso": m = _cyl(.21, .27, .58, 10)
		"chest": m = _sph(.24, .24, 10, true)
		"skirt": m = _cyl(.27, .46, .52, 12)
		"sash": m = _cyl(.25, .27, .1, 12)
		"head": m = _sph(.15, .3, 12)
		"neck": m = _cyl(.06, .07, .12, 8)
		"nose": m = _cyl(0, .025, .06, 5)
		"eye": m = _sph(.018, .036, 5)
		"must": var b = BoxMesh.new(); b.size = Vector3(.11, .025, .025); m = b
		"beard": m = _sph(.1, .14, 8)
		"pag": m = _cyl(.17, .155, .15, 14)
		"pagTop": m = _sph(.175, .175, 12, true)
		"pagBand": var t = TorusMesh.new(); t.inner_radius = .137; t.outer_radius = .193; t.rings = 16; t.ring_segments = 6; m = t
		"turra": m = _cyl(0, .06, .16, 6)
		"uArm": m = _cyl(.065, .055, .3, 8)
		"fArm": m = _cyl(.052, .045, .27, 8)
		"hand": m = _sph(.05, .1, 8)
		"thigh": m = _cyl(.09, .075, .45, 8)
		"shin": m = _cyl(.072, .055, .44, 8)
		"foot": var f = BoxMesh.new(); f.size = Vector3(.1, .06, .22); m = f
		"blade": var bl = BoxMesh.new(); bl.size = Vector3(.05, .86, .012); m = bl
		"hilt": var h = BoxMesh.new(); h.size = Vector3(.18, .035, .04); m = h
		"grip": m = _cyl(.02, .02, .13, 6)
		"shaft": m = _cyl(.022, .022, 2.3, 6)
		"tip": m = _cyl(0, .045, .28, 6)
		"dhal": m = _sph(.36, .72, 16)
		"boss": m = _sph(.035, .07, 6)
		"stick": m = _cyl(.025, .032, .55, 6)
		"bowStave": m = _cyl(.018, .018, 1.3, 6)
		"string": m = _cyl(.004, .004, 1.26, 3)
		"quiver": m = _cyl(.07, .06, .55, 8)
	_meshes[key] = m
	return m

static func _cyl(top: float, bottom: float, h: float, seg: int) -> CylinderMesh:
	var c = CylinderMesh.new(); c.top_radius = top; c.bottom_radius = bottom; c.height = h; c.radial_segments = seg; c.rings = 1
	return c

static func _sph(r: float, h: float, seg: int, hemi := false) -> SphereMesh:
	var s = SphereMesh.new(); s.radius = r; s.height = h if not hemi else r; s.radial_segments = seg; s.rings = maxi(4, seg / 2); s.is_hemisphere = hemi
	return s

static func grp(parent: Node3D, x := 0.0, y := 0.0, z := 0.0) -> Node3D:
	var g = Node3D.new(); g.rotation_order = EULER_ORDER_XYZ; g.position = Vector3(x, y, z); parent.add_child(g)
	return g

static func part(parent: Node3D, key: String, m: Material, x := 0.0, y := 0.0, z := 0.0) -> MeshInstance3D:
	var mi = MeshInstance3D.new(); mi.mesh = shape(key); mi.material_override = m; mi.position = Vector3(x, y, z)
	mi.rotation_order = EULER_ORDER_XYZ
	parent.add_child(mi)
	return mi

## o: cloth, pants, pagadi, sash, skin, band, turra, weapon ("talwar"/"spear"), shield, torch, beard, scale
func build(o: Dictionary) -> Rig:
	rotation_order = EULER_ORDER_XYZ
	var skin = mat(o.get("skin", 0x8a5a3c))
	cloth = mat(o.cloth, true)
	var pants = mat(o.pants)
	pag_mat = mat(o.pagadi, true); sash_mat = mat(o.sash, true)
	var dark = mat(0x161210)
	hips = grp(self, 0, .97, 0)
	spine = grp(hips, 0, .02, 0)
	part(spine, "torso", cloth, 0, .29, 0); part(spine, "chest", cloth, 0, .52, 0)
	skirt = part(hips, "skirt", cloth, 0, -.2, 0)
	part(hips, "sash", sash_mat, 0, .02, 0)
	neck = grp(spine, 0, .62, 0)
	part(neck, "neck", skin, 0, .04, 0)
	head = grp(neck, 0, .19, 0)
	part(head, "head", skin)
	var nose = part(head, "nose", skin, 0, -.01, .15); nose.rotation.x = PI / 2
	for sx in [-.055, .055]:
		part(head, "eye", dark, sx, .03, .132)
	var beard = o.get("beard", true)
	if not (beard is bool and beard == false):
		part(head, "must", dark, 0, -.045, .135)
	if beard is String and beard == "full":
		part(head, "beard", dark, 0, -.07, .07)
	var turban = grp(head, 0, .08, 0)
	part(turban, "pag", pag_mat, 0, .03, 0); part(turban, "pagTop", pag_mat, 0, .1, 0)
	var band = part(turban, "pagBand", mat(o.band) if o.has("band") else pag_mat, 0, .02, 0)
	if o.has("turra"):
		var t = part(turban, "turra", mat(o.turra), .14, .14, -.02); t.rotation.z = -.5
	L = _arm(-1, cloth, skin); R = _arm(1, cloth, skin)
	LL = _leg(-1, pants, dark); RL = _leg(1, pants, dark)
	var gold = mat(0xd4a02a); var steel = mat(0xdde2ea)
	if o.get("weapon", "") == "talwar":
		weapon = grp(R.hand, 0, -.02, 0)
		part(weapon, "grip", gold, 0, .02, 0); part(weapon, "hilt", gold, 0, .09, 0)
		part(weapon, "blade", steel, 0, .1 + .43, 0)
		weapon.rotation.x = PI / 2 - .2
	elif o.get("weapon", "") == "spear":
		weapon = grp(R.hand)
		part(weapon, "shaft", mat(0x5a3b22), 0, .35, 0); part(weapon, "tip", steel, 0, 1.6, 0)
		weapon.rotation.x = PI / 2 - .25
	if o.get("shield", false):
		shield = grp(L.hand, 0, -.02, .06)
		var d = part(shield, "dhal", mat(0x3a2414), 0, 0, 0); d.scale = Vector3(1, 1, .3)
		for p in [[0, .1], [.09, -.05], [-.09, -.05], [0, 0]]:
			part(shield, "boss", gold, p[0], p[1], .11)
		shield.rotation.y = -PI / 2
	if o.get("torch", false):
		var st = part(L.hand, "stick", mat(0x5a3b22), 0, .12, .05); st.rotation.x = -.4
		flame = Fire.make_flame(.5)
		flame.position = Vector3(0, .45, .16)
		L.hand.add_child(flame)
	var s: float = o.get("scale", 1.0)
	scale = Vector3.ONE * s
	return self

func _arm(side: int, cl: Material, skin: Material) -> Dictionary:
	var sh = grp(spine, side * .27, .5, 0)
	part(sh, "uArm", cl, 0, -.15, 0)
	var el = grp(sh, 0, -.3, 0)
	part(el, "fArm", cl, 0, -.135, 0)
	var hand = grp(el, 0, -.27, 0)
	part(hand, "hand", skin)
	sh.rotation.z = side * .08
	return { "sh": sh, "el": el, "hand": hand }

func _leg(side: int, pants: Material, dark: Material) -> Dictionary:
	var th = grp(hips, side * .12, -.05, 0)
	part(th, "thigh", pants, 0, -.225, 0)
	var kn = grp(th, 0, -.45, 0)
	part(kn, "shin", pants, 0, -.22, 0)
	var ft = grp(kn, 0, -.44, 0)
	part(ft, "foot", dark, 0, -.03, .05)
	return { "th": th, "kn": kn, "ft": ft }

## bow in the left hand, quiver on the back, scabbard on the hip (player only)
func add_archer_gear() -> void:
	var wood = mat(0x6a4426); var string_m = mat(0xe8dcc0)
	bow = grp(L.hand)
	var top = part(bow, "bowStave", wood, 0, .32, .06); top.rotation.x = .35
	var bot = part(bow, "bowStave", wood, 0, -.32, .06); bot.rotation.x = -.35
	top.scale = Vector3(1, .5, 1); bot.scale = Vector3(1, .5, 1)
	part(bow, "string", string_m, 0, 0, -.06)
	bow.visible = false
	var quiver = part(spine, "quiver", mat(0x5a3a22), .12, .35, -.2); quiver.rotation.x = .35; quiver.rotation.z = -.3
	sheath = grp(hips, -.2, .05, .02)
	var sc = part(sheath, "shaft", mat(0x3a2414), 0, -.39, 0); sc.scale = Vector3(1.2, .34, 1.2)
	part(sheath, "hilt", mat(0xd4a02a), 0, .0, 0)
	sheath.rotation = Vector3(.5, 0, .25); sheath.visible = false
	if shield:
		back_shield = grp(spine, 0, .32, -.2)
		var d = part(back_shield, "dhal", mat(0x3a2414), 0, 0, 0); d.scale = Vector3(1, 1, .3)
		back_shield.rotation.y = PI; back_shield.visible = false

func show_weapon(w: String) -> void:
	var sword = w == "sword"
	if weapon: weapon.visible = sword
	if shield: shield.visible = sword
	if sheath: sheath.visible = not sword
	if back_shield: back_shield.visible = not sword
	if bow: bow.visible = w == "bow"

func tint(v: float) -> void:
	cloth.emission_enabled = v > 0.01
	cloth.emission = Color(v, v * .12, 0)

func _rot(obj: Node3D, x: float, y: float, z: float, k: float) -> void:
	obj.rotation = obj.rotation + (Vector3(x, y, z) - obj.rotation) * k

## st keys: speed, crouch, climb, air, block, attack {kind, p}, hit, dead, roll, ride, guard,
## carry, torch, aim, bow_carry, aim_pitch, look_x
func animate(st: Dictionary, dt: float) -> void:
	_time += dt
	var sp: float = st.get("speed", 0.0); var cr = 1.0 if st.get("crouch", false) else 0.0
	phase += dt * ((1.9 + sp * .55) if sp > 0.1 else 0.0) * (.7 if st.get("climb", false) else 1.0)
	var ph = phase; var amp = clampf(sp / 4, 0, 1); var run = clampf((sp - 4.5) / 3, 0, 1)
	var k = 1.0 - exp(-18 * dt)
	if st.get("dead", false):
		dead_t = minf(1, dead_t + dt * 2.2)
		var d = dead_t * dead_t
		hips.position.y = lerpf(.97, .18, d); hips.rotation.x = lerpf(0, -1.45, d)
		_rot(LL.th, -.6 * d, 0, -.15, k); _rot(RL.th, -.2 * d, 0, .15, k); _rot(LL.kn, 1.2 * d, 0, 0, k); _rot(RL.kn, .4 * d, 0, 0, k)
		_rot(L.sh, -2.6 * d, 0, -.4, k); _rot(R.sh, -2.4 * d, 0, .6, k); _rot(neck, -.3 * d, .5 * d, 0, k)
		return
	dead_t = 0
	var thL = -sin(ph) * .62 * amp * (1 + run * .35); var thR = sin(ph) * .62 * amp * (1 + run * .35)
	var knL = maxf(0, sin(ph + 1.4)) * (.9 + run * .6) * amp + .05; var knR = maxf(0, sin(ph + PI + 1.4)) * (.9 + run * .6) * amp + .05
	var hipY = .97 - absf(cos(ph)) * .04 * amp - cr * .34
	var lean = run * .22 + cr * .35
	thL -= cr * .95; thR -= cr * .95; knL += cr * 1.5; knR += cr * 1.5
	if st.get("air", false): thL = -.9; thR = -.3; knL = 1.4; knR = .9
	if st.get("ride", false): thL = -1.35; thR = -1.35; knL = 1.5; knR = 1.5; hipY = .97; lean = .1 + clampf(sp / 10, 0, 1) * .25
	if st.get("climb", false):
		thL = -.9 - sin(ph) * .5; thR = -.9 + sin(ph) * .5; knL = 1.3 + sin(ph) * .4; knR = 1.3 - sin(ph) * .4; lean = .5; hipY = .85
	var roll: float = st.get("roll", 0.0)
	if roll > 0:
		thL = -1.6; thR = -1.6; knL = 2.2; knR = 2.2; hipY = .55; hips.rotation.x = roll * TAU
	else:
		hips.rotation.x = 0
	hips.position.y += (hipY - hips.position.y) * k
	var ride = st.get("ride", false)
	_rot(LL.th, thL, 0, -.35 if ride else 0.0, k); _rot(RL.th, thR, 0, .35 if ride else 0.0, k)
	_rot(LL.kn, knL, 0, 0, k); _rot(RL.kn, knR, 0, 0, k)
	_rot(LL.ft, -knL * .4, 0, 0, k); _rot(RL.ft, -knR * .4, 0, 0, k)
	var spX = lean + sin(_time * 2 + phase * .1) * .02; var spY = 0.0; var spZ = 0.0
	spX -= st.get("hit", 0.0) * .5
	var lsx = sin(ph) * .55 * amp; var lsz = -.08; var lex = .25 + amp * .3
	var rsx = -sin(ph) * .55 * amp; var rsz = .08; var rex = .3 + amp * .3
	if st.get("carry", "") == "spear": rsx = -.35; rex = 1.1
	if st.get("guard", false): rsx = -.7; rex = 1.4; lsx = -.5; lex = 1.3
	if st.get("block", false): lsx = -1.35; lsz = .55; lex = 1.35
	if st.get("climb", false): lsx = -2.7 + sin(ph) * .45; rsx = -2.7 - sin(ph) * .45; lex = .3; rex = .3; lsz = -.1; rsz = .1
	if st.get("torch", false) and not st.get("block", false): lsx = -.95; lex = 1.15
	var aim = st.get("aim", false)
	if st.get("bow_carry", false) and not aim: lsx = -.55 + sin(ph) * .15 * amp; lsz = -.12; lex = .9
	if aim: lsx = -1.55; lsz = .05; lex = 0; rsx = -1.5; rsz = -.2; rex = 2.3; spY = .35
	if st.get("throw_aim", false): rsx = -2.75; rsz = .15; rex = .35; lsx = -1.15; lex = .25; spY = -.2
	if (aim or st.get("throw_aim", false)) and st.has("aim_pitch"):
		var kp = clampf(st.aim_pitch, -1.2, 1.2); spX += kp * .55; lsx += kp * .55; rsx += kp * .55
	var a = st.get("attack", null)
	if a != null:
		var p: float = a.p; var w = .32
		var u = p / w if p < w else (p - w) / (1 - w)
		match int(a.kind):
			0:
				if p < w: rsx = lerpf(-.3, -2.9, u); rex = lerpf(.3, 1.3, u); spX -= .15 * u
				else: rsx = lerpf(-2.9, .5, minf(1, u * 1.7)); rex = lerpf(1.3, .1, u); spX += .35 * minf(1, u * 1.7)
			1:
				rsz = lerpf(.1, 1.5, u) if p < w else lerpf(1.5, -.6, minf(1, u * 1.6))
				rsx = -1.4; rex = .3; spY = lerpf(0, .6, u) if p < w else lerpf(.6, -.7, minf(1, u * 1.6))
			2:
				rsx = lerpf(-.5, -1.2, u) if p < w else -1.55
				rex = lerpf(.6, 1.9, u) if p < w else lerpf(1.9, 0, minf(1, u * 2))
				spY = .4 * u if p < w else lerpf(.4, -.2, u)
				if p >= w: spX += .2
			3:
				rsx = lerpf(-.5, -3.0, u) if p < w else lerpf(-3.0, -.6, minf(1, u * 2)); rex = .4; lsx = rsx; lex = .4; lsz = .4
				spX += -.2 if p < w else .6 * minf(1, u * 2)
	_rot(spine, spX, spY, spZ, k)
	_rot(neck, -spX * .5 + st.get("look_x", 0.0), -spY * .6, 0, k)
	_rot(L.sh, lsx, 0, lsz, k); _rot(L.el, -lex, 0, 0, k)
	_rot(R.sh, rsx, 0, rsz, k); _rot(R.el, -rex, 0, 0, k)
	skirt.scale = Vector3(1 + run * .08, 1 - cr * .25, 1 + run * .08)

# ---------------- looks ----------------
static func look_player() -> Dictionary:
	return { "cloth": 0xece3cc, "pants": 0xe0d6bf, "pagadi": 0xff8a1e, "band": 0xd4a02a, "sash": 0xff8a1e, "weapon": "talwar", "shield": true, "turra": 0xff8a1e }

static func look_ally(i: int) -> Dictionary:
	return { "cloth": [0xd9cfb6, 0xbfae8e, 0xe4dccb, 0xa88c66][i % 4], "pants": 0xcfc5ad, "pagadi": [0xd94a1e, 0xffffff, 0xff8a1e, 0xb2242a][i % 4],
		"sash": [0xff8a1e, 0x7a1f1f, 0xd4a02a, 0xff8a1e][i % 4], "weapon": "spear" if i % 3 == 2 else "talwar", "shield": i % 3 != 2, "beard": "full" if i % 2 else true }

static func look_aaba() -> Dictionary:
	return { "cloth": 0xf0ead8, "pants": 0xe6dfcc, "pagadi": 0xffffff, "band": 0xff8a1e, "sash": 0xff8a1e, "weapon": "talwar", "beard": "full", "scale": .97 }

static func look_villager(i: int) -> Dictionary:
	return { "cloth": [0xc9b28a, 0xe0d3b4, 0x9a7a52, 0xd6c49c, 0xb89a6a][i % 5], "pants": 0xd8cfb8, "pagadi": [0xffffff, 0xd94a1e, 0xe8c040, 0xffffff, 0xb2242a][i % 5],
		"sash": 0x7a1f1f, "beard": "full" if i % 2 else true, "scale": [1.0, .95, 1.02, .97, 1.0][i % 5] }

static func look_guard(i: int, kind: String, fac := "adil") -> Dictionary:
	var F = {
		"adil": { "cloth": [0x2d4a2a, 0x2a4433, 0x35502c], "pag": [0xe6e0cf, 0x1d3320, 0xe6e0cf], "band": 0x1d3320, "sash": 0x7a1f1f },
		"mughal": { "cloth": [0x7a2a22, 0x6a1f1f, 0x8a3a26], "pag": [0xf0e8d8, 0xd4a02a, 0xf0e8d8], "band": 0xd4a02a, "sash": 0xd4a02a },
		"siddi": { "cloth": [0x1d2440, 0x20283f, 0x2a2f4a], "pag": [0x111111, 0xe0d8c8, 0x111111], "band": 0x8a8a8a, "sash": 0x3a6a8a },
	}
	var f: Dictionary = F.get(fac, F.adil)
	var off = kind == "officer" or kind == "boss"
	return { "cloth": (0x3a1a4a if fac == "mughal" else 0x2a3f6a) if off else f.cloth[i % 3], "pants": 0xcfc6b0,
		"pagadi": 0xe8e0d0 if off else f.pag[i % 3], "band": 0xd4a02a if off else f.band, "sash": 0xb2242a if off else f.sash,
		"weapon": "spear" if kind == "spear" else "talwar", "shield": kind == "officer" or kind == "boss",
		"beard": "full" if off or i % 2 else true, "scale": 1.12 if kind == "boss" else 1.04 if off else 1.0 }
