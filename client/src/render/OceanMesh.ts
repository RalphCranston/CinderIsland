import * as THREE from 'three';
import {
  ISLAND_CX,
  ISLAND_CZ,
  ISLAND_RADIUS,
  WATER_LEVEL,
  type WindState,
  windToWaveParams,
} from '@cinder/shared';

/**
 * Animated Minecraft-block water ocean (GLSL3 ShaderMaterial) centered on
 * (ISLAND_CX, WATER_LEVEL, ISLAND_CZ). Uses Bombers' Canyon's pixelated
 * `water.png` tile with NearestFilter and wind-driven wave displacement.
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
    uWaterTex: { value: THREE.Texture };
  };

  constructor(horizonColor: THREE.Color) {
    const geo = new THREE.PlaneGeometry(420, 420, 110, 110);
    geo.rotateX(-Math.PI * 0.5);

    const waterTex = new THREE.TextureLoader().load('./assets/blocks/water.png');
    waterTex.magFilter = THREE.NearestFilter;
    waterTex.minFilter = THREE.NearestMipmapLinearFilter;
    waterTex.wrapS = THREE.RepeatWrapping;
    waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.colorSpace = THREE.SRGBColorSpace;

    this.uniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.6 },
      uFreq: { value: 0.075 },
      uSpeed: { value: 1.4 },
      uDir: { value: new THREE.Vector2(1, 0) },
      uIslandRadius: { value: ISLAND_RADIUS },
      uHorizon: { value: horizonColor.clone() },
      uWaterTex: { value: waterTex },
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

        out vec3 vLocalPos;
        out vec3 vWorldPos;
        out float vWaveH;
        out float vShoreDist;

        void main() {
          vec3 p = position;
          float r = length(p.xz);
          float shoreMask = clamp((r - (uIslandRadius - 4.0)) / 20.0, 0.18, 1.0);

          vec2 perp = vec2(-uDir.y, uDir.x);
          vec2 d2 = normalize(uDir * 0.72 + perp * 0.69);
          vec2 d3 = normalize(uDir * 0.45 - perp * 0.89);

          float ph1 = dot(p.xz, uDir) * uFreq + uTime * uSpeed;
          float ph2 = dot(p.xz, d2) * (uFreq * 1.73) - uTime * (uSpeed * 1.32);
          float ph3 = dot(p.xz, d3) * (uFreq * 2.85) + uTime * (uSpeed * 1.9);

          float waveSum = sin(ph1) * 0.6 + sin(ph2) * 0.28 + sin(ph3) * 0.12;
          p.y += waveSum * uAmp * shoreMask;

          vLocalPos = p;
          vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
          vWaveH = waveSum;
          vShoreDist = r - uIslandRadius;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uWaterTex;
        uniform vec3 uHorizon;
        uniform float uAmp;
        uniform float uTime;

        in vec3 vLocalPos;
        in vec3 vWorldPos;
        in float vWaveH;
        in float vShoreDist;

        out vec4 outColor;

        vec3 toSrgb(vec3 c) {
          return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
        }

        void main() {
          // Pixelated 1m Minecraft water block tiling with subtle drift
          vec2 blockUv = vLocalPos.xz * 0.5 + vec2(uTime * 0.08, uTime * 0.05);
          vec3 tex = texture(uWaterTex, fract(blockUv)).rgb;

          vec3 deepTint = vec3(0.06, 0.24, 0.44);
          vec3 shallowTint = vec3(0.10, 0.48, 0.56);
          float shallow = 1.0 - smoothstep(-2.0, 24.0, vShoreDist);
          vec3 baseCol = mix(tex * 0.9, mix(deepTint, shallowTint, shallow), 0.36);

          // Wind-scaled blocky crest foam
          float crestMask = smoothstep(0.42, 0.88, vWaveH) * smoothstep(0.32, 1.45, uAmp);
          float foamShore = 1.0 - smoothstep(0.0, 3.8, abs(vShoreDist));
          float foam = clamp(crestMask * 0.65 + foamShore * 0.55, 0.0, 1.0);
          baseCol = mix(baseCol, vec3(0.86, 0.93, 0.98), foam);

          float dist = length(vWorldPos.xz - cameraPosition.xz);
          float fog = smoothstep(125.0, 215.0, dist);
          vec3 col = mix(baseCol, uHorizon, fog * 0.72);

          outColor = vec4(toSrgb(col), 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'OceanMesh';
    this.mesh.position.set(ISLAND_CX, WATER_LEVEL, ISLAND_CZ);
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
