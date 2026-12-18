class_name Arrows
extends Node3D
## Bow: aiming ray with a little aim assist, arrows that fly in an arc, stick in the ground
## or in bodies, and can be picked up again for a few minutes.

const SPEED := 70.0
const GRAVITY := 3.0
const STAY := 180.0
var list: Array = []          # {node, vel, stuck, on, fire}
var _arrow_mesh: Mesh
var _mat: StandardMaterial3D
var _picked = 0
var _pick_t = 0.0

func _ready() -> void:
	var sh = CylinderMesh.new(); sh.top_radius = .012; sh.bottom_radius = .012; sh.height = .8; sh.radial_segments = 4
	_arrow_mesh = sh
	_mat = StandardMaterial3D.new(); _mat.albedo_color = Color(.85, .78, .62)

func _make_arrow() -> Node3D:
	var n = Node3D.new()
	var m = MeshInstance3D.new(); m.mesh = _arrow_mesh; m.material_override = _mat; m.rotation.x = PI / 2; n.add_child(m)
	var tip = MeshInstance3D.new(); var c = CylinderMesh.new(); c.top_radius = 0; c.bottom_radius = .025; c.height = .08; c.radial_segments = 4
	tip.mesh = c; tip.position.z = .43; tip.rotation.x = PI / 2
	var tm = StandardMaterial3D.new(); tm.albedo_color = Color(.4, .4, .42); tip.material_override = tm; n.add_child(tip)
	return n

## where the crosshair points: ground, obstacles, and the enemy nearest the crosshair
func aim_ray(max_d: float) -> Dictionary:
	var cam: Camera3D = Game.cam
	var ro = cam.global_position
	var rd = -cam.global_transform.basis.z
	var skip = ro.distance_to(Game.player.position) + .5
	var free = max_d; var blocked = false; var last_s = skip
	var s = skip
	while s < max_d:
		var q = ro + rd * s
		if q.y < Level.H(q.x, q.z):
			free = s; break
		if s - last_s > 2.5:
			if not Level.los(ro + rd * last_s, q):
				free = s; blocked = true; break
			last_s = s
		s += .4 if s < 40 else .8
	var best = null; var bs = 1e9
	for g in Game.guards:
		if g.dead or not g.active: continue
		var h = 2.05
		var c = g.position - ro
		var along = c.x * rd.x + (c.y + h * .6) * rd.y + c.z * rd.z
		if along < skip or along > free + 1.5: continue
		var r = ro + rd * along
		var lat = Vector2(r.x - g.position.x, r.z - g.position.z).length()
		var vert = maxf(0, maxf(g.position.y + .1 - r.y, r.y - (g.position.y + h)))
		var miss = Vector2(maxf(0, lat - .45), vert).length()
		var allow = maxf(.6, along * .04)
		if miss > allow: continue
		var score = miss / allow + along * .001
		if score < bs:
			bs = score
			best = { "g": g, "along": along, "head": miss == 0 and r.y > g.position.y + 1.55, "y": clampf(r.y, g.position.y + .3, g.position.y + h - .1) }
	if best != null:
		var g: Actor = best.g
		var pt = Vector3(g.position.x, best.y, g.position.z)
		if Level.los(ro, pt):
			return { "point": pt, "guard": g, "head": best.head, "d": best.along, "blocked": false }
	return { "point": ro + rd * free, "guard": null, "head": false, "d": free, "blocked": blocked }

func shoot(p: Actor) -> void:
	if p.arrows <= 0:
		Game.notify("No arrows left. Find a bundle or rest at home"); return
	if p.bow_cd > 0 or p.roll != null: return
	p.bow_cd = .7; p.arrows -= 1
	var info = aim_ray(140.0)
	var aim: Vector3 = info.point
	var cam: Camera3D = Game.cam
	var cd = -cam.global_transform.basis.z
	var start = cam.global_position + cd * (cam.global_position.distance_to(p.position) + .3)
	start.y = maxf(start.y, Level.H(start.x, start.z) + .8)
	var dist = start.distance_to(aim); var T = maxf(.05, dist / SPEED)
	var vel = Vector3((aim.x - start.x) / T, (aim.y - start.y) / T + .5 * GRAVITY * T, (aim.z - start.z) / T)
	var n = _make_arrow(); add_child(n); n.position = start
	list.append({ "node": n, "vel": vel, "stuck": 0.0, "on": null })
	p.yaw = atan2(aim.x - start.x, aim.z - start.z)
	Sfx.play("bow")

func _hit_test(a: Vector3, b: Vector3) -> Variant:
	for g in Game.guards:
		if g.dead or not g.active: continue
		var seg = b - a; var l2 = seg.length_squared()
		var t = clampf((g.position - a).dot(seg) / l2, 0, 1) if l2 > 0 else 0.0
		var q = a + seg * t
		if Vector2(q.x - g.position.x, q.z - g.position.z).length_squared() < .3 and q.y > g.position.y and q.y < g.position.y + 2.05:
			return [g, q.y > g.position.y + 1.55]
	return null

func _process(dt: float) -> void:
	var p: Actor = Game.player
	if _pick_t > 0:
		_pick_t -= dt
		if _pick_t <= 0 and _picked > 0:
			Game.notify("Picked up %d arrow%s · %d in quiver" % [_picked, "s" if _picked > 1 else "", p.arrows], "good"); Sfx.play("ui"); _picked = 0
	var i = list.size() - 1
	while i >= 0:
		var a: Dictionary = list[i]
		var n: Node3D = a.node
		if a.stuck > 0:
			a.stuck -= dt
			var host = a.on
			if p and not p.dead and (host == null or host.dead):
				var wp = n.global_position
				if absf(wp.x - p.position.x) < 1.6 and absf(wp.z - p.position.z) < 1.6 and absf(wp.y - p.position.y - .6) < 2.2 and p.arrows < 40:
					p.arrows += 1; _picked += 1; _pick_t = .6; a.stuck = 0
			if a.stuck <= 0:
				n.queue_free(); list.remove_at(i)
			i -= 1; continue
		var prev = n.position
		a.vel.y -= GRAVITY * dt
		var nxt: Vector3 = prev + a.vel * dt
		var h = _hit_test(prev, nxt)
		if h != null:
			var g: Actor = h[0]
			_arrow_hit(g, h[1])
			# stays in the body until you take it back
			var gt = g.global_transform
			n.reparent(g, true)
			a.on = g; a.stuck = STAY
			i -= 1; continue
		var gy = Level.H(nxt.x, nxt.z)
		if nxt.y < gy or not Level.los(prev, nxt):
			if nxt.y < gy: nxt.y = gy + .05
			elif nxt.y > gy + 2.2:
				nxt = Vector3(prev.x, Level.H(prev.x, prev.z) + .15, prev.z)
			n.position = nxt
			a.stuck = STAY; Sfx.play("thud", -6.0)
			Game.make_noise(nxt, 4, true)
			i -= 1; continue
		n.position = nxt
		if a.vel.length() > .1: n.look_at(nxt + a.vel, Vector3.UP); n.rotate_object_local(Vector3.UP, PI)
		if n.position.distance_to(p.position) > 260: n.queue_free(); list.remove_at(i)
		i -= 1

func _arrow_hit(g: Actor, head: bool) -> void:
	if g.unaware_from_behind() or (g.state != "chase" and g.detect < .75 and g.gtype != "boss"):
		g.kill("silent")
		if head: Game.add_izzat(20, "Headshot")
		return
	var dmg = (4 if g.gtype == "boss" else 99) if head else 2
	g.hp -= dmg; g.hit_t = .3; Sfx.play("hit")
	g.alert(Game.player)
	if g.hp <= 0:
		g.kill("fight")
		if head: Game.add_izzat(20, "Headshot")
