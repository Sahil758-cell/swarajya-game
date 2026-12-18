extends Node3D
var t = randf() * 10.0
func _process(dt: float) -> void:
	t += dt
	var f = 1.0 + sin(t * 19.0) * .12 + sin(t * 7.3) * .06
	var fl = get_node_or_null("flame")
	if fl: fl.scale = Vector3(1.0 / f, f, 1.0)
