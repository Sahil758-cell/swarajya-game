class_name Missions
extends Node
## Story missions, conversations, cutscenes, checkpoints and free roam.
## This first Godot release has the opening and the full Torna mission; the other
## seven missions are ported in the next updates.

var obj_text = ""
var obj_hint = ""
var _prompt = ""
var _prompt_prog = -1.0
var hold = {}
var talk = null              # {npc, lines, i, t, on_end, vd}
var cs = null                # cutscene
var cur = null               # running mission {def, stage, data, bonus, cp, dead}
var aaba: Actor
var squad_names = [["Sakharam", 0, Vector2(-1.7, -1.9)], ["Yesaji", 2, Vector2(1.7, -2.1)]]

# ---------------------------------------------------------------- helpers
func P() -> Actor: return Game.player
func near(x: float, z: float, r: float) -> bool: return P().flat_dist(Vector3(x, 0, z)) < r
func TF() -> Dictionary: return Level.fort_by_id["torna"]
func hub() -> Dictionary: return Level.sites.hub

func prompt(t: String, prog := -1.0) -> void:
	if _prompt == "": _prompt = t; _prompt_prog = prog

func threat_near(r: float) -> bool:
	for g in Game.guards:
		if not g.dead and g.active and g.state == "chase" and P().flat_dist(g) < r: return true
	return false

func tap_use(x: float, z: float, r: float, label: String) -> bool:
	if not near(x, z, r): return false
	prompt("E · " + label)
	return Game.hit("e")

func hold_use(key: String, x: float, z: float, r: float, secs: float, labels: Array, threat_r := 8.0) -> bool:
	var dt = Game.dt
	if not near(x, z, r):
		hold[key] = maxf(0, hold.get(key, 0.0) - dt); return false
	if threat_r > 0 and threat_near(threat_r):
		prompt("Deal with the enemies first"); hold[key] = maxf(0, hold.get(key, 0.0) - dt); return false
	if Game.key("e"): hold[key] = hold.get(key, 0.0) + dt
	else: hold[key] = maxf(0, hold.get(key, 0.0) - dt * .5)
	var t: float = hold[key] / secs
	prompt(("Hold E · " + labels[0]) if t <= 0 else labels[1], t)
	if t >= 1:
		hold[key] = 0; return true
	return false

func make_npc(look: Dictionary, x: float, z: float, yaw := 0.0, nm := "") -> Actor:
	var n = Actor.new(); Game.main.actors.add_child(n); n.setup("npc", look, x, z, yaw); n.display_name = nm
	n.home = Vector2(x, z); Game.npcs.append(n); return n

func spawn_guards(defs: Array, tag: String, fac := "adil") -> void:
	for i in defs.size():
		var d: Dictionary = defs[i]
		if cur and cur.dead.has(int(d.id)): continue
		d.tag = tag; if not d.has("fac"): d.fac = fac
		var g = Actor.new(); Game.main.actors.add_child(g); g.setup_guard(d, i)
		Game.guards.append(g)

func create_ally(nm: String, i: int, x: float, z: float, opts := {}) -> Actor:
	var a = Actor.new(); Game.main.actors.add_child(a)
	a.setup("ally", opts.get("look", Rig.look_ally(i)), x, z, opts.get("yaw", 0.0))
	a.display_name = nm; a.hp = opts.get("hp", 80); a.max_hp = a.hp; a.slot = opts.get("slot", Vector2(0, -2))
	a.mode = opts.get("mode", "follow"); a.extra = opts.get("extra", false); a.hero = opts.get("hero", false)
	Game.allies.append(a); return a

func clear_guards() -> void:
	for g in Game.guards: g.queue_free()
	Game.guards.clear(); Game.attack_tokens = 0
func clear_allies() -> void:
	for a in Game.allies: a.queue_free()
	Game.allies.clear()

func alive(tag: String) -> Array:
	return Game.guards.filter(func(g): return g.tag == tag and not g.dead)

func arc(cx: float, cz: float, a: float, r: float) -> Array:
	return [cx + sin(a) * r, cz + cos(a) * r]

# ---------------------------------------------------------------- the story
var MISSIONS: Array = []

func _ready() -> void:
	MISSIONS = [_torna()]

func _torna() -> Dictionary:
	return {
		"id": "torna", "title": "Torna by Moonlight", "year": 1646, "place": "Torna", "rank": 1, "time": 22.5, "bell": true,
		"giver": "Aaba",
		"brief": [
			["Aaba", "Raje's orders, Raghoji. Torna must fly the bhagwa before sunrise."],
			["Aaba", "His main force waits below the south path. But the gate is shut and watched."],
			["Aaba", "Get inside, turn the winch and open the main gate for them. Then raise our flag."],
			["Aaba", "Take Sakharam and Yesaji. Press G to make them hold still or follow you."],
			["Aaba", "The north cliff is dark but steep. Start the climb with full stamina. And if a guard runs for the bell, cut him down first."],
		],
		"bonuses": [{ "id": "bell", "text": "The bell never rings", "pts": 250 }, { "id": "squad", "text": "Bring your squad home", "pts": 100 }],
		"setup": _torna_setup,
		"stages": [
			{ "text": "Reach the foot of Torna", "at": _torna_at0, "update": _torna_u0,
				"hint": "Follow the saffron light. Crouch (C) in the dark to stay hidden." },
			{ "text": "Get inside: the guarded south gate, or the broken wall above the dark north cliff", "cp": true, "at": _torna_at_fort, "update": _torna_u1,
				"hint": "The north side is dark and steep: climb it slowly with full stamina. Kill unaware guards from behind for a silent takedown." },
			{ "text": "Turn the winch by the gate to open it for Raje's men", "cp": true, "at": _torna_at_winch, "update": _torna_u2,
				"hint": "Hold E at the winch. Any guard who spots you will run for the bell." },
			{ "text": "Raise the bhagwa at the heart of the fort", "cp": true, "at": _torna_at_fort, "update": _torna_u3,
				"hint": "Hold E at the flag pole in the middle of the fort." },
		],
		"outro": [["Mavale", "Har Har Mahadev!"], ["", "By sunrise the bhagwa flies over Torna. Raje names it Prachandagad, the mighty fort."], ["", "Gold found in its walls will pay for a new capital: Rajgad."]],
		"reward": "Raje gifts you a horse. The next missions arrive in the next update of the Godot version.",
	}

func _torna_setup(cp: int) -> void:
	spawn_guards(_torna_guards(), "m", "adil")
	Level.gate_state["torna"] = "open" if cp >= 3 else "ajar"
	Game.world.set_flag("torna", 0.0)
	_make_squad()
	if cp >= 3:
		_torna_raje(true)
		for g in alive("m"): g.alert(P())

func _torna_at0() -> Vector2: return Vector2(0, 60)
func _torna_at_fort() -> Vector2: return Vector2(TF().x, TF().z)
func _torna_at_winch() -> Vector2: return Vector2(Level.places.WINCH.x, Level.places.WINCH.z)

func _torna_u0(_dt: float) -> bool:
	return P().flat_dist(Vector3(TF().x, 0, TF().z)) < 78

func _torna_u1(_dt: float) -> bool:
	var tf = TF()
	return P().flat_dist(Vector3(tf.x, 0, tf.z)) < tf.rw - 1.6 and P().position.y > 38

func _torna_u2(dt: float) -> bool:
	var w: Dictionary = Level.places.WINCH
	if Game.key("e") and near(w.x, w.z, 2): Game.world.winch_drum.rotation.x += dt * 4
	var done = hold_use("winch", w.x, w.z, 2, 3, ["Turn the winch", "Turning the winch…"], 8)
	if done:
		var tf = TF()
		Level.gate_state["torna"] = "open"; Game.bell = false; Sfx.play("creak")
		get_tree().create_timer(1.2).timeout.connect(func(): Sfx.play("horn"))
		Game.add_izzat(150, "Gate opened"); _torna_raje(false)
		var line = "Har Har Mahadev! Raje's men are coming through!"
		Voice.speak("Mavale", line); Game.say("Mavale", line, 4)
		for g in alive("m"):
			if g.flat_dist(Vector3(tf.x, 0, tf.z)) < 45: g.alert(P())
	return done

func _torna_u3(_dt: float) -> bool:
	var tf = TF(); var key = "flagtorna"
	var done = hold_use(key, tf.x, tf.z, 3.6, 4, ["Lower their flag and raise the bhagwa", "Raising the bhagwa…"], 9)
	Game.world.set_flag("torna", 1.0 if done else hold.get(key, 0.0) / 4.0)
	return done

func _torna_guards() -> Array:
	var RW: float = TF().rw
	var A = func(a: float, r: float): return arc(0, 0, a, r)
	return [
		{ "id": 1, "type": "sword", "torch": true, "wps": [[4.5, 4.5], [-4.5, 4.5], [-4.5, -4.5], [4.5, -4.5]] },
		{ "id": 2, "type": "officer", "wps": [[3.3, -4]], "yaw": PI * .8 },
		{ "id": 3, "type": "spear", "wps": [[0, -21.5], [9, -19], [0, -21.5], [-9, -19]] },
		{ "id": 4, "type": "sword", "torch": true, "wps": [[-9, 13], [8, 13], [8, 3.5], [-9, 3.5]] },
		{ "id": 5, "type": "sword", "wps": [[-1.6, -8.6]], "yaw": PI / 2, "chat": 6 },
		{ "id": 6, "type": "spear", "wps": [[.6, -8.6]], "yaw": -PI / 2, "chat": 5 },
		{ "id": 7, "type": "sword", "wps": [[-1.8, RW + 3.2]], "yaw": 0.0 },
		{ "id": 8, "type": "spear", "wps": [[1.8, RW + 3.2]], "yaw": 0.0 },
		{ "id": 9, "type": "spear", "torch": true, "wps": [[0, 52], [0, 92]] },
		{ "id": 10, "type": "sword", "wps": [A.call(PI - .55, 49), A.call(PI, 46.5), A.call(PI + .55, 49), A.call(PI, 46.5)] },
		{ "id": 11, "type": "sword", "torch": true, "wps": [A.call(1.25, 63), A.call(1.9, 64), A.call(2.45, 66)] },
		{ "id": 12, "type": "spear", "wps": [A.call(-1.3, 61), A.call(-1.95, 62)] },
		{ "id": 13, "type": "sword", "wps": [[12.6, 10.4]], "yaw": -2.4, "sleep": true },
		{ "id": 14, "type": "sword", "torch": true, "wps": [[-30, 112], [-14, 104], [-30, 112], [-36, 126]] },
		{ "id": 15, "type": "spear", "wps": [[-3.5, RW - 4]], "yaw": PI },
	]

func _torna_raje(close: bool) -> void:
	var g = Level.gate_point(TF(), 4.0 if close else 30.0)
	var names = ["Kanhoji", "Bapuji", "Tukoji", "Ranoji", "Bhimaji", "Santaji", "Godaji", "Mankoji"]
	for i in 8:
		var a = create_ally(names[i], i + 1, g.x + (i % 4 - 1.5) * 2.2, g.y + floor(i / 4.0) * 2.2, { "mode": "assault", "extra": true })

func _make_squad() -> void:
	var p = P()
	for s in squad_names:
		var ang: float = p.yaw + PI + (.7 if s[1] else -.7)
		var a = create_ally(s[0], s[1], p.position.x + sin(ang) * 2.2, p.position.z + cos(ang) * 2.2, { "slot": s[2], "yaw": p.yaw })
		a.squad = true

# ---------------------------------------------------------------- game start
func start_game(fresh: bool) -> void:
	clear_guards(); clear_allies()
	for n in Game.npcs: n.queue_free()
	Game.npcs.clear()
	cur = null; Game.mission = null; Game.bell = false; Game.alarm = false
	var h = hub()
	var p = Game.main.create_player(h.x + 3, h.z + 8, PI)
	aaba = make_npc(Rig.look_aaba(), h.x + 1, h.z + 2.5, 1, "Aaba")
	var spots = [[-10, 4], [9, -4], [-4, -10], [14, 8], [-14, -2]]
	for i in 5:
		var v = make_npc(Rig.look_villager(i), h.x + spots[i][0], h.z + spots[i][1], i, "Villager"); v.villager = true
	Game.cam.yaw = PI; Game.cam.pitch = .3
	if fresh: _intro()
	else: Game.mode = "play"
	enter_free_roam()

func _intro() -> void:
	var h = hub(); var hy = Level.H(h.x, h.z)
	play_cutscene({
		"dur": 24.0,
		"keys": [
			{ "t": 0.0, "pos": Vector3(70, 78, -95), "look": Vector3(0, 40, 0) },
			{ "t": 7.0, "pos": Vector3(-55, 66, -70), "look": Vector3(0, 42, 0) },
			{ "t": 13.0, "pos": Vector3(-40, 60, 120), "look": Vector3(h.x, hy + 4, h.z) },
			{ "t": 19.0, "pos": Vector3(h.x + 12, hy + 6, h.z + 14), "look": Vector3(h.x, hy + 1.5, h.z) },
			{ "t": 24.0, "pos": Vector3(h.x + 9, hy + 3.5, h.z + 11), "look": Vector3(h.x + 1, hy + 1.4, h.z + 2) },
		],
		"subs": [
			{ "t": .6, "who": "", "text": "1646. The Sahyadri hills, under foreign rule." },
			{ "t": 5.0, "who": "", "text": "A young Shivaji Raje dreams of Swarajya: rule by our own people." },
			{ "t": 9.5, "who": "", "text": "Torna, Sinhagad, Raigad... every fort on these hills will one day fly the bhagwa." },
			{ "t": 14.0, "who": "", "text": "In the village of Maval, a shepherd's son named Raghoji is about to join that dream." },
			{ "t": 19.5, "who": "Aaba", "text": "Raghoji! Come here, son. Raje has sent word." },
		],
		"on_end": _intro_done,
	})

func _intro_done() -> void:
	Game.mode = "play"

func enter_free_roam() -> void:
	Game.mission = null; cur = null
	Level.gate_state["torna"] = "open" if Game.progress.done >= 1 else "ajar"
	if Game.progress.done >= 1: Game.world.set_flag("torna", 1.0)

func next_mission() -> Variant:
	return MISSIONS[Game.progress.done] if Game.progress.done < MISSIONS.size() else null

func objective_target() -> Variant:
	if cur:
		var st: Dictionary = cur.def.stages[cur.stage]
		var v: Vector2 = st.at.call()
		return Vector3(v.x, 0, v.y)
	var nx = next_mission()
	if nx != null and aaba: return aaba.position
	return null

# ---------------------------------------------------------------- conversations
func start_talk(npc: Actor, lines: Array, on_end: Callable = Callable()) -> void:
	talk = { "npc": npc, "lines": lines, "i": -1, "t": 0.0, "on_end": on_end, "vd": 0.0 }
	Game.mode = "talk"; Game.cam.cine = true
	_next_line()

func _next_line() -> void:
	talk.i += 1; talk.t = 0.0
	if talk.i >= talk.lines.size():
		var e: Callable = talk.on_end; talk = null
		Game.say("", "", 0); Voice.stop(); Game.mode = "play"; Game.cam.cine = false
		if e.is_valid(): e.call()
		return
	var l: Array = talk.lines[talk.i]
	talk.vd = Voice.speak(l[0], l[1])
	Game.say(l[0], l[1], 60.0)
	Sfx.play("ui", -8.0)

func _update_talk(dt: float) -> void:
	talk.t += dt
	var n: Actor = talk.npc; var p = P().position; var a = n.position
	var yaw = atan2(a.x - p.x, a.z - p.z)
	P().yaw = yaw; n.yaw = yaw + PI; Game.cam.yaw = yaw
	var mid = (p + a) / 2
	var side = yaw + PI / 2 + (.35 if talk.i % 2 else -.2)
	var want = Vector3(mid.x + sin(side) * 3.6, mid.y + 1.85, mid.z + cos(side) * 3.6)
	Game.cam.position = Game.cam.position.lerp(want, 1.0 - exp(-3 * dt))
	Game.cam.look_at(mid + Vector3(0, 1.45, 0))
	if (Game.hit("e") or Game.hit("space") or Game.hit("attack") or Game.hit("enter")) and talk.t > .3: _next_line()
	elif talk.t > maxf(8.0, talk.vd + 1.2): _next_line()

# ---------------------------------------------------------------- cutscenes
func play_cutscene(def: Dictionary) -> void:
	# stretch the scene so every Marathi line can finish
	var shift = 0.0; var D0: float = def.dur
	var subs: Array = def.subs
	for i in subs.size():
		var sb: Dictionary = subs[i]
		sb.t += shift
		var need = Voice.duration(sb.who, sb.text) + .6
		var nx: float = (subs[i + 1].t + shift) if i + 1 < subs.size() else D0 + shift
		var gap = nx - sb.t
		if need > gap: shift += need - gap
		sb.dur = maxf(4.4, need)
	if shift > 0:
		var k = (D0 + shift) / D0
		for key in def.keys: key.t *= k
		def.dur = D0 + shift
	cs = def; cs.time = 0.0; cs.fired = 0
	Game.mode = "cutscene"; Game.cam.cine = true

func orbit_shot(c: Vector3, lines: Array, on_end: Callable, r := 40.0, h := 22.0) -> void:
	var y = Level.H(c.x, c.z)
	var subs = []; var t = .5
	for l in lines:
		subs.append({ "t": t, "who": l[0], "text": l[1] }); t += maxf(4.4, Voice.duration(l[0], l[1]) + .7)
	var D = maxf(8.0, t + .5)
	play_cutscene({ "dur": D, "subs": subs, "on_end": on_end,
		"keys": [{ "t": 0.0, "pos": Vector3(c.x + r, y + h, c.z + r * .3), "look": Vector3(c.x, y + 3, c.z) },
			{ "t": D / 2, "pos": Vector3(c.x - r * .2, y + h * .8, c.z + r), "look": Vector3(c.x, y + 4, c.z) },
			{ "t": D, "pos": Vector3(c.x - r, y + h * 1.2, c.z + r * .2), "look": Vector3(c.x, y + 3, c.z) }] })

func _update_cutscene(dt: float) -> void:
	cs.time += dt
	if Game.hit("enter") or Game.hit("space") or Game.hit("esc") or Game.hit("attack"):
		cs.time = cs.dur; cs.fired = cs.subs.size(); Game.say("", "", 0); Voice.stop()
	var keys: Array = cs.keys; var i = 0
	while i < keys.size() - 2 and cs.time > keys[i + 1].t: i += 1
	var a: Dictionary = keys[i]; var b: Dictionary = keys[i + 1]
	var u = smoothstep(0.0, 1.0, (cs.time - a.t) / maxf(.001, b.t - a.t))
	Game.cam.position = a.pos.lerp(b.pos, u)
	Game.cam.look_at(a.look.lerp(b.look, u))
	while cs.fired < cs.subs.size() and cs.time >= cs.subs[cs.fired].t:
		var s: Dictionary = cs.subs[cs.fired]; cs.fired += 1
		Voice.speak(s.who, s.text); Game.say(s.who, s.text, s.get("dur", 4.4))
	if cs.time >= cs.dur:
		var done: Callable = cs.on_end; cs = null; Game.cam.cine = false
		if done.is_valid(): done.call()

# ---------------------------------------------------------------- missions
func start_mission(def: Dictionary, cp := 0, dead := []) -> void:
	cs = null; talk = null; Game.cam.cine = false
	clear_guards()
	clear_allies()
	cur = { "def": def, "stage": 0, "data": {}, "cp": cp, "dead": dead, "time": 0.0, "bonus": {} }
	for b in def.bonuses: cur.bonus[b.id] = { "text": b.text, "pts": b.pts, "state": "ok" }
	Game.mission = cur
	Game.bell = def.get("bell", false); Game.alarm = false; Game.attack_tokens = 0
	if def.has("time"): Game.tod = def.time
	def.setup.call(cp)
	cur.stage = 0
	if cp > 0:
		cur.stage = cp
		var c: Dictionary = cur.cp_state
		P().position = c.pos; P().hp = 100; P().st = 100; P().dead = false
	Game.mode = "play"
	if cp == 0:
		Game.chapter.emit("%d · %s" % [def.year, def.place], def.title, def.stages[0].text)

func _save_cp() -> void:
	var dead = []
	for g in Game.guards:
		if g.dead and g.tag == "m": dead.append(g.gid)
	cur.cp = cur.stage; cur.cp_state = { "pos": P().position, "dead": dead }

func retry() -> void:
	if cur == null:
		Game.main.hud.show_menu(""); Game.main.respawn_free(); return
	var def = cur.def; var cp: int = cur.cp; var st = cur.get("cp_state", null)
	var dead: Array = st.dead if st != null else []
	start_mission(def, cp, dead)
	if st != null: cur.cp_state = st; cur.stage = cp; P().position = st.pos
	Game.main.hud.show_menu("")

func abandon() -> void:
	clear_guards(); clear_allies()
	Game.main.respawn_free()
	Game.main.hud.show_menu("")

func fail(reason: String) -> void:
	Game.notify(reason, "bad")
	P().dead = true; Game.main.player_died()

func guard_down(_g: Actor, _how: String) -> void:
	pass

func spotted(_g: Actor) -> void:
	pass

func _win() -> void:
	var def: Dictionary = cur.def
	var bonus_pts = 0
	for k in cur.bonus:
		var b: Dictionary = cur.bonus[k]
		if b.state != "fail": bonus_pts += int(b.pts)
	Game.add_izzat(300 + bonus_pts, def.title + " complete")
	Game.progress.done = maxi(Game.progress.done, int(def.rank))
	if def.id == "torna": Game.progress.horse = true
	Game.save_progress()
	Game.mode = "cutscene"
	var tf = TF()
	var won_mission = cur
	cur = null; Game.mission = null
	orbit_shot(Vector3(tf.x, 0, tf.z), def.outro, _after_outro.bind(won_mission))

func _after_outro(won: Dictionary) -> void:
	var def: Dictionary = won.def
	Sfx.play("rankup")
	var lines = ""
	for k in won.bonus:
		var b: Dictionary = won.bonus[k]
		lines += ("✔ " if b.state != "fail" else "✘ ") + b.text + "\n"
	Game.main.hud.show_end("You are now " + Game.rank_name() + "!", def.title + " complete.\n\n" + lines + "\nIzzat: %d\n\n%s" % [Game.izzat, def.reward])
	Game.mode = "end"

func after_end() -> void:
	Game.main.hud.show_menu("")
	clear_guards(); clear_allies()
	Game.main.respawn_free()

# ---------------------------------------------------------------- every frame
func update(dt: float) -> void:
	_prompt = ""; _prompt_prog = -1
	if Game.mode == "talk" and talk: _update_talk(dt)
	elif Game.mode == "cutscene" and cs: _update_cutscene(dt)
	for n in Game.npcs: n.update_npc(dt)
	if Game.mode != "play":
		Game.main.hud.set_prompt(""); return
	if cur:
		cur.time += dt
		var st: Dictionary = cur.def.stages[cur.stage]
		obj_text = st.text; obj_hint = st.get("hint", "")
		if st.update.call(dt):
			if Game.mode != "play": return
			cur.stage += 1
			if cur.stage >= cur.def.stages.size():
				_win(); return
			var ns: Dictionary = cur.def.stages[cur.stage]
			if ns.get("cp", false):
				_save_cp(); Game.notify("Checkpoint", "good"); Sfx.play("checkpoint")
			else: Game.notify("New objective", "good")
		if Game.alarm and cur and cur.bonus.has("bell"): cur.bonus.bell.state = "fail"
	else:
		var nx = next_mission()
		if nx != null:
			obj_text = "Next mission: %s. Talk to %s in Maval village (follow the saffron light)." % [nx.title, nx.giver]
			obj_hint = "WASD to walk, Shift to run. E to talk."
			if aaba and tap_use(aaba.position.x, aaba.position.z, 3.2, "Talk to Aaba"):
				var def: Dictionary = nx
				start_talk(aaba, def.brief, func(): start_mission(def, 0))
		else:
			obj_text = "Torna is free. The next missions come in the next update of the Godot version."
			obj_hint = "Explore the Sahyadri. Rest at home (the house beside Aaba) to save."
		var h = hub(); var home = Vector2(h.x - 14, h.z - 7.6)
		if tap_use(home.x, home.y, 2.2, "Rest at home: heal and save"):
			P().hp = 100; P().arrows = maxi(P().arrows, 12); Game.save_progress(); Sfx.play("checkpoint"); Game.notify("Rested. Progress saved.", "good")
	# squad orders
	if Game.hit("g") and Game.allies.any(func(a): return a.squad and not a.dead):
		Game.squad_mode = "hold" if Game.squad_mode == "follow" else "follow"
		Game.notify("Squad: hold here and stay low" if Game.squad_mode == "hold" else "Squad: follow me", "good"); Sfx.play("ui")
	var t = objective_target()
	Game.world.set_beacon(t if t != null and P().flat_dist(t) > 12 else null)
	Game.main.hud.set_prompt(_prompt, _prompt_prog)
