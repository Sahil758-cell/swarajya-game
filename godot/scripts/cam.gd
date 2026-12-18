class_name CamRig
extends Camera3D
## Third-person camera: follows the player, tilts with the mouse, moves in for aiming,
## and slides closer instead of going through walls and hills.

var yaw = PI
var pitch = .32
var dist = 5.2
var shake = 0.0
var cine = false   # cutscenes and conversations drive the camera themselves

func pitch_range() -> Vector2:
	var p: Actor = Game.player
	return Vector2(-1.35, 1.35) if p and p.aiming else Vector2(-.35, 1.2)

func look(delta: Vector2) -> void:
	var p: Actor = Game.player
	var k = .45 if p and p.aiming else 1.0
	yaw -= delta.x * .0028 * k
	var pr = pitch_range()
	pitch = clampf(pitch + delta.y * .0021 * k, pr.x, pr.y)

func follow(dt: float) -> void:
	if cine: return
	var p: Actor = Game.player
	if p == null: return
	var aim = p.aiming
	if not aim:
		var pr = pitch_range()
		if pitch < pr.x or pitch > pr.y: pitch = lerpf(pitch, clampf(pitch, pr.x, pr.y), 1.0 - exp(-8 * dt))
	var want = 2.4 if aim else (6.5 if Game.mode == "play" and p.running else dist)
	var target = p.position + Vector3(0, 1.75 if not p.crouch else 1.25, 0)
	var side = Vector3(-cos(yaw), 0, sin(yaw)) * (.85 if aim else .35)
	var fwd = Vector3(sin(yaw), 0, cos(yaw))
	var d = want
	var pos = Vector3.ZERO
	while d > 1.0:
		pos = target + side - fwd * cos(pitch) * d + Vector3(0, sin(pitch) * d, 0)
		pos.y = maxf(pos.y, Level.H(pos.x, pos.z) + .6)
		if Level.los(target + side * .5, pos): break
		d -= .5
	var k = 1.0 - exp(-(18.0 if aim else 10.0) * dt)
	position = position.lerp(pos, k)
	if shake > 0:
		shake = maxf(0, shake - dt)
		position += Vector3(randf_range(-1, 1), randf_range(-1, 1), randf_range(-1, 1)) * shake * .25
	fov = lerpf(fov, 46.0 if aim else 62.0, 1.0 - exp(-10 * dt))
	if aim:
		var cp = cos(pitch)
		look_at(position + Vector3(sin(yaw) * cp, -sin(pitch), cos(yaw) * cp) * 50.0)
	else:
		look_at(target + side)
