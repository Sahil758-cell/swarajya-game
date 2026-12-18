shader_type spatial;
// Ground of the Sahyadri: the painted biome colours from the map, with grass, soil
// and rock detail layered on top so it doesn't look flat up close.
render_mode diffuse_lambert, specular_schlick_ggx;
uniform sampler2D noise_big : repeat_enable, filter_linear_mipmap;
uniform sampler2D noise_fine : repeat_enable, filter_linear_mipmap;
uniform float detail_strength = 1.0;
varying vec3 wpos;
varying vec3 wnorm;
varying vec4 vcol;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	vcol = COLOR;
}

float tri(sampler2D t, vec3 p, vec3 n, float s) {
	vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
	return texture(t, p.zy * s).r * w.x + texture(t, p.xz * s).r * w.y + texture(t, p.xy * s).r * w.z;
}

void fragment() {
	vec3 base = vcol.rgb;
	float slope = 1.0 - clamp(wnorm.y, 0.0, 1.0);
	float dist = length(wpos - CAMERA_POSITION_WORLD);
	float near_k = 1.0 - smoothstep(60.0, 220.0, dist);
	float n1 = texture(noise_big, wpos.xz * 0.012).r;
	float n2 = texture(noise_big, wpos.xz * 0.06).r;
	float n3 = texture(noise_fine, wpos.xz * 0.45).r;
	float n4 = texture(noise_fine, wpos.xz * 2.3).r;
	// big soft patches of lush and dry grass
	vec3 col = base * mix(0.78, 1.22, n1);
	col = mix(col, col * vec3(1.22, 1.08, 0.72), smoothstep(0.58, 0.8, n2) * 0.55 * (1.0 - slope));
	// fine grain: clumps of grass and soil
	col *= mix(1.0, mix(0.72, 1.18, n3) * mix(0.85, 1.12, n4), near_k * detail_strength);
	// rock layer on steep ground, with cracks
	float r1 = tri(noise_fine, wpos, wnorm, 0.18);
	float r2 = tri(noise_fine, wpos, wnorm, 0.9);
	vec3 rock = vec3(0.40, 0.385, 0.36) * mix(0.62, 1.25, r1) * mix(0.8, 1.15, r2);
	float rw = smoothstep(0.42, 0.62, slope + (n2 - 0.5) * 0.3);
	col = mix(col, rock, rw);
	ALBEDO = col;
	ROUGHNESS = mix(0.95, 0.82, rw);
	SPECULAR = 0.2;
}
