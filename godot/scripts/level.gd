extends Node
## World data exported from the HTML version: heights, forts, roads, colliders and sight blockers.
## Everything gameplay needs to know about the ground lives here.

const CELL := 16.0
var HALF = 640.0
var step = 2.0
var n = 641
var heights = PackedFloat32Array()
var data: Dictionary = {}
var forts: Array = []
var fort_by_id: Dictionary = {}
var sites: Dictionary = {}
var outposts: Array = []
var roads: Array = []
var places: Dictionary = {}
var water_level = -1.6
var circle_grid: Dictionary = {}   # Vector2i -> Array of [x, z, cr, lr, ht, yb, lb]
var box_grid: Dictionary = {}
var crown_grid: Dictionary = {}
var torches: Array = []            # [x, y, z, lit, big]
var gate_state: Dictionary = {}    # fort id -> "open" | "ajar" | "shut"

func _ready() -> void:
	var f = FileAccess.open("res://data/level.json", FileAccess.READ)
	data = JSON.parse_string(f.get_as_text())
	HALF = data.HALF
	step = data.grid.step
	n = int(data.grid.n)
	var hb = FileAccess.get_file_as_bytes("res://data/height.bin")
	heights = hb.to_float32_array()
	forts = data.FORTS
	for ft in forts:
		fort_by_id[ft.id] = ft
		gate_state[ft.id] = "open"
	gate_state["torna"] = "ajar"
	sites = data.SITES
	outposts = data.OUTPOSTS
	roads = data.ROADS
	places = data.places
	water_level = data.water
	torches = data.torches
	for c in data.circles:
		_add(circle_grid, c[0], c[1], c)
	for b in data.boxes:
		_add(box_grid, b[0], b[1], b)
	for c in data.crowns:
		_add(crown_grid, c[0], c[2], c)

func _add(grid: Dictionary, x: float, z: float, item) -> void:
	var k = Vector2i(floori(x / CELL), floori(z / CELL))
	if not grid.has(k):
		grid[k] = []
	grid[k].append(item)

func _query(grid: Dictionary, x: float, z: float, r: float) -> Array:
	var out = []
	var x0 = floori((x - r) / CELL); var x1 = floori((x + r) / CELL)
	var z0 = floori((z - r) / CELL); var z1 = floori((z + r) / CELL)
	for i in range(x0, x1 + 1):
		for j in range(z0, z1 + 1):
			var k = Vector2i(i, j)
			if grid.has(k):
				out.append_array(grid[k])
	return out

## ground height (bilinear on the exported grid)
func H(x: float, z: float) -> float:
	var gx = clampf((x + HALF) / step, 0.0, n - 1.001)
	var gz = clampf((z + HALF) / step, 0.0, n - 1.001)
	var i = int(gx); var j = int(gz)
	var fx = gx - i; var fz = gz - j
	var a = heights[j * n + i]; var b = heights[j * n + i + 1]
	var c = heights[(j + 1) * n + i]; var d = heights[(j + 1) * n + i + 1]
	return lerpf(lerpf(a, b, fx), lerpf(c, d, fx), fz)

func grad(x: float, z: float) -> Vector2:
	var e = 0.5
	return Vector2((H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e))

static func wrap_angle(a: float) -> float:
	return fposmod(a + PI, TAU) - PI

func gap_half(ft: Dictionary, g: Array) -> float:
	if typeof(g[1]) == TYPE_STRING:
		match gate_state.get(ft.id, "open"):
			"shut": return 0.0
			"ajar": return 0.036
			_: return 0.13
	return g[1]

func in_gap(ft: Dictionary, a: float) -> bool:
	for g in ft.gaps:
		if absf(wrap_angle(a - g[0])) < gap_half(ft, g):
			return true
	return false

## push a moving body out of walls, trees, rocks and buildings
func collide(p: Vector3, px: float, pz: float, rad := 0.35) -> Vector3:
	for ft in forts:
		var dx: float = p.x - ft.x; var dz: float = p.z - ft.z
		if absf(dx) > ft.rw + 4 or absf(dz) > ft.rw + 4:
			continue
		var r = sqrt(dx * dx + dz * dz); var t = 0.7 + rad
		if r > ft.rw - t and r < ft.rw + t:
			var a = atan2(dx, dz)
			var was_in = Vector2(px - ft.x, pz - ft.z).length() < ft.rw
			if not in_gap(ft, a):
				var tr: float = ft.rw - t if was_in else ft.rw + t
				p.x = ft.x + dx * tr / r; p.z = ft.z + dz * tr / r
			else:
				for g in ft.gaps:
					if absf(wrap_angle(a - g[0])) > 0.25:
						continue
					var half: float = gap_half(ft, g) * ft.rw - rad
					var s = sin(g[0]); var c = cos(g[0])
					var lat = dx * c - dz * s
					if absf(lat) > half:
						var fix = signf(lat) * maxf(half, 0.0) - lat
						p.x += fix * c; p.z -= fix * s
	for c in _query(circle_grid, p.x, p.z, 5):
		if c[2] <= 0:
			continue
		var dx: float = p.x - c[0]; var dz: float = p.z - c[1]
		var d = sqrt(dx * dx + dz * dz); var rr: float = c[2] + rad
		if d < rr and d > 0.0001:
			p.x = c[0] + dx / d * rr; p.z = c[1] + dz / d * rr
	for b in _query(box_grid, p.x, p.z, 14):
		var dx: float = p.x - b[0]; var dz: float = p.z - b[1]
		var hw: float = b[2] + rad; var hd: float = b[3] + rad
		if absf(dx) < hw and absf(dz) < hd:
			if hw - absf(dx) < hd - absf(dz):
				p.x = b[0] + signf(dx if dx != 0 else 1.0) * hw
			else:
				p.z = b[1] + signf(dz if dz != 0 else 1.0) * hd
	p.x = clampf(p.x, -HALF + 4, HALF - 4); p.z = clampf(p.z, -HALF + 4, HALF - 4)
	return p

## can a line pass from a to b? (walls, ground, tree trunks, bushes, tree crowns)
func los(a: Vector3, b: Vector3) -> bool:
	for ft in forts:
		var ra = Vector2(a.x - ft.x, a.z - ft.z).length(); var rb = Vector2(b.x - ft.x, b.z - ft.z).length()
		if (ra < ft.rw) == (rb < ft.rw):
			continue
		var lo = 0.0; var hi = 1.0
		for i in 10:
			var m = (lo + hi) / 2
			var r = Vector2(lerpf(a.x, b.x, m) - ft.x, lerpf(a.z, b.z, m) - ft.z).length()
			if (r < ft.rw) == (ra < ft.rw): lo = m
			else: hi = m
		var x = lerpf(a.x, b.x, lo); var z = lerpf(a.z, b.z, lo); var y = lerpf(a.y, b.y, lo)
		if not in_gap(ft, atan2(x - ft.x, z - ft.z)) and y < H(x, z) + (4.2 if ft.get("flat", false) else 4.6):
			return false
	for i in range(1, 12):
		var t = i / 12.0
		if H(lerpf(a.x, b.x, t), lerpf(a.z, b.z, t)) > lerpf(a.y, b.y, t) - 0.1:
			return false
	var dx = b.x - a.x; var dz = b.z - a.z
	var L2 = dx * dx + dz * dz
	if L2 < 0.0001: return true
	var steps = int(ceil(sqrt(L2) / 12.0))
	var seen = {}
	for s in steps + 1:
		var cx = lerpf(a.x, b.x, float(s) / steps); var cz = lerpf(a.z, b.z, float(s) / steps)
		for c in _query(circle_grid, cx, cz, 8):
			if c[3] <= 0 or seen.has(c):
				continue
			seen[c] = true
			var t = clampf(((c[0] - a.x) * dx + (c[1] - a.z) * dz) / L2, 0, 1)
			if t < 0.05 or t > 0.95: continue
			var qx = a.x + dx * t - c[0]; var qz = a.z + dz * t - c[1]
			if qx * qx + qz * qz < c[3] * c[3]:
				var ly = lerpf(a.y, b.y, t)
				if ly < c[5] + c[4] and ly > c[5] + c[6]:
					return false
		for c in _query(crown_grid, cx, cz, 8):
			if seen.has(c): continue
			seen[c] = true
			var sx = 1.0 / (c[3] * 0.75); var sy = 1.0 / (c[4] * 0.75)
			var o = Vector3((a.x - c[0]) * sx, (a.y - c[1]) * sy, (a.z - c[2]) * sx)
			var v = Vector3(dx * sx, (b.y - a.y) * sy, dz * sx)
			var tt = clampf(-o.dot(v) / maxf(v.length_squared(), 1e-6), 0, 1)
			if tt < 0.03 or tt > 0.97: continue
			if (o + v * tt).length_squared() < 1.0:
				return false
	return true

## a point inside fort walls -> walk via the nearest gate opening
func nav_point(from: Vector3, tx: float, tz: float) -> Vector2:
	for ft in forts:
		var fi = Vector2(from.x - ft.x, from.z - ft.z).length(); var ti = Vector2(tx - ft.x, tz - ft.z).length()
		var ri = fi < ft.rw; var rt = ti < ft.rw
		if ri == rt: continue
		if fi > ft.rw + 60 and ti > ft.rw + 60: continue
		var best = null; var bd = 1e9
		for g in ft.gaps:
			if gap_half(ft, g) <= 0.01: continue
			var s = sin(g[0]); var c = cos(g[0])
			var inner = Vector2(ft.x + s * (ft.rw - 2.2), ft.z + c * (ft.rw - 2.2))
			var outer = Vector2(ft.x + s * (ft.rw + 2.6), ft.z + c * (ft.rw + 2.6))
			var near_p: Vector2 = inner if ri else outer
			var far_p: Vector2 = outer if ri else inner
			var d = Vector2(from.x, from.z).distance_to(near_p) + far_p.distance_to(Vector2(tx, tz))
			if d < bd:
				bd = d; best = [near_p, far_p]
		if best == null: return Vector2(tx, tz)
		if Vector2(from.x, from.z).distance_to(best[0]) > 1.2: return best[0]
		return best[1]
	return Vector2(tx, tz)

func gate_point(ft: Dictionary, out := 2.5) -> Vector2:
	var r: float = ft.rw + out
	return Vector2(ft.x + sin(ft.gate) * r, ft.z + cos(ft.gate) * r)

func torches_near(x: float, z: float, r: float) -> Array:
	var out = []
	for t in torches:
		if absf(t[0] - x) < r and absf(t[2] - z) < r:
			out.append(t)
	return out
