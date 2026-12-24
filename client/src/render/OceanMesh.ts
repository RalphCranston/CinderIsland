import * as THREE from 'three';
import { ISLAND_RADIUS, type WindState, windToWaveParams } from '@cinder/shared';

/**
 * Animated GLSL3 ocean shader matching shared/src/ocean.ts wave formula.
 * Note: Three.js r172 GLSL3 omits pc_fragColor, so we declare `out vec4 outColor;`
 * and apply explicit linear->sRGB conversion.
 */
export class OceanMesh {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: {
    uTime: { value: number };
    uAmp: { value: number };
    uFreq: { value: number };
    uSpeed: { value: number };
    uDir: { value: THREE.Vector2 };
    uIslandRadius: { value: number };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };

  constructor(horizonColor: THREE.Color) {
    const geo = new THREE.PlaneGeometry(460, 460, 110, 110);
    geo.rotateX(-Math.PI * 0.5);

    this.uniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.6 },
      uFreq: { value: 0.075 },
      uSpeed: { value: 1.4 },
      uDir: { value: new THREE.Vector2(1, 0) },
      uIslandRadius: { value: ISLAND_RADIUS },
      uHorizon: { value: horizonColor.clone() },
      uSunDir: { value: new THREE.Vector3(-0.4, 0.8, -0.45).normalize() },
    };

    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uAmp;
        uniform float uFreq;
        uniform float uSpeed;
        uniform vec2 uDir;
        uniform float uIslandRadius;

        out vec3 vWorldPos;
        out float vWaveH;
        out float vShoreDist;

        void main() {
          vec3 p = position;
          float r = length(p.xz);
          float shoreMask = clamp((r - (uIslandRadius - 4.0)) / 22.0, 0.15, 1.0);

          vec2 perp = vec2(-uDir.y, uDir.x);
          vec2 d2 = normalize(uDir * 0.72 + perp * 0.69);
          vec2 d3 = normalize(uDir * 0.45 - perp * 0.89);

          float ph1 = dot(p.xz, uDir) * uFreq + uTime * uSpeed;
          float ph2 = dot(p.xz, d2) * (uFreq * 1.73) - uTime * (uSpeed * 1.32);
          float ph3 = dot(p.xz, d3) * (uFreq * 2.85) + uTime * (uSpeed * 1.9);

          float waveSum = sin(ph1) * 0.6 + sin(ph2) * 0.28 + sin(ph3) * 0.12;
          float h = waveSum * uAmp * shoreMask;
          p.y += h;

          vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
          vWaveH = waveSum;
          vShoreDist = r - uIslandRadius;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform float uAmp;

        in vec3 vWorldPos;
        in float vWaveH;
        in float vShoreDist;

        out vec4 outColor;

        vec3 toSrgb(vec3 c) {
          return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
        }

        void main() {
          vec3 dx = dFdx(vWorldPos);
          vec3 dy = dFdy(vWorldPos);
          vec3 n = normalize(cross(dx, dy));
          if (n.y < 0.0) n = -n;

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

          // Deep tropical ocean palette with crisp wind crests
          vec3 deepCol = vec3(0.01, 0.09, 0.22);
          vec3 midCol = vec3(0.02, 0.22, 0.36);
          vec3 shoreCol = vec3(0.05, 0.44, 0.50);

          float shallow = 1.0 - smoothstep(-2.0, 28.0, vShoreDist);
          vec3 baseCol = mix(deepCol, midCol, clamp(vWaveH * 0.5 + 0.5, 0.0, 1.0));
          baseCol = mix(baseCol, shoreCol, shallow * 0.75);

          // Wind-scaled whitecaps on wave crests
          float crestMask = smoothstep(0.42, 0.92, vWaveH) * smoothstep(0.3, 1.4, uAmp);
          float foamShore = 1.0 - smoothstep(0.0, 4.5, abs(vShoreDist));
          float foam = clamp(crestMask * 0.7 + foamShore * 0.6, 0.0, 1.0);
          baseCol = mix(baseCol, vec3(0.88, 0.94, 0.98), foam);

          // Sun specular highlight
          vec3 halfV = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(n, halfV), 0.0), 84.0);
          vec3 col = baseCol + vec3(1.0, 0.95, 0.85) * spec * 0.9;

          // Subtle sky fresnel reflection
          vec3 seaHorizon = mix(uHorizon, vec3(0.22, 0.42, 0.62), 0.45);
          col = mix(col, seaHorizon, fresnel * 0.32);

          // Horizon fog blend (keeps ocean blue out to ~190 m)
          float dist = length(vWorldPos.xz - cameraPosition.xz);
          float fog = smoothstep(145.0, 240.0, dist);
          col = mix(col, uHorizon, fog * 0.65);

          outColor = vec4(toSrgb(col), 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'OceanMesh';
  }

  setWind(wind: WindState): void {
    const p = windToWaveParams(wind);
    this.uniforms.uAmp.value = p.amplitude;
    this.uniforms.uFreq.value = p.frequency;
    this.uniforms.uSpeed.value = p.speed;
    this.uniforms.uDir.value.set(p.dirX, p.dirZ);
  }

  update(timeSec: number): void {
    this.uniforms.uTime.value = timeSec;
  }
}
