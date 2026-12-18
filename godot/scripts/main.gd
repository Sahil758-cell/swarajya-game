extends Node3D
## Entry point: builds the world, the camera, the HUD and runs the game loop.

var world: World
var hud: Hud
var missions: Missions
var arrows: Arrows
var actors: Node3D
var cam: CamRig
var _shot_path = ""
var _shot_frames = -1
var _auto: Array = []         # test script: [[frame, callable]]

func _ready() -> void:
	Game.main = self
	# Marathi letters for the title and Devanagari text
	var dev = load("res://fonts/tiro-devanagari-marathi-devanagari-400-normal.woff2")
	if dev: ThemeDB.fallback_font.fallbacks = [dev]
	hud = Hud.new(); add_child(hud)
	hud.show_menu("loading")
	cam = CamRig.new(); cam.far = 900; cam.current = true; add_child(cam)
	Game.cam = cam
	world = World.new(); add_child(world); Game.world = world
	actors = Node3D.new(); actors.name = "Actors"; add_child(actors)
	arrows = Arrows.new(); add_child(arrows)
	missions = Missions.new(); add_child(missions)
	await get_tree().process_frame
	world.build()
	cam.position = Vector3(70, 78, -95); cam.look_at(Vector3(0, 40, 0))
	Game.load_progress()
	hud.show_menu("menu")
	_parse_args()

func _parse_args() -> void:
	# test hooks: --shot=path.png [--frames=N] [--continue|--new] [--tp=x,z] [--yaw=a] [--tod=h]
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="): _shot_path = a.substr(7); _shot_frames = 40
		elif a.begins_with("--frames="): _shot_frames = int(a.substr(9))
		elif a == "--new": start_game(true)
		elif a == "--continue": start_game(false)
		elif a.begins_with("--tod="): Game.tod = float(a.substr(6))
		elif a.begins_with("--tp="):
			var v = a.substr(5).split(",")
			_auto.append(func(): Game.player.position = Vector3(float(v[0]), Level.H(float(v[0]), float(v[1])), float(v[1])))
		elif a.begins_with("--yaw="):
			var y = float(a.substr(6)); _auto.append(func(): Game.cam.yaw = y; Game.player.yaw = y)
		elif a == "--skip": _auto.append(func(): if missions.cs: missions.cs.time = missions.cs.dur)
		elif a == "--test": add_child(load("res://scripts/autotest.gd").new())
		elif a == "--mission":
			_auto.append(func(): missions.start_mission(missions.MISSIONS[0], 0))

func create_player(x: float, z: float, yaw: float) -> Actor:
	if Game.player: Game.player.queue_free()
	var p = Actor.new(); actors.add_child(p)
	p.setup("player", Rig.look_player(), x, z, yaw); p.display_name = "Raghoji"
	p.rig.add_archer_gear()
	Game.player = p
	return p

func start_game(fresh: bool) -> void:
	if fresh: Game.reset_progress()
	else: Game.load_progress()
	hud.show_menu("")
	missions.start_game(fresh)
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func quit_to_menu() -> void:
	Game.paused = false; get_tree().paused = false
	Game.mode = "menu"; Voice.stop()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	hud.show_menu("menu")

func toggle_pause() -> void:
	if Game.mode == "menu" or Game.mode == "end" or Game.mode == "dead": return
	Game.paused = not Game.paused
	Voice.set_paused(Game.paused)
	hud.show_menu("pause" if Game.paused else "")
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if Game.paused else Input.MOUSE_MODE_CAPTURED

func player_died() -> void:
	Game.mode = "dead"
	await get_tree().create_timer(1.6).timeout
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	hud.show_menu("dead")

func respawn_free() -> void:
	var h: Dictionary = Level.sites.hub
	var p = Game.player
	p.dead = false; p.hp = 100; p.st = 100; p.rig.dead_t = 0
	p.position = Vector3(h.x + 3, Level.H(h.x + 3, h.z + 8), h.z + 8)
	Game.mission = null; missions.cur = null
	Game.mode = "play"; Game.bell = false; Game.alarm = false
	missions.enter_free_roam()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func trigger_alarm() -> void:
	if Game.alarm: return
	Game.alarm = true; Sfx.play("bell"); Game.add_izzat(-150, "The bell rang")
	for g in Game.guards: g.vigilant = true

# ---------------------------------------------------------------- input
const KEYMAP := { KEY_W: "w", KEY_A: "a", KEY_S: "s", KEY_D: "d", KEY_SHIFT: "shift", KEY_C: "c", KEY_SPACE: "space", KEY_F: "f",
	KEY_E: "e", KEY_Q: "q", KEY_B: "b", KEY_G: "g", KEY_H: "h", KEY_M: "m", KEY_ESCAPE: "esc", KEY_ENTER: "enter", KEY_1: "1", KEY_2: "2", KEY_CTRL: "c",
	KEY_UP: "w", KEY_DOWN: "s", KEY_LEFT: "a", KEY_RIGHT: "d" }

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and not e.echo:
		var k: String = KEYMAP.get(e.physical_keycode, "")
		if k == "": return
		Game.keys[k] = e.pressed
		if e.pressed:
			Game.pressed[k] = true
			if k == "esc": toggle_pause()
	elif e is InputEventMouseButton:
		if e.button_index == MOUSE_BUTTON_LEFT:
			Game.keys["attack"] = e.pressed
			if e.pressed:
				Game.pressed["attack"] = true
				if Game.mode == "play" and not Game.paused and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED: Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		elif e.button_index == MOUSE_BUTTON_RIGHT:
			Game.keys["aim"] = e.pressed
	elif e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		Game.look_delta += e.relative

# ---------------------------------------------------------------- loop
func _process(real_dt: float) -> void:
	if _auto.size() and Game.player:
		for f in _auto: f.call()
		_auto.clear()
	if Game.paused or Game.mode == "menu" or Game.player == null:
		Game.pressed.clear(); Game.look_delta = Vector2.ZERO
		if _shot_frames >= 0: _tick_shot()
		return
	var dt = minf(real_dt, .05) * Game.slowmo
	Game.slowmo = minf(1.0, Game.slowmo + real_dt * 1.5)
	Game.dt = dt; Game.clock += dt
	if Game.mode == "play":
		Game.tod = fmod(Game.tod + dt * 24.0 / 1200.0, 24.0)
		cam.look(Game.look_delta)
	Game.look_delta = Vector2.ZERO
	var p = Game.player
	if Game.mode == "play" or Game.mode == "dead":
		p.update_player(dt)
	else:
		p.rig.animate({ "speed": 0.0 }, dt); p.place_rig()
	# guards
	var team0: Array = [p] if not p.dead else []
	for a in Game.allies:
		if not a.dead: team0.append(a)
	var vis = {}
	for e in team0: vis[e] = _vis(e)
	for g in Game.guards:
		var d = g.flat_dist(p)
		g.active = d < 150 or (g.state == "chase" and d < 250)
		g.visible = d < 190
		if g.active: g.update_guard(dt, team0, vis)
	_hear_noises()
	for a in Game.allies: a.update_ally(dt)
	_separate()
	missions.update(dt)
	cam.follow(dt)
	world.update(dt, p.position)
	hud.update(real_dt)
	Game.pressed.clear()
	if _shot_frames >= 0: _tick_shot()

func _vis(e: Actor) -> float:
	var L = world.light_at(e.position + Vector3(0, 1, 0))
	return (.3 + .9 * L) * (.55 if e.crouch else 1.0) * (1.35 if e.running else 1.0) * (.85 if e.climbing else 1.0)

func _hear_noises() -> void:
	for n in Game.noises:
		for g in Game.guards:
			if g.dead or not g.active or g.state == "chase": continue
			var d = g.flat_dist(n.pos)
			if d > n.r: continue
			if n.soft and g.state == "sleep" and d > 3: continue
			g.last_seen = n.pos
			g.detect = maxf(g.detect, .4 if n.soft else .55)
			if g.state != "search":
				if g.state != "suspicious": Sfx.play("huh", -6.0)
				g.state = "suspicious"; g.sus_t = 0
	Game.noises.clear()

func _separate() -> void:
	var list: Array = []
	for g in Game.guards:
		if g.active and not g.dead: list.append(g)
	for a in Game.allies:
		if not a.dead: list.append(a)
	if Game.player and not Game.player.dead: list.append(Game.player)
	for i in list.size():
		for j in range(i + 1, list.size()):
			var a: Actor = list[i]; var b: Actor = list[j]
			var dx = b.position.x - a.position.x; var dz = b.position.z - a.position.z
			if absf(dx) > 1 or absf(dz) > 1: continue
			var d = sqrt(dx * dx + dz * dz)
			if d < .75 and d > .001:
				var push = (.75 - d) / 2
				a.position.x -= dx / d * push; a.position.z -= dz / d * push
				b.position.x += dx / d * push; b.position.z += dz / d * push

func _tick_shot() -> void:
	_shot_frames -= 1
	if _shot_frames == 0:
		get_viewport().get_texture().get_image().save_png(_shot_path)
		print("SHOT ", _shot_path, " cam=", cam.position, " player=", Game.player.position if Game.player else null, " mode=", Game.mode, " cine=", cam.cine)
		get_tree().quit()
