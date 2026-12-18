class_name GrassField
extends Node3D
## Thick grass and wild flowers around the player, built in 10 m cells that appear as
## you walk and disappear behind you. Meadows, dry patches and flower fields come from noise.

const CELL := 10.0
var radius := 4                 # cells each way (about 45 m)
var per_cell := 110             # grass clumps per cell
var flowers_per_cell := 45
var cells := {}                 # Vector2i -> [grass MultiMeshInstance3D, flower MultiMeshInstance3D]
var pool: Array = []
var grass_mesh: ArrayMesh
var flower_mesh: ArrayMesh
var mat: ShaderMaterial
var noise := FastNoiseLite.new()
var dry := FastNoiseLite.new()
var _last := Vector2i(999999, 999999)

func setup(quality: int) -> void:
	radius = 3 if quality == 0 else 4
	per_cell = 90 if quality == 0 else 150
	flowers_per_cell = 22 if quality == 0 else 45
	noise.seed = 11; noise.frequency = .018
	dry.seed = 29; dry.frequency = .05
	mat = ShaderMaterial.new(); mat.shader = load("res://shaders/grass.gdshader")
	grass_mesh = _make_grass()
	flower_mesh = _make_flowers()

func _blade(st: SurfaceTool, base: Vector3, ang: float, h: float, w: float, lean: float) -> void:
	var d := Vector3(cos(ang), 0, sin(ang)) * w
	var f := Vector3(-sin(ang), 0, cos(ang)) * lean
	var a := base - d; var b := base + d; var t := base + Vector3(0, h, 0) + f
	var n := d.cross(Vector3.UP).normalized()
	for v in [[a, 0.0], [b, 0.0], [t, 1.0]]:
		st.set_normal(n); st.set_uv(Vector2(0, v[1])); st.add_vertex(v[0])

func _make_grass() -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var r := RandomNumberGenerator.new(); r.seed = 3
	for i in 14:
		var p := Vector3(r.randf_range(-.4, .4), 0, r.randf_range(-.4, .4))
		_blade(st, p, r.randf() * TAU, r.randf_range(.28, .62), r.randf_range(.022, .04), r.randf_range(-.18, .18))
	return st.commit()

func _make_flowers() -> ArrayMesh:
	# a lupin-like spike: thin stem with stacked petals
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var r := RandomNumberGenerator.new(); r.seed = 7
	for k in 3:
		var p := Vector3(r.randf_range(-.25, .25), 0, r.randf_range(-.25, .25))
		var h := r.randf_range(.55, .8)
		_blade(st, p, r.randf() * TAU, h, .012, 0)
		for j in 6:
			var y := h * (.55 + j * .075)
			var ang := r.randf() * TAU
			var c := p + Vector3(0, y, 0)
			var s := .06 * (1.0 - j * .1)
			var d1 := Vector3(cos(ang), 0, sin(ang)) * s; var d2 := Vector3(-sin(ang), 0, cos(ang)) * s
			for tri in [[c - d1, c + d1, c + Vector3(0, s * 1.6, 0)], [c - d2, c + d2, c + Vector3(0, s * 1.6, 0)]]:
				for v in tri:
					st.set_normal(Vector3.UP); st.set_uv(Vector2(0, 1)); st.add_vertex(v)
	return st.commit()

func _spot_ok(x: float, z: float, y: float) -> bool:
	if y < Level.water_level + .35: return false
	if Level.grad(x, z).length() > .75: return false
	for f in Level.forts:
		if Vector2(x - f.x, z - f.z).length() < f.rw + 1.5: return false
	return true

func _build(c: Vector2i) -> Array:
	var nodes: Array = pool.pop_back() if pool.size() else _new_nodes()
	var g: MultiMeshInstance3D = nodes[0]; var fl: MultiMeshInstance3D = nodes[1]
	var r := RandomNumberGenerator.new(); r.seed = hash(c)
	var gt: Array = []; var gc: Array = []; var ft: Array = []; var fc: Array = []
	var ox := c.x * CELL; var oz := c.y * CELL
	for i in per_cell:
		var x := ox + r.randf() * CELL; var z := oz + r.randf() * CELL
		var y := Level.H(x, z)
		if not _spot_ok(x, z, y): continue
		var meadow := noise.get_noise_2d(x, z) * .5 + .5
		if r.randf() > .35 + meadow * .75: continue
		var s := r.randf_range(.7, 1.25) * (.8 + meadow * .5)
		var b := Basis(Vector3.UP, r.randf() * TAU).scaled(Vector3(s, s * r.randf_range(.8, 1.3), s))
		gt.append(Transform3D(b, Vector3(x, y - .03, z)))
		var dd := dry.get_noise_2d(x, z) * .5 + .5
		var green := Color(.2, .3, .08).lerp(Color(.42, .4, .17), smoothstep(.55, .85, dd)).lerp(Color(.13, .22, .05), r.randf() * .5)
		gc.append(green)
	for i in flowers_per_cell:
		var x := ox + r.randf() * CELL; var z := oz + r.randf() * CELL
		var y := Level.H(x, z)
		if not _spot_ok(x, z, y): continue
		var patch := noise.get_noise_2d(x * 1.7 + 300, z * 1.7) * .5 + .5
		if patch < .48: continue
		var s := r.randf_range(.75, 1.2)
		ft.append(Transform3D(Basis(Vector3.UP, r.randf() * TAU).scaled(Vector3(s, s, s)), Vector3(x, y - .02, z)))
		var kind := r.randf()
		fc.append(Color(.32, .2, .75) if kind < .7 else Color(.9, .7, .12) if kind < .88 else Color(.85, .85, .82))
	_fill(g.multimesh, gt, gc); _fill(fl.multimesh, ft, fc)
	g.visible = true; fl.visible = true
	return nodes

func _fill(mm: MultiMesh, ts: Array, cs: Array) -> void:
	mm.instance_count = ts.size()
	for i in ts.size():
		mm.set_instance_transform(i, ts[i]); mm.set_instance_color(i, cs[i])

func _new_nodes() -> Array:
	var out := []
	for m in [grass_mesh, flower_mesh]:
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true; mm.mesh = m
		var mi := MultiMeshInstance3D.new(); mi.multimesh = mm; mi.material_override = mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi); out.append(mi)
	return out

func update(focus: Vector3) -> void:
	var c := Vector2i(floori(focus.x / CELL), floori(focus.z / CELL))
	if c == _last: return
	_last = c
	# drop far cells into the pool, build the missing near ones (a few per frame)
	for k in cells.keys():
		if absi(k.x - c.x) > radius + 1 or absi(k.y - c.y) > radius + 1:
			var n: Array = cells[k]; n[0].visible = false; n[1].visible = false
			pool.append(n); cells.erase(k)
	for dx in range(-radius, radius + 1):
		for dz in range(-radius, radius + 1):
			var k := Vector2i(c.x + dx, c.y + dz)
			if not cells.has(k): cells[k] = _build(k)
