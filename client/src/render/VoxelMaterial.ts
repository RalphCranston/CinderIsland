import * as THREE from 'three';

interface TileManifest {
  size: number;
  tiles: string[];
}

export interface VoxelMaterials {
  textureArray: THREE.DataArrayTexture;
  opaque: THREE.ShaderMaterial;
  water: THREE.ShaderMaterial;
  setFogColor: (color: THREE.Color) => void;
}

async function loadImagePixels(url: string, size: number): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load tile ${url}: ${res.status}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D context for tile');
  ctx.drawImage(bmp, 0, 0, size, size);
  bmp.close();
  return ctx.getImageData(0, 0, size, size).data;
}

export async function createVoxelMaterials(fogColor: THREE.Color): Promise<VoxelMaterials> {
  const manifestRes = await fetch('./assets/blocks/manifest.json');
  if (!manifestRes.ok) {
    throw new Error(`Failed to load block manifest: ${manifestRes.status}`);
  }
  const manifest = (await manifestRes.json()) as TileManifest;
  const size = manifest.size;
  const depth = manifest.tiles.length;

  const pixelArrays = await Promise.all(
    manifest.tiles.map((name) => loadImagePixels(`./assets/blocks/${name}.png`, size)),
  );

  const combined = new Uint8Array(size * size * 4 * depth);
  const layerBytes = size * size * 4;
  for (let i = 0; i < depth; i++) {
    combined.set(pixelArrays[i], i * layerBytes);
  }

  const textureArray = new THREE.DataArrayTexture(combined, size, size, depth);
  textureArray.format = THREE.RGBAFormat;
  textureArray.type = THREE.UnsignedByteType;
  textureArray.magFilter = THREE.NearestFilter;
  textureArray.minFilter = THREE.NearestMipmapLinearFilter;
  textureArray.generateMipmaps = true;
  textureArray.wrapS = THREE.RepeatWrapping;
  textureArray.wrapT = THREE.RepeatWrapping;
  textureArray.colorSpace = THREE.SRGBColorSpace;
  textureArray.needsUpdate = true;

  const fogColorVec = fogColor.clone();
  const fogDensity = 0.0026;

  const opaque = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uTexArray: { value: textureArray },
      uFogColor: { value: fogColorVec },
      uFogDensity: { value: fogDensity },
    },
    vertexShader: /* glsl */ `
      in float aLayer;
      in vec3 aLight;

      out vec2 vUv;
      out float vLayer;
      out vec3 vLight;
      out float vFogDist;

      void main() {
        vUv = uv;
        vLayer = aLayer;
        vLight = aLight;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vFogDist = length(mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      precision highp sampler2DArray;

      uniform sampler2DArray uTexArray;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      in vec2 vUv;
      in float vLayer;
      in vec3 vLight;
      in float vFogDist;

      out vec4 outColor;

      vec3 toSrgb(vec3 c) {
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      void main() {
        vec4 texel = texture(uTexArray, vec3(fract(vUv), floor(vLayer + 0.5)));
        if (texel.a < 0.5) discard;

        vec3 lit = texel.rgb * vLight;
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDist * vFogDist);
        vec3 col = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
        outColor = vec4(toSrgb(col), 1.0);
      }
    `,
  });

  const water = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTexArray: { value: textureArray },
      uFogColor: { value: fogColorVec },
      uFogDensity: { value: fogDensity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      in float aLayer;
      in vec3 aLight;

      out vec2 vUv;
      out float vLayer;
      out vec3 vLight;
      out float vFogDist;
      out vec3 vWorldPos;

      void main() {
        vUv = uv;
        vLayer = aLayer;
        vLight = aLight;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDist = length(mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      precision highp sampler2DArray;

      uniform sampler2DArray uTexArray;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTime;

      in vec2 vUv;
      in float vLayer;
      in vec3 vLight;
      in float vFogDist;
      in vec3 vWorldPos;

      out vec4 outColor;

      vec3 toSrgb(vec3 c) {
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      void main() {
        vec2 animUv = vUv + vec2(
          sin(uTime * 1.1 + vWorldPos.z * 0.45) * 0.05,
          cos(uTime * 0.9 + vWorldPos.x * 0.45) * 0.05
        );
        vec4 texel = texture(uTexArray, vec3(fract(animUv), floor(vLayer + 0.5)));
        vec3 tinted = mix(texel.rgb, vec3(0.11, 0.34, 0.52), 0.25) * vLight;
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDist * vFogDist);
        vec3 col = mix(tinted, uFogColor, clamp(fogFactor, 0.0, 1.0));
        outColor = vec4(toSrgb(col), 0.78);
      }
    `,
  });

  return {
    textureArray,
    opaque,
    water,
    setFogColor(color: THREE.Color) {
      fogColorVec.copy(color);
    },
  };
}
