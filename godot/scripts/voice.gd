extends Node
## Marathi voice acting (Sarvam Bulbul). Lines are looked up by their English text.
var index = {}
var player: AudioStreamPlayer
var on = true

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	player = AudioStreamPlayer.new(); player.volume_db = 1.5; add_child(player)
	var f = FileAccess.open("res://voice/index.json", FileAccess.READ)
	if f: index = JSON.parse_string(f.get_as_text())

func _find(who: String, text: String) -> Variant:
	if not index.has(text): return null
	var d: Dictionary = index[text]
	if d.has(who): return d[who]
	for k in d: return d[k]
	return null

func duration(who: String, text: String) -> float:
	var e = _find(who, text)
	return e[1] if e != null else 0.0

func speak(who: String, text: String) -> float:
	stop()
	if not on or text == "": return 0.0
	var e = _find(who, text)
	if e == null: return 0.0
	player.stream = load("res://voice/" + str(e[0]))
	player.play()
	return e[1]

func stop() -> void:
	if player.playing: player.stop()

func set_paused(p: bool) -> void:
	player.stream_paused = p
