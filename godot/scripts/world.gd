class_name World
extends Node3D
## Builds the land of Swarajya from the exported data and runs day and night.

var env: Environment
var sun: DirectionalLight3D
var day = 0.0
var dusk = 0.0
var light_dir = Vector3.UP
var night = 1.0
var water: MeshInstance3D
var beacon: MeshInstance3D
var doors = {}        # fort id -> {L, R, angle}
var flags = {}        # id -> {pole, en, bh, y, h, t}
var winch_drum: Node3D
var torch_nodes: Array = []
var light_pool: Array[OmniLight3D] = []
var quality = 1       # 0 fast, 1 best
var grass: GrassField
var terrain_mat: ShaderMaterial
var sky_shader: ShaderMaterial

func build() -> void:
	_environment()
	var w: Node3D = load("res://models/world.glb").instantiate()
	add_child(w)
	_fix_materials(w)
	_vegetation()
	grass = GrassField.new(); add_child(grass); grass.setup(quality)
	_water()
	_torches()
	_movers()
	_beacon()
	set_time(Game.tod)

func _environment() -> void:
	var we = WorldEnvironment.new()
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	sky_shader = ShaderMaterial.new(); sky_shader.shader = load("res://shaders/sky.gdshader")
	sky_shader.set_shader_parameter("clouds", _noise_tex(512, .006, 5, 3))
	var sky = Sky.new(); sky.sky_material = sky_shader; sky.radiance_size = Sky.RADIANCE_SIZE_64
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = .9
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = .92
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.12
	env.adjustment_contrast = 1.06
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_EXPONENTIAL
	env.fog_density = .0035
	env.fog_sky_affect = .35
	env.glow_enabled = true
	env.glow_intensity = .55
	env.glow_bloom = .08
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 70.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	add_child(sun)

func _noise_tex(size: int, freq: float, octaves := 4, sd := 1) -> ImageTexture:
	var n := FastNoiseLite.new(); n.seed = sd; n.frequency = freq; n.fractal_octaves = octaves
	var img := n.get_seamless_image(size, size, false, false, .1, true)
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)

func _terrain_material() -> ShaderMaterial:
	if terrain_mat == null:
		terrain_mat = ShaderMaterial.new(); terrain_mat.shader = load("res://shaders/terrain.gdshader")
		terrain_mat.set_shader_parameter("noise_big", _noise_tex(256, .012, 4, 5))
		terrain_mat.set_shader_parameter("noise_fine", _noise_tex(256, .05, 3, 9))
	return terrain_mat

func _fix_materials(n: Node) -> void:
	# the HTML version used matte (Lambert) materials; keep them matte here too
	if n is MeshInstance3D:
		var mi: MeshInstance3D = n
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		for i in mi.mesh.get_surface_count():
			var m = mi.mesh.surface_get_material(i)
			if m is BaseMaterial3D:
				var bm: BaseMaterial3D = m
				bm.roughness = 1.0; bm.metallic = 0.0; bm.metallic_specular = .15
				# the big vertex-coloured material is the ground: give it the terrain shader
				if bm.vertex_color_use_as_albedo and bm.albedo_texture != null and mi.mesh.surface_get_array_len(i) > 2000:
					mi.set_surface_override_material(i, _terrain_material())
	for c in n.get_children():
		_fix_materials(c)

func _vegetation() -> void:
	var veg: Node3D = load("res://models/vegetation.glb").instantiate()
	var meshes = {}
	for c in veg.find_children("*", "MeshInstance3D", true, false):
		var m: Mesh = c.mesh
		for i in m.get_surface_count():
			var mt = m.surface_get_material(i)
			if mt is BaseMaterial3D and str(c.name).ends_with("_c"):
				mt.roughness = 1.0; mt.metallic_specular = .1; mt.vertex_color_use_as_albedo = true; mt.albedo_color = Color.WHITE
			elif mt is BaseMaterial3D:
				mt.roughness = 1.0; mt.metallic_specular = .1
		var nm := str(c.name)
		meshes[nm.trim_suffix("_c")] = [m, nm.ends_with("_c")]
	veg.free()
	var idx: Array = JSON.parse_string(FileAccess.get_file_as_string("res://data/instances.json"))
	var raw = FileAccess.get_file_as_bytes("res://data/instances.bin").to_float32_array()
	for e in idx:
		if not meshes.has(e.mesh): continue
		var mm = MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		var colored: bool = meshes[e.mesh][1]
		mm.use_colors = colored
		mm.mesh = meshes[e.mesh][0]
		mm.instance_count = int(e.n)
		var o = int(e.off)
		var center = Vector3.ZERO
		for i in int(e.n):
			var k = o + i * 15
			var b = Basis(Vector3(raw[k], raw[k + 1], raw[k + 2]), Vector3(raw[k + 3], raw[k + 4], raw[k + 5]), Vector3(raw[k + 6], raw[k + 7], raw[k + 8]))
			var t = Transform3D(b, Vector3(raw[k + 9], raw[k + 10], raw[k + 11]))
			mm.set_instance_transform(i, t)
			if colored: mm.set_instance_color(i, Color(raw[k + 12], raw[k + 13], raw[k + 14]))
			center += t.origin
		var mmi = MultiMeshInstance3D.new(); mmi.multimesh = mm
		mmi.visibility_range_end = 240.0
		mmi.visibility_range_end_margin = 20.0
		add_child(mmi)

func _water() -> void:
	water = MeshInstance3D.new()
	var pm = PlaneMesh.new(); pm.size = Vector2(Level.HALF * 2, Level.HALF * 2)
	water.mesh = pm
	var m = StandardMaterial3D.new()
	m.albedo_color = Color(.12, .24, .3, .82); m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.roughness = .08; m.metallic = .2; m.metallic_specular = .9
	water.material_override = m
	water.position.y = Level.water_level
	add_child(water)

func _torches() -> void:
	for t in Level.torches:
		var f = Fire.make_flame(.9 * t[4])
		f.position = Vector3(t[0], t[1] + .45, t[2])
		add_child(f)
		torch_nodes.append(f)
	for i in 8:
		var L = OmniLight3D.new(); L.light_color = Color(1, .58, .25); L.omni_range = 14; L.light_energy = 0; L.shadow_enabled = false
		add_child(L); light_pool.append(L)

func _movers() -> void:
	var wood = StandardMaterial3D.new(); wood.albedo_color = Color(.42, .27, .15); wood.roughness = 1
	var dm = BoxMesh.new(); dm.size = Vector3(3.4, 5, .3)
	for d in Level.data.movers.doors:
		var pair = {}
		for side in ["L", "R"]:
			var hinge = Node3D.new(); var s: Dictionary = d[side]
			hinge.position = Vector3(s.p[0], s.p[1], s.p[2]); hinge.rotation.y = s.ry
			var piv = Node3D.new(); hinge.add_child(piv)
			var panel = MeshInstance3D.new(); panel.mesh = dm; panel.material_override = wood
			panel.position = Vector3(1.7 if side == "L" else -1.7, 2.5, 0)
			piv.add_child(panel); add_child(hinge)
			pair[side] = piv
		pair.angle = .3 if Level.gate_state.get(d.fort, "open") == "ajar" else 1.45
		doors[d.fort] = pair
	var pole_m = StandardMaterial3D.new(); pole_m.albedo_color = Color(.79, .7, .54)
	var bh_m = StandardMaterial3D.new(); bh_m.albedo_color = Color(1, .45, .06); bh_m.cull_mode = BaseMaterial3D.CULL_DISABLED; bh_m.emission_enabled = true; bh_m.emission = Color(.22, .08, 0)
	var en_m = StandardMaterial3D.new(); en_m.albedo_color = Color(.11, .35, .16); en_m.cull_mode = BaseMaterial3D.CULL_DISABLED
	for fl in Level.data.movers.flags:
		var root = Node3D.new(); root.position = Vector3(fl.x, fl.y, fl.z); add_child(root)
		var pole = MeshInstance3D.new(); var cm = CylinderMesh.new(); cm.top_radius = .08; cm.bottom_radius = .11; cm.height = fl.h
		pole.mesh = cm; pole.material_override = pole_m; pole.position.y = fl.h / 2; root.add_child(pole)
		var en = MeshInstance3D.new(); var q = QuadMesh.new(); q.size = Vector2(2.8, 1.8); en.mesh = q; en.material_override = en_m
		var bh = MeshInstance3D.new(); var q2 = QuadMesh.new(); q2.size = Vector2(3.4, 2.5); bh.mesh = q2; bh.material_override = bh_m
		root.add_child(en); root.add_child(bh)
		flags[fl.id] = { "root": root, "en": en, "bh": bh, "h": fl.h, "t": 0.0 }
		set_flag(fl.id, 0.0)
	var wp: Dictionary = Level.places.WINCH
	var wy = Level.H(wp.x, wp.z)
	var winch = Node3D.new(); winch.position = Vector3(wp.x, wy, wp.z); add_child(winch)
	for sx in [-.7, .7]:
		var post = MeshInstance3D.new(); var b = BoxMesh.new(); b.size = Vector3(.2, 1.3, .2); post.mesh = b; post.material_override = wood; post.position = Vector3(sx, .65, 0); winch.add_child(post)
	winch_drum = Node3D.new(); winch_drum.position.y = 1.1; winch.add_child(winch_drum)
	var drum = MeshInstance3D.new(); var dc = CylinderMesh.new(); dc.top_radius = .3; dc.bottom_radius = .3; dc.height = 1.3; drum.mesh = dc; drum.material_override = wood; drum.rotation.z = PI / 2; winch_drum.add_child(drum)
	var handle = MeshInstance3D.new(); var hb = BoxMesh.new(); hb.size = Vector3(.08, .8, .08); handle.mesh = hb; handle.material_override = wood; handle.position.x = .75; winch_drum.add_child(handle)

## t: 0 = enemy flag up, 1 = bhagwa up
func set_flag(id: String, t: float) -> void:
	if not flags.has(id): return
	var f: Dictionary = flags[id]; f.t = t
	var h: float = f.h
	f.en.position = Vector3(1.5, h - 1.0 - clampf(t * 2, 0, 1) * (h - 2.6), 0); f.en.visible = t < .5
	f.bh.position = Vector3(1.8, 2.3 + clampf((t - .5) * 2, 0, 1) * (h - 3.6), 0); f.bh.visible = t >= .5

func _beacon() -> void:
	beacon = MeshInstance3D.new()
	var c = CylinderMesh.new(); c.top_radius = 1.2; c.bottom_radius = 1.6; c.height = 220; c.radial_segments = 12; c.cap_top = false; c.cap_bottom = false
	beacon.mesh = c
	var m = StandardMaterial3D.new(); m.albedo_color = Color(1, .55, .12, .18); m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; m.cull_mode = BaseMaterial3D.CULL_DISABLED
	beacon.material_override = m; beacon.visible = false; beacon.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(beacon)

func set_beacon(p) -> void:
	if p == null: beacon.visible = false; return
	beacon.visible = true
	beacon.position = Vector3(p.x, Level.H(p.x, p.z) + 110, p.z)

# ---------------------------------------------------------------- day and night
func set_time(hour: float) -> void:
	var ang = (hour - 6.0) / 24.0 * TAU
	var sun_dir = Vector3(cos(ang) * .92, sin(ang), .38).normalized()
	var moon_dir = Vector3(-sun_dir.x, maxf(-sun_dir.y, .12), .3).normalized()
	day = smoothstep(0.0, 1.0, (sun_dir.y + .06) / .3)
	dusk = clampf(1.0 - absf(sun_dir.y + .02) / .22, 0, 1)
	if sun_dir.y > -.03:
		light_dir = sun_dir
		sun.light_energy = lerpf(.3, 1.05, day)
		sun.light_color = Color(1, .66, .38).lerp(Color(1, .95, .87), day)
	else:
		light_dir = moon_dir
		sun.light_energy = .5 * (1 - dusk * .6)
		sun.light_color = Color(.68, .76, 1)
	sun.look_at_from_position(Vector3.ZERO, -light_dir, Vector3.UP if absf(light_dir.y) < .99 else Vector3.FORWARD)
	sky_shader.set_shader_parameter("day", day)
	sky_shader.set_shader_parameter("dusk", dusk)
	sky_shader.set_shader_parameter("sun_dir", sun_dir)
	sky_shader.set_shader_parameter("moon_dir", moon_dir)
	env.fog_light_color = Color(.07, .1, .22).lerp(Color(.66, .76, .88), day).lerp(Color(.8, .52, .38), dusk * .45)
	env.fog_density = lerpf(.0045, .0022, day)
	env.ambient_light_energy = lerpf(.5, .72, day)
	night = 1.0 - day * .9

func light_at(p: Vector3) -> float:
	var g = Level.grad(p.x, p.z)
	var n = Vector3(-g.x, 1, -g.y).normalized()
	var L = .1 + .2 * maxf(0, n.dot(light_dir)) * (1 - day) + day * .8
	for t in Level.torches_near(p.x, p.z, 14):
		var d = Vector3(t[0] - p.x, t[1] - p.y, t[2] - p.z).length()
		if d < 13: L += (1 - d / 13.0) * .85
	for gd in Game.guards:
		if gd.torch and not gd.dead and gd.active:
			var d = gd.flat_dist(p)
			if d < 7: L += (1 - d / 7.0) * .5
	return clampf(L, 0, 1)

func update(dt: float, focus: Vector3) -> void:
	set_time(Game.tod)
	grass.update(focus)
	# give the 8 real lights to the lit torches nearest the player
	var near: Array = []
	for i in Level.torches.size():
		var t: Array = Level.torches[i]
		var d = Vector2(t[0] - focus.x, t[2] - focus.z).length_squared()
		if d < 90 * 90: near.append([d, t])
	near.sort_custom(func(a, b): return a[0] < b[0])
	for i in light_pool.size():
		var L = light_pool[i]
		if i < near.size():
			var t: Array = near[i][1]
			L.position = Vector3(t[0], t[1] + .6, t[2]); L.light_energy = (1.6 + sin(Game.clock * 9 + i) * .25) * night
		else: L.light_energy = 0
	# gates swing open and shut
	for id in doors:
		var d: Dictionary = doors[id]
		var gs: String = Level.gate_state.get(id, "open")
		var target = 1.45 if gs == "open" else .3 if gs == "ajar" else 0.0
		d.angle += (target - d.angle) * minf(1, dt * (4.0 if gs == "shut" else 1.2))
		d.L.rotation.y = -d.angle; d.R.rotation.y = d.angle
	if beacon.visible:
		var bd = Vector2(focus.x - beacon.position.x, focus.z - beacon.position.z).length()
		beacon.material_override.albedo_color.a = (.16 + sin(Game.clock * 2) * .06) * clampf((bd - 6) / 30, 0, 1)
