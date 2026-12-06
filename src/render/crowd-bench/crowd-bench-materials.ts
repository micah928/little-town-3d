import * as THREE from "three";

const LIGHT_DIR = new THREE.Vector3(0.42, 0.86, 0.28).normalize();

/**
 * Flat-shaded Lambert, no shadows: the benchmark compares how a thousand people
 * are submitted (pose on the CPU, pose on the GPU, or a billboard card), so the
 * lighting model is deliberately the cheapest one that still reads as a body.
 */
export function createCrowdBodyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uLightDir: { value: LIGHT_DIR.clone() } },
    vertexShader: `
      attribute vec3 aPartColor;
      attribute vec3 aPivot;
      attribute float aAngle;
      attribute vec3 aPos;
      attribute vec2 aFacing;
      attribute vec4 aSwing;
      attribute vec2 aBody;
      attribute vec3 aTint;
      varying vec3 vColor;
      varying vec3 vNormal;
      void main() {
        // Limb sines and facing come in per instance: one trig pass per person on
        // the CPU instead of one per vertex on the GPU.
        bool limb = abs(aAngle) > 0.5;
        float s = limb ? aSwing.x : aSwing.z;
        float c = limb ? aSwing.y : aSwing.w;
        if (aAngle < 0.0) s = -s;
        // Limb vertices hang from their own origin, so swing first, then place.
        vec3 local = vec3(position.x, position.y * c - position.z * s, position.y * s + position.z * c) + aPivot;
        vec3 nrm = vec3(normal.x, normal.y * c - normal.z * s, normal.y * s + normal.z * c);
        local = vec3(local.x * aBody.y, local.y * aBody.x, local.z * aBody.y);
        float cy = aFacing.x;
        float sy = aFacing.y;
        vec3 world = vec3(local.x * cy + local.z * sy, local.y, -local.x * sy + local.z * cy) + aPos;
        vec3 worldNormal = vec3(nrm.x * cy + nrm.z * sy, nrm.y, -nrm.x * sy + nrm.z * cy);
        vColor = aPartColor * mix(vec3(1.0), aTint, 0.55);
        vNormal = normalize(worldNormal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uLightDir;
      varying vec3 vColor;
      varying vec3 vNormal;
      void main() {
        float lit = max(dot(normalize(vNormal), normalize(uLightDir)), 0.0);
        vec3 linear = vColor * (0.45 + 0.55 * lit);
        // ShaderMaterial gets no colour-space pass from three, so encode here.
        gl_FragColor = vec4(pow(max(linear, vec3(0.0)), vec3(0.4545)), 1.0);
      }
    `,
  });
}

/** Two triangles per person: a camera-facing card with a painted silhouette. */
export function createCrowdImpostorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 aPos;
      attribute float aStride;
      attribute vec2 aBody;
      attribute vec3 aTint;
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vStride;
      void main() {
        vUv = uv;
        vTint = aTint;
        vStride = aStride;
        vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
        // A person stands about 1.7 m; the card is authored in 0..1, so scale up.
        mv.xy += vec2(position.x * aBody.y * 0.8, position.y * aBody.x * 1.75);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vStride;
      void main() {
        vec2 p = vec2(vUv.x - 0.5, vUv.y);
        float halfWidth = mix(0.30, 0.16, smoothstep(0.0, 0.8, p.y));
        bool robe = abs(p.x) < halfWidth && p.y < 0.80;
        bool head = length(vec2(p.x * 1.15, (p.y - 0.89) * 1.45)) < 0.095;
        bool gap = vStride > 0.25 && p.y < 0.30 && abs(p.x) < 0.028;
        if (gap || !(robe || head)) discard;
        vec3 color = head ? vec3(0.86, 0.70, 0.56) : vTint * (0.86 + 0.14 * (1.0 - p.y));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}
