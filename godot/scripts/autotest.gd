extends Node
## Automated playthrough used for testing: python-like script of the Torna mission.
func frames(n: int) -> void:
	for i in n: await get_tree().process_frame

func hold_key(k: String, secs: float) -> void:
	Game.keys[k] = true
	var t := 0.0
	while t < secs:
		await get_tree().process_frame; t += Game.dt
	Game.keys[k] = false

func tp(x: float, z: float) -> void:
	Game.player.position = Vector3(x, Level.H(x, z), z)

func log_state(tag: String) -> void:
	var m = Game.main.missions
	print("TEST ", tag, " mode=", Game.mode, " stage=", (m.cur.stage if m.cur else -1), " obj=", m.obj_text, " izzat=", Game.izzat, " hp=", Game.player.hp)

func _ready() -> void:
	Engine.max_fps = 60
	await frames(5)
	Game.main.start_game(true)
	await frames(3)
	Game.main.missions.cs.time = Game.main.missions.cs.dur
	await frames(3)
	log_state("start")
	var aaba: Actor = Game.main.missions.aaba
	tp(aaba.position.x + 1.5, aaba.position.z + 1)
	await frames(3)
	Game.pressed["e"] = true
	await frames(2)
	log_state("talking")
	for i in 8:
		Game.pressed["e"] = true; await frames(25)
	log_state("mission")
	print("TEST guards ", Game.guards.size(), " allies ", Game.allies.size())
	tp(0, 75); await frames(10); log_state("foot")
	# silent takedown test: sneak behind guard 14
	var g: Actor = null
	for x in Game.guards: if x.gid == 7: g = x
	if g:
		Game.player.crouch = true
		tp(g.position.x - sin(g.yaw) * 1.3, g.position.z - cos(g.yaw) * 1.3)
		Game.player.yaw = atan2(g.position.x - Game.player.position.x, g.position.z - Game.player.position.z)
		await frames(2)
		Game.pressed["attack"] = true
		await frames(60)
		print("TEST takedown dead=", g.dead, " state=", g.state)
	# into the fort
	for x in Game.guards:
		if x.position.length() < 60: x.dead = true
	tp(0, 10); await frames(10); log_state("inside")
	var w: Dictionary = Level.places.WINCH
	tp(w.x, w.z + 1); await frames(3)
	await hold_key("e", 3.6)
	await frames(5); log_state("winch")
	print("TEST gate ", Level.gate_state["torna"], " allies ", Game.allies.size())
	tp(0.8, 0.8); await frames(3)
	await hold_key("e", 4.6)
	await frames(10); log_state("flag")
	await frames(30)
	var m = Game.main.missions
	if m.cs: m.cs.time = m.cs.dur
	await frames(5)
	log_state("end")
	print("TEST progress ", Game.progress)
	get_tree().quit()
