/**
 * OptiTrack — the free-space optical communication link.
 *
 * The signature element of the scene, and the easiest one to get wrong. It is
 * built to read as *coherent optical communications*, never as a weapon:
 *
 *   CORE     A hairline cylinder whose brightness follows the optical depth
 *            through the tube, so the centre line is intense and the
 *            silhouette edges fall away. That gradient is what makes a
 *            cylinder look volumetric instead of like a drawn stroke.
 *   ENVELOPE A much wider, very faint shell for scatter.
 *   TRAFFIC  Discrete pulses running source -> receiver. Data, not discharge.
 *   BEACON   A small pulsing flare at the receiving aperture.
 *
 * Cyan is spent here and almost nowhere else in the scene, which is what buys
 * the beam its exceptional status.
 */

import * as THREE from 'three';

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCamPos;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulse;      // 0 disables travelling pulses
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(uCamPos - vPosW);
    // Optical depth through a cylinder is greatest where the surface faces
    // the viewer and vanishes at the silhouette.
    float body = pow(abs(dot(N, V)), 2.3);

    // Taper both ends so the beam emerges from and lands on its apertures
    // rather than being cut off square. Kept very short: over a link this long
    // even a few per cent of fade leaves a visible gap between the beam and
    // the terminal it is supposed to be coming out of.
    float ends = smoothstep(0.0, 0.008, vUv.y) * smoothstep(1.0, 0.992, vUv.y);

    float a = body * ends;
    vec3 col = uColor * uIntensity;

    if (uPulse > 0.5) {
      // Three packets in flight, narrow and bright.
      float s = fract(vUv.y - uTime * 0.24);
      float p = 0.0;
      p += exp(-pow((s - 0.00) / 0.020, 2.0));
      p += exp(-pow((s - 0.33) / 0.020, 2.0));
      p += exp(-pow((s - 0.66) / 0.020, 2.0));
      col += uColor * p * 2.6 * body;
    }

    gl_FragColor = vec4(col * a, a);
  }
`;

function beamMesh(radius, color, intensity, pulse, camPosUniform) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 20, 1, true);
  const uniforms = {
    uColor: { value: new THREE.Color(color) },
    uCamPos: camPosUniform,
    uTime: { value: 0 },
    uIntensity: { value: intensity },
    uPulse: { value: pulse ? 1 : 0 },
  };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

function flareSprite(color, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.00, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, color.replace(')', ',0.85)').replace('rgb', 'rgba'));
  g.addColorStop(0.55, color.replace(')', ',0.16)').replace('rgb', 'rgba'));
  g.addColorStop(1.00, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }));
  sprite.scale.setScalar(size);
  return sprite;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createOpticalLink({ camPosUniform, color = 0x5fe4ff }) {
  const group = new THREE.Group();

  const envelope = beamMesh(3.4, color, 0.055, false, camPosUniform);
  const core = beamMesh(0.62, color, 1.35, true, camPosUniform);
  group.add(envelope.mesh, core.mesh);

  const txFlare = flareSprite('rgb(170,240,255)', 34);
  const rxFlare = flareSprite('rgb(170,240,255)', 46);
  group.add(txFlare, rxFlare);

  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();

  return {
    group,
    /** Re-aim the beam between two live world positions. */
    update(from, to, elapsed, active) {
      dir.subVectors(to, from);
      const len = dir.length();
      if (len < 1e-3) return;
      mid.addVectors(from, to).multiplyScalar(0.5);
      q.setFromUnitVectors(UP, dir.clone().normalize());

      [core.mesh, envelope.mesh].forEach((m) => {
        m.position.copy(mid);
        m.quaternion.copy(q);
        m.scale.set(1, len, 1);
      });

      core.uniforms.uTime.value = elapsed;
      // Shallow breathing only. A link that flickers hard reads as broken.
      const breathe = 1.0 + Math.sin(elapsed * 1.7) * 0.06;
      core.uniforms.uIntensity.value = active ? 1.35 * breathe : 0.16;
      envelope.uniforms.uIntensity.value = active ? 0.055 * breathe : 0.012;

      txFlare.position.copy(from);
      rxFlare.position.copy(to);
      const beat = 0.75 + Math.sin(elapsed * 2.6) * 0.18;
      txFlare.material.opacity = active ? beat : 0.12;
      rxFlare.material.opacity = active ? beat : 0.12;
    },
  };
}
