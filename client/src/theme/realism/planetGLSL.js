// Nova Prime's surface, shared by the intro (three.js) and the background sky (plain WebGL).
// Everything is procedural (no image files): domain-warped continents, oceans with a sun glint,
// moving clouds, a soft day/night terminator, gold city lights and faint aurora on the night side,
// and an atmosphere rim that turns from glacier blue on the day side to twilight peach at dusk.
// The colours are the NOVA tokens (void, deep, glacier, aurora green, violet, peach, gold, starlight),
// used muted and lit physically so the planet reads as a real world, not an illustration.

export const NOISE_GLSL = /* glsl */`
float nbHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nbNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(nbHash(i), nbHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(nbHash(i + vec3(0.0, 1.0, 0.0)), nbHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(nbHash(i + vec3(0.0, 0.0, 1.0)), nbHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(nbHash(i + vec3(0.0, 1.0, 1.0)), nbHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float nbFbm(vec3 p) {
  float a = 0.5; float s = 0.0;
  for (int i = 0; i < 6; i++) { s += a * nbNoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s;
}
`;

// dir: point on the unit sphere in the planet's own (rotating) space, used for the terrain.
// n, sun, view: normal, direction to the sun and direction to the camera, all in the same space.
export const PLANET_GLSL = /* glsl */`
vec3 novaPlanet(vec3 dir, vec3 n, vec3 sun, vec3 view, float time) {
  vec3 q = dir * 2.1;
  float warp = nbFbm(q * 1.4);
  float h = nbFbm(q + warp * 1.5);
  float land = smoothstep(0.515, 0.545, h);
  float lat = abs(dir.y);
  float ice = smoothstep(0.80, 0.92, lat + (nbFbm(dir * 7.0) - 0.5) * 0.18);
  float detail = nbFbm(dir * 16.0);

  vec3 deepOcean = vec3(0.020, 0.045, 0.140);
  vec3 shelf = vec3(0.045, 0.200, 0.330);
  vec3 ocean = mix(deepOcean, shelf, smoothstep(0.43, 0.515, h));
  vec3 lowland = mix(vec3(0.115, 0.215, 0.165), vec3(0.165, 0.330, 0.250), detail);
  vec3 highland = mix(vec3(0.330, 0.270, 0.330), vec3(0.540, 0.410, 0.340), detail);
  vec3 ground = mix(lowland, highland, smoothstep(0.55, 0.70, h));
  vec3 albedo = mix(ocean, ground, land);
  albedo = mix(albedo, vec3(0.82, 0.87, 0.94), ice);

  vec3 cq = dir * 2.6 + vec3(time * 0.012, 0.0, time * 0.004);
  float c = nbFbm(cq + nbFbm(cq * 2.2) * 0.9);
  float clouds = smoothstep(0.50, 0.74, c) * (1.0 - ice * 0.4);

  float ndl = dot(n, sun);
  float diffuse = max(ndl, 0.0);
  float day = smoothstep(-0.06, 0.22, ndl);
  vec3 sunlight = vec3(1.0, 0.96, 0.90);
  vec3 col = albedo * diffuse * sunlight * 1.35;

  vec3 halfway = normalize(sun + view);
  float glint = pow(max(dot(n, halfway), 0.0), 70.0) * (1.0 - land) * (1.0 - clouds) * (1.0 - ice);
  col += vec3(1.0, 0.86, 0.72) * glint * day * 0.8;

  col = mix(col, vec3(0.93, 0.95, 1.0) * (diffuse * 1.15 + 0.015), clouds * 0.92);

  float dusk = exp(-pow(ndl * 6.0, 2.0));
  col += vec3(1.0, 0.56, 0.46) * dusk * 0.10 * (0.4 + clouds);

  float night = 1.0 - smoothstep(-0.14, 0.04, ndl);
  float cities = smoothstep(0.60, 0.80, nbFbm(dir * 34.0)) * land * (1.0 - ice) * smoothstep(0.53, 0.60, h);
  col += vec3(0.95, 0.74, 0.40) * cities * night * (1.0 - clouds * 0.85) * 0.85;
  float oval = exp(-pow((lat - 0.85) * 20.0, 2.0)) * (0.55 + 0.45 * nbFbm(dir * 8.0 + vec3(time * 0.05)));
  col += vec3(0.30, 0.92, 0.66) * oval * night * 0.28;

  float facing = max(dot(n, view), 0.0);
  float rim = pow(1.0 - facing, 3.2);
  vec3 scatter = mix(vec3(0.98, 0.58, 0.50), vec3(0.38, 0.72, 1.0), smoothstep(-0.05, 0.45, ndl));
  col += scatter * rim * smoothstep(-0.2, 0.4, ndl) * 0.55;
  col += vec3(0.20, 0.36, 0.62) * 0.05 * day;
  return col;
}
`;

// The glow of the atmosphere just outside the planet's edge (drawn on a slightly larger sphere).
export const ATMOSPHERE_GLSL = /* glsl */`
vec4 novaAtmosphere(vec3 n, vec3 sun, vec3 view) {
  float edge = 1.0 - abs(dot(n, view));
  float glow = pow(edge, 3.0) * 0.7;
  float lit = smoothstep(-0.35, 0.45, dot(n, sun));
  vec3 colour = mix(vec3(0.98, 0.56, 0.52), vec3(0.42, 0.74, 1.0), smoothstep(0.0, 0.5, dot(n, sun)));
  return vec4(colour * glow * lit * 1.6, glow * lit);
}
`;

// A thin ring of dust and ice: fine radial bands, gaps, and the planet's shadow across it.
export const RING_GLSL = /* glsl */`
vec4 novaRing(float r, vec3 worldPos, vec3 planetCentre, float planetRadius, vec3 sun, float facingSun) {
  float bands = nbFbm(vec3(r * 22.0, 0.0, 0.0)) * 0.55 + nbFbm(vec3(r * 90.0, 3.0, 0.0)) * 0.3 + nbFbm(vec3(r * 260.0, 7.0, 0.0)) * 0.15;
  float gap = smoothstep(0.02, 0.05, abs(r - 0.42)) * smoothstep(0.01, 0.025, abs(r - 0.71));
  float edges = smoothstep(0.0, 0.08, r) * smoothstep(1.0, 0.86, r);
  float density = mix(0.25, 1.0, smoothstep(0.3, 0.7, bands)) * gap * edges * smoothstep(0.0, 0.35, r + 0.1);
  vec3 toCentre = planetCentre - worldPos;
  float along = dot(toCentre, sun);
  float closest = length(toCentre - sun * along);
  float shadow = (along > 0.0 && closest < planetRadius) ? 0.12 : 1.0;
  vec3 colour = mix(vec3(0.80, 0.74, 0.70), vec3(0.96, 0.80, 0.64), bands) * (0.35 + 0.65 * facingSun) * shadow;
  return vec4(colour, density * 0.42);
}
`;
