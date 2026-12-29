// The same socket chart drives the geometry of the lid and the wet edge.
// p.x is positive towards the snout on both sides, p.y follows the brow.
export const faceUniforms = /* glsl */ `
  varying vec3 vSculpt;
  uniform vec4 uEyes, uOtherEye; // local aim, blink and pupil
  uniform vec4 uFlare;           // alar lift on each side, lip, jaw
  uniform vec4 uExpression;      // brow, squint, asymmetry, protective film
  vec2 socketChart(vec3 s) {
    return vec2(.91 * (s.y - .21) - .42 * (s.x - .56), s.z - .01 + .115 * s.y);
  }
  vec2 margins(vec2 p, vec4 gaze, float side) {
    float arc = sqrt(max(0., 1. - p.x * p.x * 2.32));
    float squint = uExpression.y;
    float brow = uExpression.x + .37 * side * uExpression.z;
    // The upper lid tracks the iris. The lower lid rises from the cheek
    // when the eye tightens. They travel different distances to the seam.
    float upper = .366 + .085 * brow + .054 * gaze.y - .205 * squint;
    float lower = -.343 + .035 * gaze.y + .248 * squint;
    upper += .112 * p.x * min(0., brow);
    float seam = -.102 + .038 * gaze.y + .084 * squint;
    return arc * mix(vec2(lower, upper), vec2(seam), gaze.z);
  }
`;

// Bind-space soft tissue on the skull island. The mandible has its own
// atlas half and the teeth stay rigid. Keep vSculpt fixed to the skin.
export const shape = /* glsl */ `
  vSculpt = (uSculpt * vec4(position, 1.)).xyz;
  if (aLift > .99 && uv.y > .66667 && uv.x < .5 && vSculpt.y > .05) {
    float side = sign(vSculpt.x);
    vec3 face = vec3(abs(vSculpt.x), vSculpt.yz);
    float alar = side > 0. ? uFlare.x : uFlare.y;
    vec3 nose = face - vec3(1.5, 7.15, 1.28);
    float wing = 1. - smoothstep(.44, 1.03, length(nose));
    // Open the narrow axis of the oblique slit, flare the outer rim and
    // pull the upper edge up. The mist starts at the same moving centre.
    vec3 minor = vec3(0., .68164, .73169);
    vec3 delta = wing * alar * (vec3(.113, .014, .078) + .13 * nose + .45 * dot(nose,minor) * minor);
    vec3 eye = face - vec3(1.66, 2.62, 2.14);
    float brow = uExpression.x + .37 * side * uExpression.z;
    vec3 ridge = (eye - vec3(.24, .12, .91)) * vec3(1.15,.62,1.31);
    ridge.z += .27 * ridge.y;
    float arch = 1. - smoothstep(.25, 1.15, length(ridge));
    delta.z += arch * uFaceShape.x * brow;
    delta.y += arch * .075 * brow;
    if (dot(eye,eye) < 1.21) {
      vec4 gaze = side > 0. ? uEyes : uOtherEye;
      vec2 p = socketChart(eye);
      vec2 lids = margins(p, gaze, side);
      float rim = smoothstep(.18, .38, abs(p.y)) * (1. - smoothstep(.58, .98, length(eye)));
      rim *= smoothstep(.02, .38, eye.x) * (1. - smoothstep(.41, .81, abs(p.x)));
      float roll = p.y > 0. ? lids.y - .366 : lids.x + .343;
      delta.z += .67 * rim * roll;
      delta.x += .095 * rim * (gaze.z + uExpression.y);
    }
    float lip = smoothstep(.01,.17,face.z) * (1. - smoothstep(.28,1.07,face.z));
    lip *= smoothstep(.82,1.43,face.x) * smoothstep(.05,1.5,face.y) * (1. - smoothstep(4.5,6.6,face.y));
    float curl = lip * uFlare.z * (1. + side * .71 * uExpression.z);
    delta += vec3(.054, -.21, uFaceShape.y) * curl;
    // Pull the corner of the mouth back over the hinge as it drops.
    delta.y -= .10 * lip * uFlare.w * (1. - smoothstep(1.4, 3.9, face.y));
    delta.x *= side;
    transformed += uPacked * delta;
  }
`;

export const eyes = /* glsl */ `
  vec3 face = vec3(abs(vSculpt.x), vSculpt.yz);
  vec3 nose = face - vec3(1.5, 7.15, 1.28);
  float aa = clamp(.36 * length(fwidth(vSculpt)), .008, .085);
  if (dot(nose, nose) < 1.) {
    nose.yz = mat2(.73169, .68164, -.68164, .73169) * nose.yz;
    float radius = length(nose / vec3(.5, .5, .27));
    float cavity = 1. - smoothstep(1.01, 1.34, radius);
    float alar = vSculpt.x > 0. ? uFlare.x : uFlare.y;
    vec3 inner = vec3(.012, .001, .0005) + vec3(.071,.006,.001) * uFlame * alar;
    outgoingLight = mix(outgoingLight, outgoingLight * .09 + inner, cavity);
    float rim = 1. - smoothstep(0., .093 + aa, abs(radius - 1.31));
    outgoingLight += vec3(.13,.072,.054) * rim * alar * saturate(normal.y);
  }
  vec3 socket = face - vec3(1.66, 2.62, 2.14);
  if (dot(socket, socket) < .64 && socket.x > -.09) {
    float side = sign(vSculpt.x);
    vec4 focus = side > 0. ? uEyes : uOtherEye;
    vec2 p = socketChart(socket);
    vec2 lids = margins(p, focus, side);
    float edge = 1. - smoothstep(.645,.745,length(socket));
    float aperture = min(lids.y - p.y, p.y - lids.x);
    float opening = smoothstep(-aa, aa, aperture) * smoothstep(-.075,.13,socket.x);
    opening *= (1. - smoothstep(.86, .988, focus.z)) * (1. - smoothstep(.57,.657,abs(p.x)));

    // Rotate the optic axis inside the stationary cornea. Project the iris
    // onto its tangent plane so it foreshortens at the corners of the eye.
    vec3 sphere = normalize(socket);
    vec3 axis = normalize(vec3(.92,.392,0.) + vec3(-.392,.92,0.) * (-side * .52 * focus.x)
      + vec3(0.,0.,.32 * focus.y));
    vec3 right = normalize(vec3(-axis.y,axis.x,0.));
    vec3 up = cross(axis,right);
    vec2 q = .62 * vec2(dot(sphere,right), dot(sphere,up));
    q.y += .045 * q.x;
    float r = length(q);
    float a = atan(q.y, q.x + .00001);
    float filament = sin(27. * a + 1.8 * sin(11. * a) + 2.3 * sin(15. * r));
    float fine = sin(79. * a + 2.8 * filament + 16. * r) * (1. - smoothstep(.01, .032, aa));
    float rays = .23 * filament + .15 * fine + .16 * sin(13. * a - r * 9.);
    float width = .098 + .061 * focus.w;
    float slit = abs(q.x) - width * (1. - 6.8 * q.y * q.y);
    vec3 iris = mix(vec3(2.06, .87, .072), vec3(.37, .061, .004), smoothstep(.12, .43, r - rays * .12));
    iris *= (1. + rays) * (.42 + .58 * smoothstep(.0, .079, slit));
    iris *= 1. - .94 * smoothstep(.356, .49, r);
    iris *= .19 + .81 * smoothstep(-.02, .25, lids.y - p.y);
    iris *= .48 + .52 * smoothstep(.0, .068, aperture);
    iris = mix(vec3(.006, .0014, .001), iris, smoothstep(-aa, aa, slit));

    iris += uCharge * vec3(2.4,.51,.018) * smoothstep(.01,.08,slit) * (1. - smoothstep(.39,.66,r));
    vec3 eyeN = normalize(uEyeToWorld * vec3(side * socket.x, socket.yz));
    vec3 eyeV = normalize(vViewPosition);
    vec3 ray = reflect(-eyeV, eyeN);
    float sky = smoothstep(.08, .58, ray.y);
    float key = max(0., dot(ray, uSun));
    float frost = pow(1. - saturate(dot(eyeN, eyeV)), 3.);
    iris += vec3(.16, .28, .52) * sky * (.14 + .65 * frost);
    iris += vec3(1., .94, .8) * (3.8 * pow(key, 240.) + .14 * pow(key, 32.));
    iris += vec3(1., .23, .025) * (.08 + .58 * uFlame) * smoothstep(.22, .82, -ray.y);
    #if defined(USE_ENVMAP) && defined(USE_CLEARCOAT)
      iris += getIBLRadiance(eyeV, eyeN, .085) * (.066 + .16 * frost);
      float glint = max(0., dot(ray, normalize(vec3(.64,.65,-.42))));
      iris += vec3(.41,.69,1.) * 2.2 * pow(glint, 95.);
    #endif
    // Translucent inner lid wipes towards the temple. The lower tear
    // meniscus follows the animated margin even during a half blink.
    float sweep = p.x + .31 * p.y - mix(.89,-.88,uExpression.w);
    iris = mix(iris, vec3(.10,.119,.155) + iris * .54, .82 * smoothstep(-.13,.09,sweep));
    float wet = 1. - smoothstep(.0, .04 + aa, abs(p.y - lids.x - .022));
    iris += vec3(.49,.29,.15) * wet * saturate(eyeN.z);
    float fold = smoothstep(.006, .106, -aperture);
    float stria = sin(p.x * 46. + sin(p.y * 28.)) * (1. - smoothstep(.02,.07,aa));
    vec3 lid = vec3(.192,.027,.014) * (.27 + .73 * saturate(dot(normal,uSun)));
    lid *= (.16 + .84 * fold) * (1. + .115 * stria);
    lid += vec3(.08,.034,.023) * (1. - smoothstep(.0,.032 + aa,abs(aperture + .056)));
    lid = mix(outgoingLight,lid,1. - smoothstep(.315,.445,abs(p.y)));
    outgoingLight = mix(outgoingLight, mix(lid,iris,opening),edge);
  }
`;
