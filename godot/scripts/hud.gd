class_name Hud
extends CanvasLayer
## Everything drawn on top of the game: rank, objective, health, compass, minimap, crosshair,
## prompts, subtitles, messages and the menus.

const INK := Color(.95, .92, .85)
const QUIET := Color(.75, .72, .66)
const SAFFRON := Color(1, .54, .12)
const AMBER := Color(1, .77, .42)

var rank_name: Label; var rank_sub: Label
var obj_text: Label; var obj_hint: Label
var hp_bar: ProgressBar; var st_bar: ProgressBar; var vis_label: Label; var weap_label: Label
var compass: Control
var minimap: Control
var cross: Control; var cross_txt: Label
var prompt_box: PanelContainer; var prompt_lbl: Label; var prompt_bar: ProgressBar
var sub_box: PanelContainer; var sub_who: Label; var sub_txt: Label; var _sub_t = 0.0
var toasts: VBoxContainer
var chapter_box: VBoxContainer; var ch_kind: Label; var ch_title: Label; var ch_line: Label; var _ch_t = 0.0
var hurt_rect: ColorRect
var menu: Control; var pause_menu: Control; var dead_menu: Control; var end_menu: Control; var loading: Control
var end_title: Label; var end_body: Label
var map_tex: ImageTexture
var play_root: Control

func _ready() -> void:
	layer = 5
	process_mode = Node.PROCESS_MODE_ALWAYS
	var root = Control.new(); root.set_anchors_preset(Control.PRESET_FULL_RECT); root.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(root)
	play_root = root
	hurt_rect = ColorRect.new(); hurt_rect.color = Color(.6, 0, 0, 0); hurt_rect.set_anchors_preset(Control.PRESET_FULL_RECT); hurt_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(hurt_rect)
	# rank + objective
	var tl = _panel(root, Vector2(16, 14), Vector2(330, 0))
	var v = VBoxContainer.new(); tl.add_child(v)
	rank_name = _label(v, "Mavala", 22, AMBER); rank_sub = _label(v, "", 13, QUIET)
	var ob = _panel(root, Vector2(16, 92), Vector2(330, 0))
	var v2 = VBoxContainer.new(); ob.add_child(v2)
	obj_text = _label(v2, "", 15, INK); obj_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; obj_text.custom_minimum_size.x = 300
	obj_hint = _label(v2, "", 12, QUIET); obj_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; obj_hint.custom_minimum_size.x = 300
	# bars
	var bl = _panel(root, Vector2(16, 0), Vector2(300, 0))
	bl.anchor_top = 1; bl.anchor_bottom = 1; bl.offset_left = 16; bl.offset_top = -132; bl.offset_bottom = -16; bl.grow_vertical = Control.GROW_DIRECTION_BEGIN
	var v3 = VBoxContainer.new(); bl.add_child(v3)
	_label(v3, "Health", 13, QUIET); hp_bar = _bar(v3, Color(.8, .2, .15))
	_label(v3, "Stamina", 13, QUIET); st_bar = _bar(v3, Color(.95, .6, .2))
	var hb = HBoxContainer.new(); v3.add_child(hb)
	vis_label = _label(hb, "Visibility Hidden", 13, QUIET); vis_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	weap_label = _label(hb, "Sword", 13, INK)
	# compass
	compass = Control.new(); compass.set_anchors_preset(Control.PRESET_CENTER_TOP); compass.position = Vector2(-220, 14); compass.size = Vector2(440, 30)
	compass.draw.connect(_draw_compass.bind(compass)); root.add_child(compass)
	# minimap
	minimap = Control.new(); minimap.set_anchors_preset(Control.PRESET_TOP_RIGHT); minimap.position = Vector2(-196, 14); minimap.size = Vector2(180, 180)
	minimap.clip_contents = true; minimap.draw.connect(_draw_minimap.bind(minimap)); root.add_child(minimap)
	# crosshair
	cross = Control.new(); cross.set_anchors_preset(Control.PRESET_CENTER); cross.size = Vector2(60, 60); cross.position = Vector2(-30, -30)
	cross.draw.connect(_draw_cross.bind(cross)); cross.visible = false; root.add_child(cross)
	cross_txt = _label(root, "", 13, Color(1, .6, .5)); cross_txt.set_anchors_preset(Control.PRESET_CENTER); cross_txt.position = Vector2(-120, 36); cross_txt.custom_minimum_size.x = 240; cross_txt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	# prompt
	prompt_box = _panel(root, Vector2.ZERO, Vector2(0, 0)); prompt_box.set_anchors_preset(Control.PRESET_CENTER_BOTTOM); prompt_box.position = Vector2(-160, -210); prompt_box.custom_minimum_size = Vector2(320, 0)
	var pv = VBoxContainer.new(); prompt_box.add_child(pv)
	prompt_lbl = _label(pv, "", 16, INK); prompt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	prompt_bar = _bar(pv, SAFFRON); prompt_box.visible = false
	# subtitles
	sub_box = _panel(root, Vector2.ZERO, Vector2(0, 0)); sub_box.set_anchors_preset(Control.PRESET_CENTER_BOTTOM); sub_box.position = Vector2(-340, -128); sub_box.custom_minimum_size = Vector2(680, 0)
	var sv = VBoxContainer.new(); sub_box.add_child(sv)
	sub_who = _label(sv, "", 14, AMBER); sub_txt = _label(sv, "", 18, INK); sub_txt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; sub_txt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; sub_who.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub_box.visible = false
	# toasts
	toasts = VBoxContainer.new(); toasts.set_anchors_preset(Control.PRESET_CENTER_TOP); toasts.position = Vector2(-250, 120); toasts.custom_minimum_size = Vector2(500, 0); toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(toasts)
	# chapter title
	chapter_box = VBoxContainer.new(); chapter_box.set_anchors_preset(Control.PRESET_CENTER_TOP); chapter_box.position = Vector2(-320, 170); chapter_box.custom_minimum_size = Vector2(640, 0)
	ch_kind = _label(chapter_box, "", 14, AMBER); ch_title = _label(chapter_box, "", 38, Color.WHITE); ch_line = _label(chapter_box, "", 16, INK)
	for l in [ch_kind, ch_title, ch_line]: l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	chapter_box.modulate.a = 0; root.add_child(chapter_box)
	_build_menus()
	Game.toast.connect(show_toast)
	Game.subtitle.connect(show_subtitle)
	Game.izzat_changed.connect(func(n, why): show_toast(("+%d" % n if n >= 0 else "%d" % n) + " Izzat · " + why, "good" if n >= 0 else "bad"))
	Game.chapter.connect(show_chapter)

func _panel(parent: Control, pos: Vector2, min_size: Vector2) -> PanelContainer:
	var p = PanelContainer.new(); p.position = pos; p.custom_minimum_size = min_size; p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb = StyleBoxFlat.new(); sb.bg_color = Color(.035, .05, .12, .78); sb.set_corner_radius_all(10); sb.set_content_margin_all(10)
	sb.border_color = Color(1, .77, .42, .22); sb.set_border_width_all(1)
	p.add_theme_stylebox_override("panel", sb)
	parent.add_child(p)
	return p

func _label(parent: Node, t: String, size: int, c: Color) -> Label:
	var l = Label.new(); l.text = t; l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", c)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, .7)); l.add_theme_constant_override("shadow_offset_y", 1)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l); return l

func _bar(parent: Node, c: Color) -> ProgressBar:
	var b = ProgressBar.new(); b.show_percentage = false; b.custom_minimum_size = Vector2(260, 9); b.max_value = 100
	var bg = StyleBoxFlat.new(); bg.bg_color = Color(1, 1, 1, .1); bg.set_corner_radius_all(4)
	var fg = StyleBoxFlat.new(); fg.bg_color = c; fg.set_corner_radius_all(4)
	b.add_theme_stylebox_override("background", bg); b.add_theme_stylebox_override("fill", fg)
	parent.add_child(b); return b

func _button(parent: Node, t: String, cb: Callable) -> Button:
	var b = Button.new(); b.text = t; b.custom_minimum_size = Vector2(280, 46); b.add_theme_font_size_override("font_size", 18)
	var n = StyleBoxFlat.new(); n.bg_color = Color(1, .54, .12, .9); n.set_corner_radius_all(10)
	var hv = n.duplicate(); hv.bg_color = Color(1, .66, .3)
	b.add_theme_stylebox_override("normal", n); b.add_theme_stylebox_override("hover", hv); b.add_theme_stylebox_override("pressed", hv); b.add_theme_stylebox_override("focus", hv)
	b.add_theme_color_override("font_color", Color(.08, .05, .02)); b.add_theme_color_override("font_hover_color", Color(.08, .05, .02))
	b.pressed.connect(cb); parent.add_child(b); return b

func _screen(title: String, body: String) -> Control:
	var c = ColorRect.new(); c.color = Color(.02, .03, .08, .82); c.set_anchors_preset(Control.PRESET_FULL_RECT); add_child(c)
	var v = VBoxContainer.new(); v.set_anchors_preset(Control.PRESET_CENTER); v.position = Vector2(-300, -220); v.custom_minimum_size = Vector2(600, 0)
	v.add_theme_constant_override("separation", 12); v.alignment = BoxContainer.ALIGNMENT_CENTER; c.add_child(v)
	var t = _label(v, title, 44, AMBER); t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; t.name = "title"
	var b = _label(v, body, 17, INK); b.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; b.name = "body"
	c.visible = false
	return c

func _build_menus() -> void:
	menu = _screen("स्वराज्य · Swarajya", "Mavala te Sarsenapati\n\n1646. Rise from a village mavala to commander of Swarajya.\nWASD move · Mouse look · Shift run · C crouch · Space jump · F roll\nClick strike/shoot · Right-click shield/aim · 1 2 weapons · E use · G squad · Esc pause")
	var mv: VBoxContainer = menu.get_child(0)
	_button(mv, "Continue", func(): Game.main.start_game(false)).name = "cont"
	_button(mv, "New game", func(): Game.main.start_game(true))
	_button(mv, "Quit", func(): get_tree().quit())
	pause_menu = _screen("Paused", "")
	var pv: VBoxContainer = pause_menu.get_child(0)
	_button(pv, "Resume", func(): Game.main.toggle_pause())
	var sb = _button(pv, "Sound: On", func(): pass)
	sb.pressed.connect(func(): Sfx.muted = not Sfx.muted; sb.text = "Sound: " + ("Off" if Sfx.muted else "On"))
	var vb = _button(pv, "Voice: Marathi", func(): pass)
	vb.pressed.connect(func(): Voice.on = not Voice.on; vb.text = "Voice: " + ("Marathi" if Voice.on else "Off"); if not Voice.on: Voice.stop())
	_button(pv, "Quit to menu", func(): Game.main.quit_to_menu())
	dead_menu = _screen("You have fallen", "")
	var dv: VBoxContainer = dead_menu.get_child(0)
	_button(dv, "Try again from the checkpoint", func(): Game.main.missions.retry())
	_button(dv, "Give up the mission", func(): Game.main.missions.abandon())
	end_menu = _screen("", "")
	var ev: VBoxContainer = end_menu.get_child(0)
	end_title = ev.get_node("title"); end_body = ev.get_node("body")
	_button(ev, "Continue", func(): Game.main.missions.after_end())
	loading = _screen("Swarajya", "Building the Sahyadri…")

func show_menu(which: String) -> void:
	for m in [menu, pause_menu, dead_menu, end_menu, loading]: m.visible = false
	match which:
		"menu": menu.visible = true; (menu.get_child(0).get_node("cont") as Button).visible = Game.has_save()
		"pause": pause_menu.visible = true
		"dead": dead_menu.visible = true
		"end": end_menu.visible = true
		"loading": loading.visible = true
	play_root.visible = which == "" or which == "pause"

func show_end(title: String, body: String) -> void:
	end_title.text = title; end_body.text = body; show_menu("end")

func show_toast(text: String, kind := "") -> void:
	var l = _label(toasts, text, 16, Color(.6, 1, .65) if kind == "good" else Color(1, .55, .45) if kind == "bad" else INK)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var tw = create_tween(); tw.tween_interval(3.0); tw.tween_property(l, "modulate:a", 0.0, .6); tw.tween_callback(l.queue_free)
	while toasts.get_child_count() > 4: toasts.get_child(0).free()

func show_subtitle(who: String, text: String, dur: float) -> void:
	if text == "":
		sub_box.visible = false; return
	sub_who.text = who; sub_who.visible = who != ""; sub_txt.text = text
	sub_box.visible = true; _sub_t = dur

func show_chapter(kind: String, title: String, line: String) -> void:
	ch_kind.text = kind; ch_title.text = title; ch_line.text = line
	var tw = create_tween(); tw.tween_property(chapter_box, "modulate:a", 1.0, .6); tw.tween_interval(3.8); tw.tween_property(chapter_box, "modulate:a", 0.0, .8)

func flash_hurt() -> void:
	hurt_rect.color.a = .35

func set_prompt(text: String, prog := -1.0) -> void:
	prompt_box.visible = text != ""
	prompt_lbl.text = text
	prompt_bar.visible = prog >= 0; prompt_bar.value = prog * 100

func update(dt: float) -> void:
	var p: Actor = Game.player
	if p == null: return
	if _sub_t > 0:
		_sub_t -= dt
		if _sub_t <= 0: sub_box.visible = false
	hurt_rect.color.a = maxf(0, hurt_rect.color.a - dt * 1.2)
	hp_bar.value = p.hp; st_bar.value = p.st
	var vis = Game.world.light_at(p.position + Vector3(0, 1, 0)) * (.55 if p.crouch else 1.0)
	vis_label.text = "Visibility " + ("Hidden" if vis < .35 else "Seen" if vis < .65 else "Exposed")
	weap_label.text = "Bow · %d arrows" % p.arrows if p.weapon == "bow" else "Sword"
	rank_name.text = Game.rank_name()
	var hh = int(Game.tod); var mm = int(fmod(Game.tod, 1.0) * 60)
	var clock = "%d:%02d %s" % [hh, mm, "day" if Game.tod > 6.5 and Game.tod < 18.5 else "night"]
	var nxt: String = Game.RANKS[Game.progress.done + 1] if Game.progress.done + 1 < Game.RANKS.size() else ""
	if Game.mission:
		rank_sub.text = "%d · %s" % [Game.mission.def.year, Game.mission.def.title]
	else:
		rank_sub.text = clock + " · Izzat %d" % Game.izzat + (" · next rank: " + nxt if nxt != "" else "")
	obj_text.text = Game.main.missions.obj_text
	obj_hint.text = Game.main.missions.obj_hint; obj_hint.visible = obj_hint.text != ""
	cross.visible = p.aiming
	cross_txt.text = "Blocked (bush, tree or wall)" if p.aiming and p.aim_info.get("blocked", false) and p.aim_info.get("guard") == null else ""
	cross.queue_redraw(); compass.queue_redraw(); minimap.queue_redraw()

func _draw_cross(c: Control) -> void:
	var p: Actor = Game.player
	var col = Color.WHITE
	if p and p.aim_info.get("guard") != null:
		var g: Actor = p.aim_info.guard
		col = Color(1, .3, .2) if (g.state != "chase" and g.detect < .75) or p.aim_info.get("head", false) else Color(1, .75, .3)
	c.draw_arc(Vector2(30, 30), 14, 0, TAU, 32, col, 2.0, true)
	c.draw_circle(Vector2(30, 30), 2.2, col)

func _draw_compass(c: Control) -> void:
	var sb = StyleBoxFlat.new(); sb.bg_color = Color(.035, .05, .12, .78); sb.set_corner_radius_all(12)
	c.draw_style_box(sb, Rect2(Vector2.ZERO, c.size))
	var yaw: float = Game.cam.yaw if Game.cam else 0.0
	var font = ThemeDB.fallback_font
	for d in [["N", PI], ["E", -PI / 2], ["S", 0.0], ["W", PI / 2]]:
		var rel = Level.wrap_angle(float(d[1]) - yaw)
		if absf(rel) < PI / 2:
			var x: float = c.size.x / 2 - rel / (PI / 2) * (c.size.x / 2 - 20)
			c.draw_string(font, Vector2(x - 5, 21), d[0], HORIZONTAL_ALIGNMENT_LEFT, -1, 15, INK)
	var t = Game.main.missions.objective_target() if Game.main else null
	if t != null and Game.player:
		var p: Vector3 = Game.player.position
		var rel = Level.wrap_angle(atan2(t.x - p.x, t.z - p.z) - yaw)
		var x: float = c.size.x / 2 - clampf(rel / (PI / 2), -1, 1) * (c.size.x / 2 - 20)
		c.draw_colored_polygon(PackedVector2Array([Vector2(x, 7), Vector2(x + 7, 15), Vector2(x, 23), Vector2(x - 7, 15)]), SAFFRON)
		c.draw_string(font, Vector2(c.size.x - 70, 21), "%d m" % int(Vector2(t.x - p.x, t.z - p.z).length()), HORIZONTAL_ALIGNMENT_LEFT, -1, 13, INK)

func _make_map() -> void:
	var S = 256
	var img = Image.create(S, S, false, Image.FORMAT_RGB8)
	for j in S:
		for i in S:
			var x = -Level.HALF + (i + .5) / S * Level.HALF * 2; var z = -Level.HALF + (j + .5) / S * Level.HALF * 2
			var h = Level.H(x, z); var g = Level.grad(x, z).length()
			var c = Color(.22, .36, .17).lerp(Color(.42, .4, .3), clampf(h / 40, 0, 1)).lerp(Color(.5, .48, .45), clampf((g - .6) * 1.5, 0, 1))
			if h < Level.water_level + .08: c = Color(.08, .17, .25)
			img.set_pixel(i, j, c)
	map_tex = ImageTexture.create_from_image(img)

func _draw_minimap(c: Control) -> void:
	if map_tex == null: _make_map()
	var p: Actor = Game.player
	if p == null: return
	var R = c.size.x / 2; var rng = 80.0; var k = R / rng
	var yaw: float = Game.cam.yaw
	var rot = -PI / 2 - atan2(cos(yaw), sin(yaw))
	var center = Vector2(R, R)
	var tr = Transform2D(rot, center)
	c.draw_set_transform_matrix(tr)
	var mpp = Level.HALF * 2 / 256.0
	c.draw_texture_rect(map_tex, Rect2(Vector2(-(p.position.x + Level.HALF), -(p.position.z + Level.HALF)) * k, Vector2(256, 256) * mpp * k), false)
	for a in Game.allies:
		if a.dead: continue
		var q = Vector2(a.position.x - p.position.x, a.position.z - p.position.z) * k
		if q.length() < R: c.draw_circle(q, 3, Color(.43, .88, .48))
	for g in Game.guards:
		if g.dead or not g.active: continue
		var q = Vector2(g.position.x - p.position.x, g.position.z - p.position.z) * k
		if q.length() > R - 4: continue
		var col = Color(1, .23, .18) if g.state == "chase" else Color(1, .64, .23) if g.detect > .35 or g.state in ["suspicious", "search"] else Color(.91, .89, .83)
		var f = Vector2(sin(g.yaw), cos(g.yaw)); var sd = Vector2(-f.y, f.x)
		c.draw_colored_polygon(PackedVector2Array([q + f * 6.5, q - f * 4 + sd * 4, q - f * 1.5, q - f * 4 - sd * 4]), col)
	var t = Game.main.missions.objective_target()
	if t != null:
		var q = Vector2(t.x - p.position.x, t.z - p.position.z) * k
		if q.length() > R - 9: q = q.normalized() * (R - 9)
		c.draw_rect(Rect2(q - Vector2(5, 5), Vector2(10, 10)), SAFFRON)
	c.draw_set_transform_matrix(Transform2D())
	var pf = Vector2(0, -1).rotated(-(p.yaw - yaw))
	var ps = Vector2(-pf.y, pf.x)
	c.draw_colored_polygon(PackedVector2Array([center + pf * 8, center - pf * 6 + ps * 5.5, center - pf * 3, center - pf * 6 - ps * 5.5]), Color.WHITE)
	c.draw_arc(center, R - 1, 0, TAU, 48, Color(.94, .89, .78, .6), 2.0, true)
