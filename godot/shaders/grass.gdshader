shader_type spatial;
// Grass blades and wild flowers that sway in the wind. Each instance carries its own colour.
render_mode cull_disabled, diffuse_lambert, specular_disabled;
uniform float wind = 1.0;
uniform vec3 base_dark : source_color = vec3(0.08, 0.13, 0.03);
varying float h;
void vertex() {
	h = UV.y;
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float t = TIME * 1.7;
	float sway = sin(t + wp.x * 0.35 + wp.z * 0.21) * 0.6 + sin(t * 2.3 + wp.x * 1.3) * 0.25;
	VERTEX.x += sway * 0.16 * wind * h * h;
	VERTEX.z += cos(t * 0.9 + wp.z * 0.4) * 0.08 * wind * h * h;
	// face the sky a little more: makes lighting on blades softer
	NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), 0.65));
}
void fragment() {
	vec3 tip = COLOR.rgb;
	ALBEDO = mix(base_dark, tip, smoothstep(0.0, 1.0, h));
	BACKLIGHT = vec3(0.25) * tip;
}
