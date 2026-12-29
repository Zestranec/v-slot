export const flameVertex = /* glsl */ `
  attribute vec2 aStream;
  varying vec2 vStream;
  void main() {
    vStream = aStream;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  }`;

// Cross sections of hot turbulent gas. Sample a moving density field at
// multiple depths, integrating luminous gas and cooler absorbing layers.
// The copied framebuffer and this custom shader both use display colours.
export const flameFragment = /* glsl */ `
  uniform highp sampler3D uNoise;
  uniform sampler2D uScene;
  uniform vec4 uBox;
  uniform float uTime, uFlight, uPixels, uPower, uBend, uLinger;
  uniform vec2 uBounds;
  varying vec2 vStream;

  float gas(vec3 p) { return texture(uNoise, p).r - .5; }
  vec3 temperature(float h) {
    vec3 coal = mix(vec3(.32,.021,.009), vec3(.99,.16,.012), smoothstep(.01,.34,h));
    vec3 amber = mix(vec3(1.,.34,.016), vec3(1.,.83,.24), smoothstep(.42,.77,h));
    return mix(mix(coal, amber, smoothstep(.26,.5,h)), vec3(1.,.99,.86), smoothstep(.7,1.04,h));
  }

  void main() {
    float x = vStream.x, y = vStream.y;
    float age = uTime / uFlight;
    float side = 1. - smoothstep(.67, .995, abs(y));
    if (side < .001) discard;

    // Shear makes the hot centre move faster than the cooler edges.
    float flow = 1.37 * x - age * 1.12;
    vec3 p = vec3(flow + .12 * y * y, y * (.27 + .42 * x), .37 * uTime);
    float eddy = gas(p * .83 + vec3(.0,.6,.21));
    float roll = gas(p * 1.39 + vec3(.6,.0,.76));
    p.xy += vec2(roll * .07, eddy * .21);
    float wrinkle = gas(p * vec3(2.4, 3.3, 1.7) + .37);
    // A round, disintegrating front. Cool and fray the trailing edge once
    // the jaw closes, without a hard seam on the inside of the mouth.
    float cap = .41 * pow(abs(y), 1.55) + .29 * max(0., roll + .69 * wrinkle);
    float attack = smoothstep(0., .09 + .13 * x, uBounds.y - x - cap * smoothstep(.0,.45,uBounds.y));
    float tail = smoothstep(.0, .073, x - uBounds.x - .58 * cap * smoothstep(.0,.22,uBounds.x));
    float envelope = attack * tail * (1. - smoothstep(.79, 1.25, x));
    float radial = y + (.12 + .44 * x) * eddy + .09 * roll + .055 * wrinkle;
    // Refraction travels up in screen space even on a downward jet. Once
    // the flame passes, skip the expensive volume and show only hot air.
    float lingering = 1. - smoothstep(.0, uLinger, (uBounds.x - x) * uFlight);
    float shimmer = side * smoothstep(.0, .13, x) * smoothstep(.0, .18, uBounds.y - x) * lingering;
    if (shimmer < .001 && envelope < .001) discard;
    vec2 screen = gl_FragCoord.xy / max(.1, uPixels);
    vec3 air = vec3(screen * vec2(.019,.011) - vec2(.18,.93) * uTime, .43 * uTime);
    vec2 shift = vec2(gas(air + .6), gas(air * 1.72)) + .33 * vec2(wrinkle, roll);
    vec2 uv = (gl_FragCoord.xy - uBox.xy + shift * uBend * uPixels * shimmer) / uBox.zw;
    vec3 scene = texture2D(uScene, uv).rgb;
    if (envelope < .001) { gl_FragColor = vec4(scene, 1.); return; }

    float oxygen = smoothstep(.01,.47,x);
    float width = .32 + .07 * oxygen + (.18 * roll + .095 * eddy) * oxygen;
    width -= .12 * smoothstep(.69,1.21,x);
    float thread = gas(p * vec3(1.47, 6.1, 3.7) + .37 * wrinkle);
    thread += .45 * gas(p * vec3(3.3,12.7,5.1) - .32 * thread);
    radial += .09 * thread;
    float heat = 0., density = 0., wisps = 0.;
    for (int i = 0; i < 6; i++) {
      float z = (float(i) - 2.5) * .19;
      vec3 slice = p + vec3(z * .038, z * eddy * .2, z * .49);
      float rough = gas(slice) + .44 * gas(slice * vec3(2.27, 4.7, 3.3) - .21);
      float r = length(vec2(radial, z));
      float dist = width - r + (.25 + .52 * oxygen) * rough + .17 * wrinkle + .14 * thread;
      float fuel = smoothstep(-.09,.135,dist) * envelope;
      float hot = clamp(.64 + .71 * dist - .46 * x + rough * .45, .0, 1.);
      heat += fuel * hot;
      density += fuel;
      wisps += fuel * (1. - hot);
    }
    float core = exp(-24. * radial * radial) * (1. - smoothstep(.07,.52,x));
    float burn = (heat * .204 + core * .42 * envelope) * (.78 + .22 * uPower);
    float alpha = (1. - exp(-1.14 * density)) * smoothstep(0., .65, envelope);
    vec3 flame = temperature(burn + .10 * density / (1. + density));
    float halo = side * envelope * exp(-3.45 * radial * radial);
    vec3 radiance = vec3(1.,.27,.028) * (.64 * halo + .055 * wisps) * uPower;
    vec3 colour = mix(scene, flame, alpha * side) + radiance * (1. - .91 * alpha);
    colour += vec3(.24,.065,.008) * (1. - smoothstep(.02, .75, x)) * side * envelope;
    gl_FragColor = vec4(colour, 1.);
  }`;
