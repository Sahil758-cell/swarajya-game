shader_type sky;
// Day and night sky with drifting clouds, sun glow, dusk colours and stars.
uniform float day = 1.0;
uniform float dusk = 0.0;
uniform vec3 top_day : source_color = vec3(0.16, 0.36, 0.72);
uniform vec3 hor_day : source_color = vec3(0.62, 0.74, 0.88);
uniform vec3 top_night : source_color = vec3(0.01, 0.016, 0.05);
uniform vec3 hor_night : source_color = vec3(0.05, 0.07, 0.17);
uniform vec3 dusk_col : source_color = vec3(0.98, 0.5, 0.25);
uniform vec3 sun_dir = vec3(0.0, 1.0, 0.0);
uniform vec3 moon_dir = vec3(0.0, 1.0, 0.0);
uniform sampler2D clouds : repeat_enable, filter_linear_mipmap;
uniform float cover = 0.48;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void sky() {
	vec3 d = normalize(EYEDIR);
	float h = clamp(d.y, 0.0, 1.0);
	vec3 col = mix(mix(hor_night, top_night, pow(h, 0.5)), mix(hor_day, top_day, pow(h, 0.5)), day);
	float sa = max(dot(normalize(d.xz + 1e-4), normalize(sun_dir.xz + 1e-4)), 0.0);
	col += dusk_col * dusk * pow(1.0 - h, 3.0) * (0.25 + 0.9 * pow(sa, 3.0));
	float s = max(dot(d, sun_dir), 0.0);
	col += vec3(1.0, 0.86, 0.62) * pow(s, 1200.0) * 8.0 * step(-0.04, sun_dir.y);
	col += vec3(1.0, 0.7, 0.45) * pow(s, 12.0) * 0.35 * max(day, dusk);
	float m = max(dot(d, moon_dir), 0.0);
	col += vec3(0.85, 0.9, 1.0) * smoothstep(0.9993, 0.9996, m) * (1.0 - day) * 1.5 + vec3(0.06, 0.08, 0.14) * pow(m, 14.0) * (1.0 - day);
	if (d.y > 0.0) {
		// stars
		vec2 sp = d.xz / (d.y + 0.3) * 160.0;
		float st = step(0.9965, hash(floor(sp))) * (1.0 - day) * smoothstep(0.0, 0.3, d.y);
		col += vec3(st) * 0.8;
		// clouds on a far plane
		vec2 uv = d.xz / (d.y + 0.12) * 0.22 + vec2(TIME * 0.004, TIME * 0.002);
		float c = texture(clouds, uv).r * 0.65 + texture(clouds, uv * 2.7 + 0.3).r * 0.35;
		float a = smoothstep(cover, cover + 0.25, c) * smoothstep(0.0, 0.15, d.y);
		vec3 lit = mix(vec3(0.16, 0.18, 0.28), vec3(1.0), day);
		lit = mix(lit, vec3(1.0, 0.62, 0.45), dusk * 0.6);
		vec3 shade = lit * mix(0.62, 1.05, smoothstep(cover, cover + 0.5, c));
		shade += vec3(1.0, 0.8, 0.6) * pow(s, 6.0) * 0.4 * day;
		col = mix(col, shade, a * 0.92);
	}
	COLOR = col;
}
