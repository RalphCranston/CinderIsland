import * as THREE from 'three';
import {
  BEACH_RADIUS,
  ISLAND_RADIUS,
  SUMMIT_RADIUS,
  SUMMIT_Y,
  islandHeightAt,
} from '@cinder/shared';

/**
 * Builds the volcanic cinder-cone island as a radial mesh (72 × 36 segments)
 * with vertex colors transitioning from wet black/tan beach sand -> dark basalt ->
 * volcanic ash -> warm ember cracks near the summit.
 * Adds low-profile summit boulders/parapet posts keeping 360° sightlines clear.
 */
export function buildIslandMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CinderIslandMesh';

  const radialSegs = 72;
  const ringSegs = 36;
  const maxR = ISLAND_RADIUS + 20;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const color = new THREE.Color();
  const sandCol = new THREE.Color(0x9a7b56);
  const wetSandCol = new THREE.Color(0x4b4238);
  const basaltCol = new THREE.Color(0x2f2b2c);
  const ashCol = new THREE.Color(0x4c4648);
  const summitCol = new THREE.Color(0x574c47);
  const emberCol = new THREE.Color(0xd9581e);

  for (let ir = 0; ir <= ringSegs; ir++) {
    const t = ir / ringSegs;
    // Denser rings near summit and shoreline
    const r = Math.pow(t, 1.1) * maxR;
    for (let ia = 0; ia <= radialSegs; ia++) {
      const a = (ia / radialSegs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = islandHeightAt(x, z);

      positions.push(x, y, z);

      const jitter = Math.sin(a * 7 + r * 0.45) * 0.06 + Math.cos(a * 13 - r * 0.25) * 0.04;
      if (y < -0.5) {
        color.copy(wetSandCol).multiplyScalar(0.75);
      } else if (r >= BEACH_RADIUS - 3) {
        const beachT = THREE.MathUtils.clamp((r - (BEACH_RADIUS - 3)) / 9, 0, 1);
        color.copy(basaltCol).lerp(sandCol, beachT);
      } else if (r <= SUMMIT_RADIUS + 0.5) {
        color.copy(summitCol);
        // Subtle ember ring just inside the summit rim
        if (Math.abs(r - (SUMMIT_RADIUS - 0.8)) < 0.8) {
          color.lerp(emberCol, 0.22);
        }
      } else {
        const hT = THREE.MathUtils.clamp(y / SUMMIT_Y, 0, 1);
        color.copy(basaltCol).lerp(ashCol, hT * 0.85);
        // Occasional glowing magma fissures along steep ridges
        const fissure = Math.sin(a * 5 + 0.6);
        if (fissure > 0.91 && hT > 0.22 && hT < 0.88) {
          color.lerp(emberCol, (fissure - 0.91) * 8.5);
        }
      }
      color.offsetHSL(0, 0, jitter);
      colors.push(color.r, color.g, color.b);
    }
  }

  const stride = radialSegs + 1;
  for (let ir = 0; ir < ringSegs; ir++) {
    for (let ia = 0; ia < radialSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.04,
    flatShading: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  group.add(mesh);

  // Summit stone floor disc slightly above SUMMIT_Y - 0.02 so no z-fighting
  const floorGeo = new THREE.CylinderGeometry(SUMMIT_RADIUS - 0.15, SUMMIT_RADIUS + 0.35, 0.22, 28);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x5c534a,
    roughness: 0.95,
    metalness: 0.05,
    flatShading: true,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = SUMMIT_Y - 0.08;
  group.add(floor);

  // Low-profile basalt parapet posts around summit rim (keeps 360° sightlines open)
  const postGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x6f645c,
    roughness: 0.9,
    flatShading: true,
  });
  const postCount = 12;
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < postCount; i++) {
    const a = (i / postCount) * Math.PI * 2;
    const r = SUMMIT_RADIUS - 0.25;
    dummy.position.set(Math.cos(a) * r, SUMMIT_Y + 0.18, Math.sin(a) * r);
    dummy.rotation.set(i * 0.7, a, i * 0.3);
    dummy.scale.set(1.15, 0.75 + (i % 3) * 0.15, 1.0);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  // Warm braziers on two sides of the summit for volcanic atmosphere
  const brazierGeo = new THREE.CylinderGeometry(0.28, 0.16, 0.9, 6);
  const brazierMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.8 });
  const flameGeo = new THREE.ConeGeometry(0.2, 0.45, 5);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f });
  for (const ang of [-Math.PI * 0.35, Math.PI * 0.35, Math.PI * 0.85, -Math.PI * 0.85]) {
    const r = SUMMIT_RADIUS - 1.1;
    const b = new THREE.Mesh(brazierGeo, brazierMat);
    b.position.set(Math.cos(ang) * r, SUMMIT_Y + 0.45, Math.sin(ang) * r);
    group.add(b);
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(b.position.x, SUMMIT_Y + 1.1, b.position.z);
    group.add(f);
  }

  // Scattered slope boulders (instanced) for visual depth and climbing landmarks
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0x343032,
    roughness: 0.95,
    flatShading: true,
  });
  const boulderCount = 42;
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
  for (let i = 0; i < boulderCount; i++) {
    const a = i * 2.39996; // golden angle
    const r = SUMMIT_RADIUS + 6 + (i / boulderCount) * (BEACH_RADIUS - SUMMIT_RADIUS - 8);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = islandHeightAt(x, z);
    const s = 0.7 + (i % 5) * 0.35;
    dummy.position.set(x, y + s * 0.25, z);
    dummy.rotation.set(i * 0.4, i * 1.1, i * 0.2);
    dummy.scale.set(s * 1.2, s * 0.75, s);
    dummy.updateMatrix();
    boulders.setMatrixAt(i, dummy.matrix);
  }
  boulders.instanceMatrix.needsUpdate = true;
  group.add(boulders);

  return group;
}
