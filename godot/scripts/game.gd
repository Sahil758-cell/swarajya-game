extends Node
## Shared game state, ranks, Izzat and saving.

signal izzat_changed(amount: int, why: String)
signal toast(text: String, kind: String)
signal subtitle(who: String, text: String, dur: float)
signal chapter(kind: String, title: String, line: String)

const RANKS := ["Mavala", "Naik", "Havaldar", "Jumledar", "Subhedar", "Hazari", "Panch-Hazari", "Sarnobat", "Sarsenapati"]
const SAVE_PATH := "user://swarajya_save.json"

var mode = "menu"          # menu, play, talk, cutscene, dead, end
var paused = false
var tod = 20.5             # time of day in hours
var izzat = 0
var progress = { "done": 0, "izzat": 0, "outposts": [], "horse": false, "tod": 20.5 }
var stats = { "kills": 0, "silent": 0, "parries": 0 }

# live world references (set by main)
var player: Actor
var guards: Array[Actor] = []
var allies: Array[Actor] = []
var npcs: Array[Actor] = []
var noises: Array = []      # {pos: Vector3, r: float, soft: bool, distract: bool}
var cam                     # CamRig
var world                   # World node
var main                    # Main node
var mission = null          # Missions current state
var bell = false
var alarm = false
var attack_tokens = 0
var slowmo = 1.0
var squad_mode = "follow"
var touch_mode = false
var keys = {}              # held this frame
var pressed = {}           # went down this frame
var look_delta = Vector2.ZERO
var dt = 0.016
var clock = 0.0

func key(k: String) -> bool:
	return keys.get(k, false)

func hit(k: String) -> bool:
	return pressed.get(k, false)

func add_izzat(n: int, why: String) -> void:
	izzat = maxi(0, izzat + n)
	izzat_changed.emit(n, why)

func say(who: String, text: String, dur := 4.0) -> void:
	subtitle.emit(who, text, dur)

func notify(text: String, kind := "") -> void:
	toast.emit(text, kind)

func rank_name() -> String:
	return RANKS[mini(progress.done, RANKS.size() - 1)]

func save_progress() -> void:
	progress.izzat = izzat; progress.tod = tod
	var f = FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f: f.store_string(JSON.stringify(progress))

func load_progress() -> bool:
	if not FileAccess.file_exists(SAVE_PATH): return false
	var d = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if typeof(d) != TYPE_DICTIONARY: return false
	for k in d: progress[k] = d[k]
	progress.done = int(progress.done)
	izzat = int(progress.get("izzat", 0)); tod = float(progress.get("tod", 20.5))
	return true

func has_save() -> bool:
	return FileAccess.file_exists(SAVE_PATH)

func reset_progress() -> void:
	progress = { "done": 0, "izzat": 0, "outposts": [], "horse": false, "tod": 20.5 }
	izzat = 0; tod = 20.5
	if FileAccess.file_exists(SAVE_PATH): DirAccess.remove_absolute(SAVE_PATH)

func make_noise(pos: Vector3, r: float, soft := false, distract := false) -> void:
	noises.append({ "pos": pos, "r": r, "soft": soft, "distract": distract, "told": false })
