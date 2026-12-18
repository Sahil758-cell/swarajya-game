class_name Fire
extends RefCounted
## Flames for torches, fires and fire arrows: additive glowing sprites.
static var _tex: Texture2D
static var _glow: Texture2D

static func tex() -> Texture2D:
	if _tex == null:
		var img = Image.create(64, 64, false, Image.FORMAT_RGBA8)
		for y in 64:
			for x in 64:
				var dx = (x - 32) / 32.0; var dy = (y - 38) / 32.0
				var d = sqrt(dx * dx * 2.2 + dy * dy * (0.7 if dy < 0 else 1.6))
				var a = clampf(1.0 - d, 0, 1)
				var c = Color(1, .95, .7).lerp(Color(1, .45, .08), clampf(d * 1.6, 0, 1))
				img.set_pixel(x, y, Color(c.r, c.g, c.b, a * a))
		_tex = ImageTexture.create_from_image(img)
	return _tex

static func glow_tex() -> Texture2D:
	if _glow == null:
		var img = Image.create(64, 64, false, Image.FORMAT_RGBA8)
		for y in 64:
			for x in 64:
				var d = Vector2(x - 32, y - 32).length() / 32.0
				var a = clampf(1.0 - d, 0, 1)
				img.set_pixel(x, y, Color(1, .6, .25, a * a * .55))
		_glow = ImageTexture.create_from_image(img)
	return _glow

static func make_flame(size := 1.0, with_glow := true) -> Node3D:
	var root = Node3D.new()
	var s = Sprite3D.new(); s.texture = tex(); s.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	s.pixel_size = 0.0115 * size; s.shaded = false; s.alpha_cut = SpriteBase3D.ALPHA_CUT_DISABLED
	s.modulate = Color(1.3, 1.1, .9); s.name = "flame"
	var m = StandardMaterial3D.new(); m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED; m.albedo_texture = tex(); m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.vertex_color_use_as_albedo = true
	s.material_override = m
	root.add_child(s)
	if with_glow:
		var g = Sprite3D.new(); g.texture = glow_tex(); g.billboard = BaseMaterial3D.BILLBOARD_ENABLED; g.pixel_size = 0.05 * size; g.shaded = false
		var gm = m.duplicate(); gm.albedo_texture = glow_tex(); g.material_override = gm; g.name = "glow"
		root.add_child(g)
	root.set_script(load("res://scripts/flicker.gd"))
	return root
