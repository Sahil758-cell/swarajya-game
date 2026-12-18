class_name Actor
extends Node3D
## Every person in the world: the player, enemy guards, your mavale and villagers.
## Ported from the HTML version's actors.js, keeping the same numbers and feel.

var kind = "npc"            # player, guard, ally, npc
var rig: Rig
var yaw = 0.0
var speed = 0.0
var hp = 100.0
var max_hp = 100.0
var dead = false
var atk = null               # {kind, t, dur, hit, target}
var atk_cd = 0.0
var hit_t = 0.0
var crouch = false
var running = false
var climbing = false
var air = false
var vy = 0.0
var display_name = ""

# player
var st = 100.0
var roll = null
var combo = -1
var combo_t = 0.0
var block = false
var block_t = 0.0
var was_block = false
var weapon = "sword"
var arrows = 12
var bow_cd = 0.0
var aiming = false
var hurt_t = 0.0
var step_t = 0.0
var aim_info = {}

# guard
var gid = 0
var gtype = "sword"
var fac = "adil"
var state = "patrol"        # patrol, chat, sleep, suspicious, search, chase
var detect = 0.0
var target: Actor = null
var last_seen = Vector3.ZERO
var lost_t = 0.0
var sus_t = 0.0
var search_t = 0.0
var search_target = null
var bell_t = 0.0
var wps: Array[Vector3] = []
var wpi = 0
var wait = 0.0
var base_yaw = 0.0
var ph = randf() * 10
var chat_with = 0
var found = false
var token = false
var token_cd = 0.0
var strafe = 1.0
var stun = 0.0
var reach = 2.15
var vigilant = false
var relentless = false
var no_bell = false
var torch = false
var tag = ""
var active = true
var alert_icon: Label3D

# ally
var slot = Vector2(0, -2)
var mode = "follow"         # follow, hold, assault, idle
var hold_pos = null
var squad = false
var extra = false
var hero = false
var rally = null

func setup(k: String, look: Dictionary, x: float, z: float, y0 := 0.0) -> Actor:
	kind = k
	rig = Rig.new(); add_child(rig); rig.build(look)
	position = Vector3(x, Level.H(x, z), z)
	yaw = y0
	return self

func fwd() -> Vector3:
	return Vector3(sin(yaw), 0, cos(yaw))

func flat_dist(o) -> float:
	var p: Vector3 = o if o is Vector3 else o.position
	return Vector2(p.x - position.x, p.z - position.z).length()

func face_to(x: float, z: float, dt: float, k := 6.0) -> void:
	yaw = lerp_angle(yaw, atan2(x - position.x, z - position.z), 1.0 - exp(-k * dt))

## walk toward a point (around fort walls through the gates); true when arrived
func move_to(tx: float, tz: float, sp: float, dt: float, face := true) -> bool:
	var np = Level.nav_point(position, tx, tz)
	var dx = np.x - position.x; var dz = np.y - position.z
	var d = sqrt(dx * dx + dz * dz)
	if d < .25:
		speed = 0; return true
	if face: yaw = lerp_angle(yaw, atan2(dx, dz), 1.0 - exp(-7 * dt))
	var px = position.x; var pz = position.z; var s = minf(sp, d / dt)
	var p = position + Vector3(dx / d * s * dt, 0, dz / d * s * dt)
	p = Level.collide(p, px, pz, .32); p.y = Level.H(p.x, p.z)
	position = p; speed = sp
	return false

func place_rig() -> void:
	rotation = Vector3(0, yaw, 0)

# =====================================================================
#                               PLAYER
# =====================================================================
func update_player(dt: float) -> void:
	var live = Game.mode == "play"
	if dead:
		rig.animate({ "dead": true }, dt); place_rig(); return
	var cy: float = Game.cam.yaw
	var f = Vector3(sin(cy), 0, cos(cy)); var r = Vector3(-cos(cy), 0, sin(cy))
	var dir = Vector3.ZERO
	if live:
		if Game.key("w"): dir += f
		if Game.key("s"): dir -= f
		if Game.key("d"): dir += r
		if Game.key("a"): dir -= r
	var moving = dir.length() > 0.01
	if moving: dir = dir.normalized()
	var run_key = live and Game.key("shift")
	if live and Game.hit("c"): crouch = not crouch
	if live and (Game.hit("b")): cycle_weapon()
	if live and Game.hit("1"): set_weapon("sword")
	if live and Game.hit("2"): set_weapon("bow")
	var ranged = weapon != "sword"
	var hold_r = live and (Game.key("aim") or Game.key("q"))
	aiming = ranged and hold_r and roll == null and not climbing
	aim_info = Game.main.arrows.aim_ray(140.0) if aiming else {}
	if bow_cd > 0: bow_cd -= dt
	var want_block = not ranged and hold_r and roll == null and atk == null
	if want_block and not was_block: block_t = 0
	else: block_t += dt
	was_block = want_block; block = want_block and st > 0
	if live and Game.hit("f") and roll == null and not air and st >= 18 and not climbing:
		var rd = dir if moving else fwd()
		roll = { "t": 0.0, "dir": rd }; st -= 18; atk = null; Sfx.play("roll")
	var g = Level.grad(position.x, position.z); var steep = g.length()
	var uphill = g.x * dir.x + g.y * dir.z if moving else 0.0
	var on_steep = steep > .95 and not air
	var sp = 2.3 if crouch else 4.3
	var drain = 0.0
	climbing = false; running = false
	if moving and uphill > .95 and not air:
		climbing = true; sp = 2.1; drain = 12
		if st <= 0: sp = 0
	elif moving and run_key and not crouch and st > 0 and not block:
		sp = 7.6; drain = 13; running = true; crouch = false
	if block: sp = minf(sp, 2)
	if aiming: sp = minf(sp, 2.2); running = false
	if atk != null: sp *= .35
	if on_steep and not climbing: drain = maxf(drain, 0.0 if (moving and uphill < -.5) else 4.0)
	if drain > 0: st = maxf(0, st - drain * dt)
	elif not block and not on_steep and roll == null: st = minf(100, st + 18 * dt)
	var px = position.x; var pz = position.z
	var p = position
	if roll != null:
		roll.t += dt
		var rs = 8.5 * (1 - roll.t / .55)
		p += roll.dir * rs * dt; yaw = atan2(roll.dir.x, roll.dir.z)
		if roll.t >= .55: roll = null
	elif moving and sp > 0:
		p += dir * sp * dt
		if atk == null and not block: yaw = lerp_angle(yaw, atan2(dir.x, dir.z), 1.0 - exp(-12 * dt))
	if aiming: yaw = lerp_angle(yaw, cy, 1.0 - exp(-20 * dt))
	elif block or atk != null:
		var t = nearest_enemy(4.0)
		var want = atan2(t.position.x - p.x, t.position.z - p.z) if t else cy
		yaw = lerp_angle(yaw, want, 1.0 - exp(-14 * dt))
	if on_steep and st <= 0:
		p.x -= g.x / steep * 4 * dt; p.z -= g.y / steep * 4 * dt
	p = Level.collide(p, px, pz)
	var gy = Level.H(p.x, p.z)
	if live and Game.hit("space") and not air and not climbing and roll == null and st > 10:
		vy = 6.2; air = true; st -= 10
	if air:
		vy -= 18 * dt; p.y += vy * dt
		if p.y <= gy: p.y = gy; air = false; vy = 0; Sfx.play("step_run")
	else:
		p.y = gy
	position = p
	speed = 0.0 if roll != null else (sp if moving else 0.0)
	step_t -= dt * (speed / 2.2 if speed > 0 else 0.0)
	if step_t <= 0 and speed > 0 and not air:
		step_t = 1; Sfx.play("step_run" if running else "step", -6.0)
		if running: Game.make_noise(position, 7, true)
	if live and Game.hit("attack"):
		if weapon == "bow": Game.main.arrows.shoot(self)
		else: start_attack()
	tick_attack(dt)
	if hurt_t > 0: hurt_t -= dt
	rig.show_weapon(weapon)
	rig.animate({ "aim": aiming and weapon == "bow", "bow_carry": weapon == "bow", "aim_pitch": Game.cam.pitch - .15 if aiming else 0.0,
		"speed": speed, "crouch": crouch, "climb": climbing, "air": air, "block": block,
		"attack": { "kind": atk.kind, "p": atk.t / atk.dur } if atk != null else null,
		"roll": roll.t / .55 if roll != null else 0.0, "hit": hurt_t / .3 if hurt_t > 0 else 0.0 }, dt)
	place_rig()

func cycle_weapon() -> void:
	set_weapon("bow" if weapon == "sword" else "sword")

func set_weapon(w: String) -> void:
	if weapon == w: return
	weapon = w
	Sfx.play("ui")
	if w == "bow": Game.notify("Bow · %d arrows. Hold right-click to aim, click to shoot" % arrows, "good")
	else: Game.notify("Sword", "good")

func tick_attack(dt: float) -> void:
	if combo_t > 0: combo_t -= dt
	if atk_cd > 0: atk_cd -= dt
	if atk != null:
		atk.t += dt
		if not atk.hit and atk.t / atk.dur >= .42:
			atk.hit = true; resolve_strike(atk)
		if atk != null and atk.t >= atk.dur:
			combo_t = .5; atk_cd = .45 if atk.kind == 2 else .06; atk = null

func start_attack() -> void:
	if atk != null or roll != null or atk_cd > 0 or st < 8 or block: return
	var near: Actor = null; var nd = 3.2
	for g in Game.guards:
		if g.dead or not g.active: continue
		var d = flat_dist(g)
		if d < nd and absf(g.position.y - position.y) < 1.7: nd = d; near = g
	if near: yaw = atan2(near.position.x - position.x, near.position.z - position.z)
	var t = target_in_front(2.7)
	var k = 0
	if t and (t.stun > 0 or t.unaware_from_behind()):
		k = 3
	else:
		combo = (combo + 1) % 3 if combo_t > 0 else 0
		k = [1, 0, 2][combo]
	var dur = .75 if k == 3 else [.5, .44, .5][k]
	atk = { "kind": k, "t": 0.0, "dur": dur, "hit": false, "target": t if k == 3 else null }
	st -= 12 if k == 0 else 8
	Sfx.play("swing", -3.0)

func unaware_from_behind() -> bool:
	if kind != "guard" or dead or gtype == "boss": return false
	if state == "chase" or detect > .75: return false
	var p: Actor = Game.player
	var tx = p.position.x - position.x; var tz = p.position.z - position.z
	var d = maxf(sqrt(tx * tx + tz * tz), 0.001)
	var f = fwd()
	return f.x * tx / d + f.z * tz / d < -.15 or p.crouch or state == "sleep"

func target_in_front(reach_d: float) -> Actor:
	var f = fwd(); var best: Actor = null; var bd = 1e9
	for g in Game.guards:
		if g.dead or not g.active: continue
		var dx = g.position.x - position.x; var dz = g.position.z - position.z; var d = sqrt(dx * dx + dz * dz)
		if d > reach_d or absf(g.position.y - position.y) > 1.7: continue
		if (f.x * dx + f.z * dz) / maxf(d, .001) < .25 and d > .9: continue
		if d < bd: bd = d; best = g
	return best

func nearest_enemy(r: float) -> Actor:
	var best: Actor = null; var bd = r
	for g in Game.guards:
		if g.dead or not g.active: continue
		var d = flat_dist(g)
		if d < bd and (g.state == "chase" or atk != null): bd = d; best = g
	return best

func resolve_strike(a: Dictionary) -> void:
	var g: Actor = a.target if (a.kind == 3 and a.target and not a.target.dead) else target_in_front(2.9 if a.kind == 2 else 2.6)
	if g == null: return
	if a.kind == 3:
		g.kill("silent" if g.state != "chase" else "finisher"); Game.cam.shake = .25; return
	if g.unaware_from_behind():
		g.kill("silent"); return
	var gf = g.fwd()
	var facing = gf.x * (position.x - g.position.x) + gf.z * (position.z - g.position.z) > 0
	var block_chance = .5 if g.gtype == "boss" else .45 if g.gtype == "officer" else .26
	if g.state == "chase" and g.atk == null and g.stun <= 0 and facing and randf() < block_chance:
		Sfx.play("clang"); atk_cd = .35; st = maxf(0, st - 6); return
	var dmg = 2 if a.kind == 0 else 1
	g.hp -= dmg; g.hit_t = .3; Sfx.play("hit"); Game.cam.shake = .12
	if g.atk != null and (dmg > 1 or randf() < .5) and g.gtype != "boss":
		g.atk = null; g.rig.tint(0)
	g.alert(self)
	Game.make_noise(position, 14)
	if g.hp <= 0: g.kill("fight")

func damage(src: Actor, dmg: float) -> void:
	if dead or Game.mode != "play": return
	if kind != "player":
		hp -= dmg; hit_t = .3; Sfx.play("hit")
		if hp <= 0: kill("fight")
		return
	if roll != null and roll.t < .42: return
	var f = fwd(); var tx = src.position.x - position.x; var tz = src.position.z - position.z
	var d = maxf(sqrt(tx * tx + tz * tz), .001)
	var facing = (f.x * tx + f.z * tz) / d > .15
	if block and facing:
		if block_t < .24:
			src.stun = 1.1 if src.gtype == "boss" else 1.6; src.atk = null; src.rig.tint(0)
			Sfx.play("parry"); Game.slowmo = .5; Game.stats.parries += 1
			Game.add_izzat(15, "Perfect parry"); return
		if st >= 16:
			st -= 16; Sfx.play("clang"); Game.cam.shake = .08; return
		st = 0; dmg *= .6; Game.notify("Guard broken!", "bad")
	hp -= dmg; hurt_t = .3; Sfx.play("hurt"); Game.cam.shake = .3
	if Game.main: Game.main.hud.flash_hurt()
	if atk != null and randf() < .5: atk = null
	if hp <= 0:
		hp = 0; dead = true
		if Game.main: Game.main.player_died()

func kill(how: String) -> void:
	if dead: return
	dead = true; hp = 0; atk = null; rig.tint(0)
	if token: token = false; Game.attack_tokens -= 1
	if alert_icon: alert_icon.visible = false
	if kind == "guard":
		Sfx.play("kill", -2.0); Game.stats.kills += 1
		if rig.flame: rig.flame.visible = false
		match how:
			"silent": Game.stats.silent += 1; Game.add_izzat(60, "Silent takedown")
			"finisher": Game.add_izzat(40, "Finisher")
			"fight": Game.add_izzat(150 if gtype == "boss" else 25, (display_name + " defeated") if gtype == "boss" else "Enemy defeated")
		if Game.mission: Game.main.missions.guard_down(self, how)
	elif kind == "ally":
		if not extra: Game.add_izzat(-50, display_name + " has fallen")

# =====================================================================
#                               GUARDS
# =====================================================================
func setup_guard(d: Dictionary, i: int) -> Actor:
	gtype = d.get("type", "sword"); fac = d.get("fac", "adil")
	var look = Rig.look_guard(i, gtype, fac); look.torch = d.get("torch", false)
	var w0: Array = d.wps[0]
	setup("guard", look, w0[0], w0[1], d.get("yaw", 0.0))
	gid = d.get("id", 0); display_name = d.get("name", ""); torch = d.get("torch", false); tag = d.get("tag", "")
	for w in d.wps: wps.append(Vector3(w[0], Level.H(w[0], w[1]), w[1]))
	base_yaw = yaw
	hp = d.get("hp", 12 if gtype == "boss" else 5 if gtype == "officer" else 3); max_hp = hp
	state = d.get("state", "sleep" if d.get("sleep", false) else "chat" if d.has("chat") else "patrol")
	chat_with = d.get("chat", 0); vigilant = d.get("vigilant", false); no_bell = d.get("noBell", false)
	strafe = 1.0 if randf() < .5 else -1.0
	reach = 2.6 if gtype == "spear" else 2.5 if gtype == "boss" else 2.15
	if wps.size() > 1: yaw = atan2(wps[1].x - wps[0].x, wps[1].z - wps[0].z)
	alert_icon = Label3D.new(); alert_icon.text = "!"; alert_icon.font_size = 64; alert_icon.outline_size = 12
	alert_icon.billboard = BaseMaterial3D.BILLBOARD_ENABLED; alert_icon.no_depth_test = true; alert_icon.fixed_size = true; alert_icon.pixel_size = .0012
	alert_icon.position = Vector3(0, 2.55, 0); alert_icon.visible = false
	add_child(alert_icon)
	return self

func visibility_of(e: Actor) -> float:
	var L = Game.world.light_at(e.position + Vector3(0, 1, 0))
	return (.3 + .9 * L) * (.55 if e.crouch else 1.0) * (1.35 if e.running else 1.0) * (.85 if e.climbing else 1.0)

## -1 if it cannot see e, else 0 (very clear) .. 1 (barely)
func sees(e: Actor, vis: float) -> float:
	if e.dead: return -1
	var dx = e.position.x - position.x; var dz = e.position.z - position.z; var d = sqrt(dx * dx + dz * dz)
	if d < 1.5 and absf(e.position.y - position.y) < 2: return 0
	var rng = 17.0 * vis * (1.3 if vigilant else 1.0) * (1.35 if Game.alarm else 1.0)
	if state == "chat": rng *= .55
	if state == "sleep": rng = minf(rng, 2.5)
	if d > rng: return -1
	var f = fwd(); var c = (f.x * dx + f.z * dz) / d
	if c < (-.1 if d < 5 else .5): return -1
	var eye = position + Vector3(0, 1.7, 0)
	var tgt = e.position + Vector3(0, .8 if e.crouch else 1.45, 0)
	if not Level.los(eye, tgt): return -1
	return clampf(d / rng + (.35 if c < .5 else 0.0), 0, 1)

func alert(who: Actor) -> void:
	if dead: return
	if state != "chase": enter_chase(who)
	else: last_seen = who.position; lost_t = 0

func enter_chase(who: Actor) -> void:
	state = "chase"; detect = 1; target = who; lost_t = 0
	if Game.bell and not Game.alarm and not no_bell:
		bell_t = 2.4 if gtype == "officer" else 3.3; Sfx.play("spot"); Game.notify("Spotted! Stop him before the bell rings", "bad")
	else: Sfx.play("spot", -4.0)
	if Game.mission: Game.main.missions.spotted(self)
	for o in Game.guards:
		if o.dead or not o.active or o == self or o.state == "chase": continue
		if flat_dist(o) < 10:
			o.detect = maxf(o.detect, .7); o.last_seen = who.position
			if o.state != "search": o.state = "suspicious"
			o.sus_t = 0

func update_guard(dt: float, team0: Array, vis: Dictionary) -> void:
	if dead:
		rig.animate({ "dead": true }, dt); place_rig(); return
	if stun > 0: stun -= dt
	if hit_t > 0: hit_t -= dt
	if token_cd > 0: token_cd -= dt
	var best: Actor = null; var bs = 2.0
	for e in team0:
		if absf(e.position.x - position.x) > 40 or absf(e.position.z - position.z) > 40: continue
		var s = sees(e, vis[e])
		if s >= 0 and s < bs: bs = s; best = e
	if best:
		last_seen = best.position; lost_t = 0
		if state != "chase": target = best
		var gain = (1.8 * (1 - bs) + .3) * (1.5 if state == "search" else 1.0) * (.5 if state == "sleep" else 1.0)
		detect = minf(1, detect + dt * gain)
		if state == "sleep" and detect > .3: state = "suspicious"; sus_t = 0; Sfx.play("huh", -6.0)
	else:
		lost_t += dt
		if state in ["patrol", "chat"] or (state == "suspicious" and sus_t > 4): detect = maxf(0, detect - dt * .16)
	# finding bodies
	if state != "chase" and state != "sleep":
		for b in Game.guards:
			if not b.dead or b.found or not b.active: continue
			var bd = flat_dist(b)
			if bd > 13 or bd < .1: continue
			var f = fwd()
			if (f.x * (b.position.x - position.x) + f.z * (b.position.z - position.z)) / bd > .45 and Level.los(position + Vector3(0, 1.7, 0), b.position + Vector3(0, .3, 0)):
				b.found = true; vigilant = true; state = "search"; search_t = 10; last_seen = b.position; search_target = null; detect = maxf(detect, .6)
				Game.notify("A guard found a body!", "bad"); Sfx.play("huh")
	if detect >= 1 and state != "chase": enter_chase(target if target else Game.player)
	elif state in ["patrol", "chat"] and detect > .35: state = "suspicious"; sus_t = 0; Sfx.play("huh", -6.0)
	speed = 0
	var guard_pose = false
	if stun > 0:
		pass
	elif state in ["patrol", "chat", "sleep"]:
		if state == "sleep":
			pass
		elif wps.size() == 1:
			if move_to(wps[0].x, wps[0].z, 1.4, dt):
				if state == "chat":
					var o = _guard_by_gid(chat_with)
					if o: face_to(o.position.x, o.position.z, dt, 3)
					else: state = "patrol"
				else:
					yaw = lerp_angle(yaw, base_yaw + sin(Game.clock * .42 + ph) * 1.0, dt * 2)
		elif wait > 0:
			wait -= dt; yaw += sin(Game.clock * 1.2 + ph) * dt * .9
		else:
			var w = wps[wpi]
			if move_to(w.x, w.z, 1.6, dt): wpi = (wpi + 1) % wps.size(); wait = 1.3 + randf() * 1.8
	elif state == "suspicious":
		sus_t += dt
		if sus_t < 1.3: face_to(last_seen.x, last_seen.z, dt, 4)
		elif move_to(last_seen.x, last_seen.z, 1.6, dt): yaw += dt * 1.5
		if sus_t > 9 or (detect < .1 and sus_t > 2): state = "chat" if chat_with else "patrol"
	elif state == "search":
		search_t -= dt
		if search_target == null or move_to(search_target.x, search_target.y, 2.5, dt):
			search_target = Vector2(last_seen.x + randf_range(-6, 6), last_seen.z + randf_range(-6, 6))
		if search_t <= 0: state = "patrol"; detect = .25
	elif state == "chase":
		if Game.bell and not Game.alarm and not no_bell and bell_t > 0:
			bell_t -= dt
			if bell_t <= 0: Game.main.trigger_alarm()
		var t = target
		if t == null or t.dead:
			t = null; var bd = 1e9
			for e in team0:
				var dd = flat_dist(e)
				if dd < bd: bd = dd; t = e
			target = t
		if t == null:
			state = "search"; search_t = 6
		else:
			var d = flat_dist(t); var seen = lost_t == 0 or t != Game.player
			guard_pose = true
			if atk != null:
				face_to(t.position.x, t.position.z, dt, 5); guard_attack(t, dt)
			else:
				if atk_cd > 0: atk_cd -= dt
				var is_p = t == Game.player
				if is_p and not token and d < 4 and (Game.attack_tokens < 2 or gtype == "boss") and token_cd <= 0: token = true; Game.attack_tokens += 1
				if is_p and token and d > 6: token = false; Game.attack_tokens -= 1
				var can_attack = not is_p or token
				if can_attack and d < reach and atk_cd <= 0:
					atk = { "t": 0.0, "dur": 1.0 if gtype == "spear" else .8 if gtype == "boss" else .9, "hit": false }
					face_to(t.position.x, t.position.z, dt, 9)
				elif not can_attack and d < 5:
					var ang = atan2(position.x - t.position.x, position.z - t.position.z) + strafe * dt * .5
					move_to(t.position.x + sin(ang) * 3.4, t.position.z + cos(ang) * 3.4, 2.2, dt, false); face_to(t.position.x, t.position.z, dt, 8)
				elif d > (reach * .8 if can_attack else 3.4):
					var tp = t.position if seen else last_seen
					move_to(tp.x, tp.z, 5.3 if d > 6 else 3.5, dt)
				else:
					face_to(t.position.x, t.position.z, dt, 8)
			if lost_t > 6 and not relentless:
				state = "search"; search_t = 9; search_target = null; detect = .6
				if token: token = false; Game.attack_tokens -= 1
	var akind = 2 if gtype == "spear" else (0 if gid % 2 else 1)
	rig.animate({ "speed": speed, "attack": { "kind": akind, "p": atk.t / atk.dur } if atk != null else null,
		"hit": hit_t / .3 if hit_t > 0 else 0.0, "guard": guard_pose and atk == null, "torch": torch,
		"carry": "spear" if gtype == "spear" else "", "crouch": state == "sleep", "look_x": sin(Game.clock * 6) * .3 if stun > 0 else 0.0 }, dt)
	place_rig()
	if state == "sleep": rig.position.y = -.25
	# the ! over their head: yellow when suspicious, red when they have seen you
	if alert_icon:
		alert_icon.visible = state == "chase" or detect > .2
		alert_icon.modulate = Color(1, .25, .15) if state == "chase" else Color(1, .8, .3, clampf(detect * 1.4, .3, 1))

func _guard_by_gid(id: int) -> Actor:
	for g in Game.guards:
		if g.gid == id and not g.dead: return g
	return null

func guard_attack(t: Actor, dt: float) -> void:
	atk.t += dt
	var p: float = atk.t / atk.dur
	rig.tint(p / .6 * .55 if p < .6 else 0.0)
	if not atk.hit and p >= .62:
		atk.hit = true
		var d = flat_dist(t); var f = fwd()
		if d < reach + .35 and (f.x * (t.position.x - position.x) + f.z * (t.position.z - position.z)) / maxf(d, .001) > .3:
			var dmg = 34 if gtype == "boss" else 30 if gtype == "officer" else 25 if gtype == "spear" else 22
			if t == Game.player: t.damage(self, dmg)
			elif randf() < (.35 if t.hero else .55): t.damage(self, dmg * .7)
			else: Sfx.play("clang", -4.0)
	if atk.t >= atk.dur:
		atk = null; atk_cd = (.55 if gtype == "boss" else .8 if gtype == "officer" else 1.1) + randf() * .7; rig.tint(0)
		if token: token = false; Game.attack_tokens -= 1; token_cd = .8

# =====================================================================
#                               ALLIES
# =====================================================================
func update_ally(dt: float) -> void:
	if dead:
		rig.animate({ "dead": true }, dt); place_rig(); return
	if hit_t > 0: hit_t -= dt
	if atk_cd > 0: atk_cd -= dt
	speed = 0; running = false; climbing = false
	var p: Actor = Game.player
	var cine = Game.mode == "cutscene" or Game.mode == "talk"
	var m = "idle" if cine else (Game.squad_mode if squad else mode)
	var t: Actor = target if target and not target.dead else null
	if not cine and (t == null or randf() < dt):
		var rng = 220.0 if m == "assault" else 14.0
		t = null; var bd = rng
		for g in Game.guards:
			if g.dead or not g.active: continue
			if m != "assault" and g.state != "chase": continue
			var d = flat_dist(g)
			if d < bd: bd = d; t = g
		target = t
	if t and not cine and (m != "hold" or flat_dist(t) < 6):
		var d = flat_dist(t)
		if atk != null:
			atk.t += dt; face_to(t.position.x, t.position.z, dt, 8)
			if not atk.hit and atk.t / atk.dur > .45:
				atk.hit = true
				if d < 2.6:
					if t.state != "chase" and t.stun <= 0 and t.gtype != "boss":
						t.kill("ally")
						if squad: Game.add_izzat(10, display_name + " takes him down")
					elif randf() < (.9 if t.stun > 0 else .6 if hero else .2 if t.gtype == "boss" else .42):
						t.hp -= 2 if hero else 1; t.hit_t = .3; Sfx.play("hit", -5.0); t.alert(self)
						if t.hp <= 0: t.kill("ally")
					else: Sfx.play("clang", -6.0)
			if atk.t >= atk.dur: atk = null; atk_cd = (.6 if hero else 1.0) + randf() * .9
		elif d > 1.9:
			move_to(t.position.x, t.position.z, 6.6 if d > 5 else 4.0, dt); running = d > 5
		elif atk_cd <= 0:
			atk = { "kind": randi() % 3, "t": 0.0, "dur": .55, "hit": false }
		else: face_to(t.position.x, t.position.z, dt, 8)
		crouch = false
	elif m == "hold":
		if hold_pos == null: hold_pos = position
		move_to(hold_pos.x, hold_pos.z, 2.3, dt); crouch = true
	elif m == "follow":
		var s = sin(p.yaw); var c = cos(p.yaw)
		var tx = p.position.x + c * slot.x + s * slot.y; var tz = p.position.z - s * slot.x + c * slot.y
		var d = Vector2(tx - position.x, tz - position.z).length()
		crouch = p.crouch
		if d > 45:
			position = Vector3(tx, Level.H(tx, tz), tz)
		elif d > .6:
			var sp = 7.4 if d > 7 else ((3.0 if p.crouch else 5.2) if d > 3 else (2.3 if p.crouch else maxf(2.0, p.speed)))
			move_to(tx, tz, sp, dt); running = sp > 6
		else: yaw = lerp_angle(yaw, p.yaw, dt * 3)
	elif m == "assault" and rally != null:
		move_to(rally.x, rally.z, 5, dt)
	rig.animate({ "speed": speed, "crouch": crouch, "attack": { "kind": atk.kind, "p": atk.t / atk.dur } if atk != null else null,
		"hit": hit_t / .3 if hit_t > 0 else 0.0, "guard": t != null and atk == null and not cine, "carry": "" if rig.shield else "spear" }, dt)
	place_rig()

# =====================================================================
#                               VILLAGERS
# =====================================================================
var home = Vector2.ZERO
var wander_t = 0.0
var wander_goal = null
var villager = false
func update_npc(dt: float) -> void:
	speed = 0
	if villager and Game.mode == "play":
		wander_t -= dt
		if wander_t <= 0:
			wander_t = 4 + randf() * 8
			wander_goal = Vector2(home.x + randf_range(-5, 5), home.y + randf_range(-5, 5)) if randf() < .6 else null
		if wander_goal != null:
			if move_to(wander_goal.x, wander_goal.y, 1.2, dt): wander_goal = null
	rig.animate({ "speed": speed }, dt)
	place_rig()
