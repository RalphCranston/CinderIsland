import * as THREE from 'three';

interface SkyMetadata {
  source?: string;
  horizonColor?: [number, number, number];
  zenithColor?: [number, number, number];
  sunDir?: [number, number, number];
}

export interface SkySetup {
  horizonColor: THREE.Color;
  sunDir: THREE.Vector3;
}

function createGradientSkyMesh(horizon: THREE.Color, zenith: THREE.Color): THREE.Mesh {
  const geom = new THREE.SphereGeometry(900, 32, 16);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uHorizon: { value: horizon },
      uZenith: { value: zenith },
    },
    vertexShader: /* glsl */ `
      out vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      in vec3 vDir;
      out vec4 outColor;
      void main() {
        float t = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(t, 0.55));
        outColor = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
      }
    `,
  });
  return new THREE.Mesh(geom, mat);
}

export async function setupSky(scene: THREE.Scene): Promise<SkySetup> {
  const horizonColor = new THREE.Color().setRGB(0.818, 0.86, 0.863, THREE.SRGBColorSpace);
  const zenithColor = new THREE.Color().setRGB(0.24, 0.46, 0.78, THREE.SRGBColorSpace);
  const sunDir = new THREE.Vector3(-0.4, 0.8, -0.45).normalize();

  let meta: SkyMetadata = {};
  try {
    const res = await fetch('./assets/sky.json');
    if (res.ok) {
      meta = (await res.json()) as SkyMetadata;
      if (meta.horizonColor) {
        horizonColor.setRGB(meta.horizonColor[0], meta.horizonColor[1], meta.horizonColor[2], THREE.SRGBColorSpace);
      }
      if (meta.zenithColor) {
        zenithColor.setRGB(meta.zenithColor[0], meta.zenithColor[1], meta.zenithColor[2], THREE.SRGBColorSpace);
      }
      if (meta.sunDir) {
        sunDir.set(meta.sunDir[0], meta.sunDir[1], meta.sunDir[2]).normalize();
      }
    }
  } catch {
    // Use defaults
  }

  if (meta.source !== 'fallback') {
    try {
      const tex = await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load('./assets/sky.jpg', resolve, undefined, reject);
      });
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      scene.background = tex;
      return { horizonColor, sunDir };
    } catch {
      // Fallback gradient dome
    }
  }

  scene.add(createGradientSkyMesh(horizonColor, zenithColor));
  return { horizonColor, sunDir };
}
