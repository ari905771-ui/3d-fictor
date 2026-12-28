import * as THREE from 'three';

export type AddonId = 'rifle' | 'pistol' | 'sword' | 'shield' | 'backpack' | 'steeringWheel';
export type SocketName = 'RightHand_Weapon' | 'LeftHand_Weapon' | 'Spine_BackSocket' | 'Hips_SeatSocket';

export interface AddonMeta {
  id: AddonId;
  label: string;
  socket: SocketName;
}

export const BUILTIN_ADDONS: AddonMeta[] = [
  { id: 'rifle', label: 'Rifle', socket: 'RightHand_Weapon' },
  { id: 'pistol', label: 'Pistol', socket: 'RightHand_Weapon' },
  { id: 'sword', label: 'Katana', socket: 'RightHand_Weapon' },
  { id: 'shield', label: 'Shield', socket: 'LeftHand_Weapon' },
  { id: 'backpack', label: 'Backpack', socket: 'Spine_BackSocket' },
  { id: 'steeringWheel', label: 'Car Wheel', socket: 'RightHand_Weapon' },
];

export function createRifleMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Tactical_Rifle';
  g.userData.isPreviewProp = true;

  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.4, metalness: 0.72 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.75, metalness: 0.15 });
  const sightGlow = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xf43f5e,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.088, 0.36), gunmetal);
  receiver.position.set(0, 0.035, 0.12);
  g.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.4, 12), gunmetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.048, 0.46);
  g.add(barrel);

  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.22), gripMat);
  handguard.position.set(0, 0.04, 0.36);
  g.add(handguard);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.095, 0.22), gripMat);
  stock.position.set(0, 0.015, -0.15);
  g.add(stock);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.1, 0.045), gripMat);
  grip.rotation.x = 0.22;
  grip.position.set(0, -0.04, 0.01);
  g.add(grip);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.055), gunmetal);
  mag.rotation.x = -0.18;
  mag.position.set(0, -0.065, 0.17);
  g.add(mag);

  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.08), gunmetal);
  optic.position.set(0, 0.096, 0.1);
  g.add(optic);

  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.01), sightGlow);
  lens.position.set(0, 0.098, 0.142);
  g.add(lens);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function createPistolMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Combat_Pistol';
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x323846, roughness: 0.38, metalness: 0.78 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.8, metalness: 0.1 });

  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.048, 0.22), gunmetal);
  slide.position.set(0, 0.035, 0.085);
  g.add(slide);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.06, 10), gunmetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.042, 0.21);
  g.add(barrel);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.042), gripMat);
  grip.rotation.x = 0.24;
  grip.position.set(0, -0.028, 0);
  g.add(grip);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function createSwordMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Cyber_Katana';
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.18, metalness: 0.92 });
  const guardMat = new THREE.MeshStandardMaterial({ color: 0x1f242e, roughness: 0.4, metalness: 0.75 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 10), guardMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0, -0.06);
  g.add(handle);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.022, 0.06), guardMat);
  guard.position.set(0, 0, 0.065);
  g.add(guard);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.036, 0.78), bladeMat);
  blade.position.set(0, 0.008, 0.46);
  g.add(blade);

  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.008, 0.76), edgeMat);
  edge.position.set(0, 0.026, 0.45);
  g.add(edge);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function createShieldMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Riot_Shield';
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x222731, roughness: 0.48, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.35 });

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.54, 0.036), armorMat);
  plate.position.set(0.02, -0.02, 0.085);
  g.add(plate);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.044), trimMat);
  visor.position.set(0.02, 0.12, 0.085);
  g.add(visor);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function createBackpackMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Tactical_Backpack';
  const bagMat = new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.8, metalness: 0.12 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.6, metalness: 0.2 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.16), bagMat);
  body.position.set(0, -0.02, -0.07);
  g.add(body);

  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.07), bagMat);
  pouch.position.set(0, -0.1, -0.165);
  g.add(pouch);

  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.02), strapMat);
  strip.position.set(0, 0.08, -0.155);
  g.add(strip);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function createSteeringWheelMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Addon_Steering_Wheel';
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.55, metalness: 0.35 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.35, metalness: 0.78 });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.018, 10, 28), rimMat);
  g.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 16), hubMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.028, 0.02), hubMat);
  g.add(spokeH);

  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.02), hubMat);
  spokeV.position.set(0, -0.085, 0);
  g.add(spokeV);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 12), rimMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(0, 0, 0.14);
  g.add(column);

  g.traverse((o) => {
    o.userData.isPreviewProp = true;
  });
  return g;
}

export function buildAddonMesh(id: AddonId): THREE.Group {
  switch (id) {
    case 'rifle':
      return createRifleMesh();
    case 'pistol':
      return createPistolMesh();
    case 'sword':
      return createSwordMesh();
    case 'shield':
      return createShieldMesh();
    case 'backpack':
      return createBackpackMesh();
    case 'steeringWheel':
      return createSteeringWheelMesh();
  }
}

export function disposeAddonGroup(group: THREE.Group | null) {
  if (!group) return;
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      list.forEach((m) => m && mats.add(m));
    }
  });
  mats.forEach((m) => m.dispose());
}
