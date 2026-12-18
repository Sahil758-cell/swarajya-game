extends Node
## Sound effects: a small pool of players so sounds can overlap.
var _streams = {}
var _pool: Array[AudioStreamPlayer] = []
var _i = 0
var muted = false

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	for i in 12:
		var p = AudioStreamPlayer.new(); add_child(p); _pool.append(p)

func play(name: String, vol_db := 0.0, pitch := 1.0) -> void:
	if muted: return
	if not _streams.has(name):
		var path = "res://audio/%s.wav" % name
		if not ResourceLoader.exists(path): return
		_streams[name] = load(path)
	var p = _pool[_i]; _i = (_i + 1) % _pool.size()
	p.stream = _streams[name]; p.volume_db = vol_db; p.pitch_scale = pitch * randf_range(.95, 1.05); p.play()
