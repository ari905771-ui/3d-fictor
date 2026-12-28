import * as THREE from 'three';

export interface CharacterTextureSet {
  faceMap: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  jacketFabricMap: THREE.CanvasTexture;
  jacketBump: THREE.CanvasTexture;
  ribKnitBump: THREE.CanvasTexture;
  sleeveStripeMap: THREE.CanvasTexture;
  fictorLogoMap: THREE.CanvasTexture;
  jeansLeftMap: THREE.CanvasTexture;
  jeansRightMap: THREE.CanvasTexture;
  jeansBump: THREE.CanvasTexture;
  jeansBackMap: THREE.CanvasTexture;
  bootLeatherBump: THREE.CanvasTexture;
  hairBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  floorGridMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureColorTex(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function configureDataTex(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFaceCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(1024, 1024);
  // Base warm-fair skin tone matching reference
  const bg = ctx.createLinearGradient(0, 0, 0, 1024);
  bg.addColorStop(0, '#c89b82');
  bg.addColorStop(0.32, '#dfb49a');
  bg.addColorStop(0.55, '#e2b79d');
  bg.addColorStop(0.78, '#d4a289');
  bg.addColorStop(1, '#ba8872');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle facial pores & skin variation
  const rand = seededRand(42);
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const a = rand() * 0.035;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,235,220,${a})` : `rgba(120,72,54,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Note: On Three.js SphereGeometry with rotateY(-Math.PI/2), u = 0.5 is front (+Z)
  const cx = 512;

  // Cheekbone & jaw soft contour shading
  const leftCheekShade = ctx.createRadialGradient(cx - 108, 565, 10, cx - 115, 580, 110);
  leftCheekShade.addColorStop(0, 'rgba(182, 104, 92, 0.24)');
  leftCheekShade.addColorStop(1, 'rgba(182, 104, 92, 0)');
  ctx.fillStyle = leftCheekShade;
  ctx.fillRect(0, 0, 1024, 1024);

  const rightCheekShade = ctx.createRadialGradient(cx + 108, 565, 10, cx + 115, 580, 110);
  rightCheekShade.addColorStop(0, 'rgba(182, 104, 92, 0.24)');
  rightCheekShade.addColorStop(1, 'rgba(182, 104, 92, 0)');
  ctx.fillStyle = rightCheekShade;
  ctx.fillRect(0, 0, 1024, 1024);

  // Forehead hairline red-purple shadow tint
  const hairline = ctx.createLinearGradient(0, 180, 0, 390);
  hairline.addColorStop(0, 'rgba(92, 20, 32, 0.72)');
  hairline.addColorStop(0.65, 'rgba(118, 42, 46, 0.25)');
  hairline.addColorStop(1, 'rgba(118, 42, 46, 0)');
  ctx.fillStyle = hairline;
  ctx.fillRect(0, 0, 1024, 420);

  // Subtle temple shadow
  const templeL = ctx.createRadialGradient(cx - 165, 445, 10, cx - 165, 445, 95);
  templeL.addColorStop(0, 'rgba(128, 82, 66, 0.28)');
  templeL.addColorStop(1, 'rgba(128, 82, 66, 0)');
  ctx.fillStyle = templeL;
  ctx.fillRect(0, 0, 1024, 1024);

  const templeR = ctx.createRadialGradient(cx + 165, 445, 10, cx + 165, 445, 95);
  templeR.addColorStop(0, 'rgba(128, 82, 66, 0.28)');
  templeR.addColorStop(1, 'rgba(128, 82, 66, 0)');
  ctx.fillStyle = templeR;
  ctx.fillRect(0, 0, 1024, 1024);

  // Nose bridge shading & tip highlight
  const noseShadeL = ctx.createLinearGradient(cx - 32, 465, cx - 4, 465);
  noseShadeL.addColorStop(0, 'rgba(122, 74, 58, 0.0)');
  noseShadeL.addColorStop(0.6, 'rgba(122, 74, 58, 0.28)');
  noseShadeL.addColorStop(1, 'rgba(122, 74, 58, 0.0)');
  ctx.fillStyle = noseShadeL;
  ctx.fillRect(cx - 38, 455, 38, 125);

  const noseShadeR = ctx.createLinearGradient(cx + 4, 465, cx + 32, 465);
  noseShadeR.addColorStop(0, 'rgba(122, 74, 58, 0.0)');
  noseShadeR.addColorStop(0.4, 'rgba(122, 74, 58, 0.28)');
  noseShadeR.addColorStop(1, 'rgba(122, 74, 58, 0.0)');
  ctx.fillStyle = noseShadeR;
  ctx.fillRect(cx, 455, 38, 125);

  // Nose ridge soft highlight
  const noseHighlight = ctx.createRadialGradient(cx, 540, 2, cx, 535, 28);
  noseHighlight.addColorStop(0, 'rgba(255, 238, 224, 0.48)');
  noseHighlight.addColorStop(1, 'rgba(255, 238, 224, 0)');
  ctx.fillStyle = noseHighlight;
  ctx.fillRect(cx - 40, 470, 80, 120);

  // Nostrils & under-nose crease
  ctx.fillStyle = 'rgba(92, 48, 38, 0.65)';
  ctx.beginPath();
  ctx.ellipse(cx - 16, 582, 10, 5.5, 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 16, 582, 10, 5.5, -0.28, 0, Math.PI * 2);
  ctx.fill();

  const underNose = ctx.createRadialGradient(cx, 594, 4, cx, 596, 36);
  underNose.addColorStop(0, 'rgba(112, 62, 50, 0.34)');
  underNose.addColorStop(1, 'rgba(112, 62, 50, 0)');
  ctx.fillStyle = underNose;
  ctx.fillRect(cx - 50, 570, 100, 50);

  // Philtrum crease
  ctx.fillStyle = 'rgba(118, 72, 60, 0.24)';
  ctx.fillRect(cx - 6, 598, 12, 34);

  // Expressive Eye Sockets + Eyes
  const drawEye = (ex: number, ey: number, flip: number) => {
    // Upper socket shadow
    const sock = ctx.createRadialGradient(ex, ey - 10, 8, ex, ey - 8, 52);
    sock.addColorStop(0, 'rgba(104, 58, 48, 0.36)');
    sock.addColorStop(1, 'rgba(104, 58, 48, 0)');
    ctx.fillStyle = sock;
    ctx.fillRect(ex - 65, ey - 65, 130, 110);

    // Sclera
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - 36 * flip, ey + 2);
    ctx.quadraticCurveTo(ex - 6 * flip, ey - 20, ex + 34 * flip, ey - 2);
    ctx.quadraticCurveTo(ex + 2 * flip, ey + 15, ex - 36 * flip, ey + 2);
    ctx.closePath();
    ctx.fillStyle = '#ece6e2';
    ctx.fill();
    ctx.clip();

    // Inner corner pink tear duct
    ctx.fillStyle = 'rgba(196, 112, 108, 0.7)';
    ctx.beginPath();
    ctx.arc(ex - 32 * flip, ey + 2, 7, 0, Math.PI * 2);
    ctx.fill();

    // Dark brown iris
    const iris = ctx.createRadialGradient(ex, ey - 1, 2, ex, ey, 16);
    iris.addColorStop(0, '#100c0b');
    iris.addColorStop(0.55, '#2b1b15');
    iris.addColorStop(0.88, '#3f281f');
    iris.addColorStop(1, '#130c09');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(ex, ey - 1, 15.5, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#070505';
    ctx.beginPath();
    ctx.arc(ex, ey - 1, 7, 0, Math.PI * 2);
    ctx.fill();

    // Catchlight glint
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(ex - 5, ey - 6, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(ex + 5, ey + 4, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp upper lash line
    ctx.strokeStyle = '#1c1210';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 37 * flip, ey + 2);
    ctx.quadraticCurveTo(ex - 5 * flip, ey - 22, ex + 36 * flip, ey - 3);
    ctx.stroke();

    // Double eyelid crease
    ctx.strokeStyle = 'rgba(98, 56, 46, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 30 * flip, ey - 10);
    ctx.quadraticCurveTo(ex - 2 * flip, ey - 30, ex + 32 * flip, ey - 12);
    ctx.stroke();

    // Lower lash subtle shadow
    ctx.strokeStyle = 'rgba(110, 66, 56, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex - 26 * flip, ey + 7);
    ctx.quadraticCurveTo(ex, ey + 15, ex + 26 * flip, ey + 3);
    ctx.stroke();
  };

  // Viewer left eye (character's right eye) and viewer right eye
  drawEye(cx - 72, 474, -1);
  drawEye(cx + 72, 474, 1);

  // Focused furrowed eyebrows matching reference
  const drawBrow = (bx: number, by: number, flip: number) => {
    ctx.save();
    ctx.fillStyle = '#241816';
    ctx.beginPath();
    ctx.moveTo(bx - 48 * flip, by + 10);
    ctx.quadraticCurveTo(bx - 2 * flip, by - 14, bx + 48 * flip, by - 6);
    ctx.quadraticCurveTo(bx + 12 * flip, by + 6, bx - 44 * flip, by + 22);
    ctx.closePath();
    ctx.fill();

    // Individual hair strokes
    ctx.strokeStyle = '#140c0b';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const sx = bx + (-42 + t * 84) * flip;
      const sy = by + (14 - t * 14);
      ctx.beginPath();
      ctx.moveTo(sx, sy + 6);
      ctx.lineTo(sx + 6 * flip, sy - 7);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawBrow(cx - 68, 434, -1);
  drawBrow(cx + 68, 434, 1);

  // Subtle frown furrow between brows
  ctx.strokeStyle = 'rgba(118, 66, 54, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 14, 424);
  ctx.quadraticCurveTo(cx - 10, 444, cx - 15, 456);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 14, 424);
  ctx.quadraticCurveTo(cx + 10, 444, cx + 15, 456);
  ctx.stroke();

  // Slightly parted natural rosy lips matching reference
  const ly = 656;
  // Upper lip
  ctx.fillStyle = '#b9746f';
  ctx.beginPath();
  ctx.moveTo(cx - 46, ly + 2);
  ctx.quadraticCurveTo(cx - 22, ly - 15, cx - 5, ly - 10);
  ctx.lineTo(cx, ly - 7);
  ctx.lineTo(cx + 5, ly - 10);
  ctx.quadraticCurveTo(cx + 22, ly - 15, cx + 46, ly + 2);
  ctx.quadraticCurveTo(cx + 15, ly - 3, cx, ly + 1);
  ctx.quadraticCurveTo(cx - 15, ly - 3, cx - 46, ly + 2);
  ctx.closePath();
  ctx.fill();

  // Parted inner mouth shadow + hint of teeth
  ctx.fillStyle = '#331518';
  ctx.beginPath();
  ctx.moveTo(cx - 32, ly + 2);
  ctx.quadraticCurveTo(cx, ly - 2, cx + 32, ly + 2);
  ctx.quadraticCurveTo(cx, ly + 13, cx - 32, ly + 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(235, 224, 218, 0.72)';
  ctx.beginPath();
  ctx.roundRect(cx - 16, ly + 1, 32, 4.5, 2);
  ctx.fill();

  // Lower lip
  const lowerLipGrad = ctx.createLinearGradient(cx, ly + 4, cx, ly + 28);
  lowerLipGrad.addColorStop(0, '#be7873');
  lowerLipGrad.addColorStop(0.55, '#c98882');
  lowerLipGrad.addColorStop(1, '#a86963');
  ctx.fillStyle = lowerLipGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 40, ly + 4);
  ctx.quadraticCurveTo(cx, ly + 28, cx + 40, ly + 4);
  ctx.quadraticCurveTo(cx, ly + 12, cx - 40, ly + 4);
  ctx.closePath();
  ctx.fill();

  // Lower lip gloss highlight
  ctx.fillStyle = 'rgba(255, 226, 220, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, ly + 14, 15, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chin dimple shadow
  const chinShade = ctx.createRadialGradient(cx, ly + 36, 4, cx, ly + 36, 36);
  chinShade.addColorStop(0, 'rgba(116, 68, 56, 0.28)');
  chinShade.addColorStop(1, 'rgba(116, 68, 56, 0)');
  ctx.fillStyle = chinShade;
  ctx.fillRect(cx - 50, ly + 20, 100, 48);

  return canvas;
}

function createFictorLogoCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // Subtle dark patch backing so wolf pops cleanly on satin black jacket
  const cx = 256;
  const cy = 200;

  // Lime-gold jagged crown perched slightly tilted on wolf's head
  ctx.save();
  ctx.translate(cx + 16, 86);
  ctx.rotate(0.14);
  ctx.fillStyle = '#9aa84f';
  ctx.strokeStyle = '#181a14';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-42, 22);
  ctx.lineTo(-52, -24);
  ctx.lineTo(-18, 2);
  ctx.lineTo(0, -34);
  ctx.lineTo(18, 2);
  ctx.lineTo(50, -24);
  ctx.lineTo(42, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Fierce black/white/red angular wolf mascot silhouette
  ctx.save();
  ctx.translate(cx, cy);

  // White outer contour
  ctx.fillStyle = '#eef1f4';
  ctx.beginPath();
  ctx.moveTo(-105, -18); // Left cheek spike
  ctx.lineTo(-112, -108); // Left ear tip
  ctx.lineTo(-48, -68); // Top forehead
  ctx.lineTo(0, -82);
  ctx.lineTo(46, -68);
  ctx.lineTo(108, -112); // Right ear tip
  ctx.lineTo(104, -14); // Right cheek spike
  ctx.lineTo(118, 28);
  ctx.lineTo(76, 62);
  ctx.lineTo(58, 108);
  ctx.lineTo(0, 128);
  ctx.lineTo(-58, 108);
  ctx.lineTo(-76, 62);
  ctx.lineTo(-118, 28);
  ctx.closePath();
  ctx.fill();

  // Inner black wolf mask
  ctx.fillStyle = '#111216';
  ctx.beginPath();
  ctx.moveTo(-88, -10);
  ctx.lineTo(-92, -88);
  ctx.lineTo(-42, -54);
  ctx.lineTo(0, -68);
  ctx.lineTo(42, -54);
  ctx.lineTo(88, -90);
  ctx.lineTo(86, -8);
  ctx.lineTo(98, 24);
  ctx.lineTo(64, 52);
  ctx.lineTo(44, 96);
  ctx.lineTo(0, 112);
  ctx.lineTo(-44, 96);
  ctx.lineTo(-64, 52);
  ctx.lineTo(-98, 24);
  ctx.closePath();
  ctx.fill();

  // Cheekbone white slash accents
  ctx.fillStyle = '#eef1f4';
  ctx.beginPath();
  ctx.moveTo(-74, 18);
  ctx.lineTo(-34, 4);
  ctx.lineTo(-20, 44);
  ctx.lineTo(-56, 62);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(74, 18);
  ctx.lineTo(34, 4);
  ctx.lineTo(20, 44);
  ctx.lineTo(56, 62);
  ctx.closePath();
  ctx.fill();

  // Red fierce ear inner + forehead slash
  ctx.fillStyle = '#dc1e32';
  ctx.beginPath();
  ctx.moveTo(-82, -74);
  ctx.lineTo(-50, -48);
  ctx.lineTo(-76, -24);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(80, -76);
  ctx.lineTo(50, -48);
  ctx.lineTo(74, -24);
  ctx.closePath();
  ctx.fill();

  // Fierce eyes (crimson/white sharp triangles)
  ctx.fillStyle = '#eef1f4';
  ctx.beginPath();
  ctx.moveTo(-58, -14);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-42, 10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#dc1e32';
  ctx.beginPath();
  ctx.moveTo(58, -14);
  ctx.lineTo(14, 0);
  ctx.lineTo(42, 10);
  ctx.closePath();
  ctx.fill();

  // Wolf nose & snarling jaw
  ctx.fillStyle = '#eef1f4';
  ctx.beginPath();
  ctx.moveTo(-18, 42);
  ctx.lineTo(18, 42);
  ctx.lineTo(0, 68);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#111216';
  ctx.beginPath();
  ctx.moveTo(-12, 46);
  ctx.lineTo(12, 46);
  ctx.lineTo(0, 62);
  ctx.closePath();
  ctx.fill();

  // Sharp fangs
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-24, 76);
  ctx.lineTo(-14, 96);
  ctx.lineTo(-6, 78);
  ctx.lineTo(6, 78);
  ctx.lineTo(14, 96);
  ctx.lineTo(24, 76);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Bold white distressed italic "FICTOR" wordmark below wolf
  ctx.save();
  ctx.translate(cx, 412);
  ctx.transform(1, -0.06, -0.18, 1, 0, 0);
  ctx.font = '900 108px "Outfit", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0f1014';
  ctx.strokeText('FICTOR', 0, 0);
  ctx.fillStyle = '#f4f6f9';
  ctx.fillText('FICTOR', 0, 0);
  ctx.restore();

  return canvas;
}

function createSleeveStripeCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(512, 256);
  // Base jacket black nylon
  ctx.fillStyle = '#121418';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle satin diagonal weave
  const rand = seededRand(99);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rand() * 512, rand() * 256, 3, 1);
  }

  // Twin racing track stripes running horizontally along U (matching red/green/white reference!)
  const mid = 128;
  // Crisp white outer piping
  ctx.fillStyle = '#d9dce3';
  ctx.fillRect(0, mid - 58, 512, 5);
  ctx.fillRect(0, mid + 53, 512, 5);

  // Deep crimson red upper stripe
  ctx.fillStyle = '#b91c2b';
  ctx.fillRect(0, mid - 50, 512, 42);

  // Dark seam divider
  ctx.fillStyle = '#101216';
  ctx.fillRect(0, mid - 8, 512, 16);

  // Emerald green lower stripe
  ctx.fillStyle = '#1d7548';
  ctx.fillRect(0, mid + 8, 512, 42);

  return canvas;
}

function createJacketFabricCanvas(): [HTMLCanvasElement, HTMLCanvasElement] {
  const [colorC, cCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);

  cCtx.fillStyle = '#13151a';
  cCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  // Fine satin nylon ripstop micro-grid
  for (let y = 0; y < 512; y += 4) {
    cCtx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.04)';
    cCtx.fillRect(0, y, 512, 2);
    bCtx.fillStyle = y % 8 === 0 ? '#8c8c8c' : '#747474';
    bCtx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 4) {
    cCtx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.03)';
    cCtx.fillRect(x, 0, 2, 512);
  }

  // Organic diagonal fabric creases
  const rand = seededRand(101);
  for (let i = 0; i < 18; i++) {
    const x1 = rand() * 512;
    const y1 = rand() * 512;
    const x2 = x1 + (rand() - 0.5) * 260;
    const y2 = y1 + (rand() - 0.5) * 180;
    const g = bCtx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, 'rgba(128,128,128,0)');
    g.addColorStop(0.45, 'rgba(190,190,190,0.22)');
    g.addColorStop(0.55, 'rgba(65,65,65,0.22)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.strokeStyle = g;
    bCtx.lineWidth = 14 + rand() * 18;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  return [colorC, bumpC];
}

function createRibKnitBumpCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x += 8) {
    const g = ctx.createLinearGradient(x, 0, x + 8, 0);
    g.addColorStop(0, '#444444');
    g.addColorStop(0.5, '#dcdcdc');
    g.addColorStop(1, '#444444');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 8, 256);
  }
  return canvas;
}

function drawDenimRip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  showSkin: boolean,
  hasInnerStrap: boolean,
  seed: number,
) {
  const rand = seededRand(seed);

  // Dark frayed outer shadow
  ctx.fillStyle = '#090a0c';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.54, h * 0.56, (rand() - 0.5) * 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Inner exposed cutout (warm skin or dark shadow interior)
  ctx.save();
  ctx.beginPath();
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const jx = Math.cos(ang) * w * (0.44 + (rand() - 0.5) * 0.12);
    const jy = Math.sin(ang) * h * (0.42 + (rand() - 0.5) * 0.18);
    if (i === 0) ctx.moveTo(x + jx, y + jy);
    else ctx.lineTo(x + jx, y + jy);
  }
  ctx.closePath();
  ctx.fillStyle = showSkin ? '#caa089' : '#25262b';
  ctx.fill();
  ctx.clip();

  if (showSkin) {
    const sk = ctx.createLinearGradient(x, y - h * 0.5, x, y + h * 0.5);
    sk.addColorStop(0, '#8d6654');
    sk.addColorStop(0.45, '#d7ab92');
    sk.addColorStop(0.85, '#bd8f78');
    sk.addColorStop(1, '#7a5748');
    ctx.fillStyle = sk;
    ctx.fillRect(x - w, y - h, w * 2, h * 2);
  }

  if (hasInnerStrap) {
    // Dark knee underlay patch/strap matching the reference left knee rip!
    ctx.fillStyle = '#121316';
    ctx.fillRect(x - w * 0.6, y - h * 0.24, w * 1.2, h * 0.34);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.6, y - h * 0.22);
    ctx.lineTo(x + w * 0.6, y - h * 0.22);
    ctx.stroke();
  }
  ctx.restore();

  // Authentic frayed white horizontal cotton weft threads across rip edges
  for (let i = 0; i < Math.max(6, Math.floor(h / 5)); i++) {
    const ty = y - h * 0.4 + (i / Math.max(1, Math.floor(h / 5))) * h * 0.8 + (rand() - 0.5) * 4;
    ctx.strokeStyle = `rgba(214, 214, 218, ${0.4 + rand() * 0.45})`;
    ctx.lineWidth = 1.2 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x - w * (0.48 + rand() * 0.08), ty);
    if (rand() > 0.42 || !showSkin) {
      ctx.quadraticCurveTo(x, ty + (rand() - 0.5) * 6, x + w * (0.48 + rand() * 0.08), ty + (rand() - 0.5) * 4);
    } else {
      ctx.lineTo(x - w * 0.22, ty + (rand() - 0.5) * 5);
    }
    ctx.stroke();
  }

  // Frayed border halo
  ctx.strokeStyle = 'rgba(182, 182, 188, 0.52)';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.48, h * 0.46, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function createJeansTextureSet(): {
  left: HTMLCanvasElement;
  right: HTMLCanvasElement;
  back: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const buildLeg = (side: 'left' | 'right' | 'back') => {
    const [c, ctx] = makeCanvas(512, 1024);
    // Rich dark charcoal washed denim base matching reference
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#0c0d10');
    grad.addColorStop(0.28, '#17191d');
    grad.addColorStop(0.5, '#25282e'); // Soft front wash highlight
    grad.addColorStop(0.72, '#16181c');
    grad.addColorStop(1, '#0b0c0f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 1024);

    // Diagonal twill weave grain
    const rand = seededRand(side === 'left' ? 21 : side === 'right' ? 37 : 53);
    for (let i = 0; i < 18000; i++) {
      const x = rand() * 512;
      const y = rand() * 1024;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, y, 2, 5);
    }

    // Thigh fade whiskers & knee creases
    const kneeFade = ctx.createRadialGradient(256, 480, 26, 256, 480, 175);
    kneeFade.addColorStop(0, 'rgba(110, 114, 124, 0.22)');
    kneeFade.addColorStop(1, 'rgba(110, 114, 124, 0)');
    ctx.fillStyle = kneeFade;
    ctx.fillRect(0, 260, 512, 460);

    // Horizontal stacked creases near ankle (bottom of UV)
    for (let i = 0; i < 9; i++) {
      const y = 740 + i * 32;
      const crease = ctx.createLinearGradient(0, y - 10, 0, y + 10);
      crease.addColorStop(0, 'rgba(0,0,0,0)');
      crease.addColorStop(0.5, 'rgba(0,0,0,0.52)');
      crease.addColorStop(1, 'rgba(255,255,255,0.05)');
      ctx.fillStyle = crease;
      ctx.fillRect(0, y - 10, 512, 20);
    }

    // Side seam double stitching
    ctx.strokeStyle = 'rgba(92, 96, 104, 0.35)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(24, 1024);
    ctx.moveTo(488, 0);
    ctx.lineTo(488, 1024);
    ctx.stroke();
    ctx.setLineDash([]);

    // Front distressed rips placed cleanly on lower/upper segments matching the reference!
    if (side === 'right') {
      // Character's RIGHT leg (-X, viewer's left)
      drawDenimRip(ctx, 232, 230, 88, 30, false, false, 11);
      drawDenimRip(ctx, 214, 420, 74, 34, true, false, 12);
      drawDenimRip(ctx, 256, 760, 148, 110, true, false, 13);
    } else if (side === 'left') {
      // Character's LEFT leg (+X, viewer's right)
      drawDenimRip(ctx, 286, 480, 96, 36, false, false, 21);
      drawDenimRip(ctx, 258, 760, 148, 110, true, true, 22);
    }

    return c;
  };

  const [bump, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  const rand = seededRand(88);
  for (let i = 0; i < 18000; i++) {
    const v = 90 + Math.floor(rand() * 76);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(rand() * 512, rand() * 512, 2, 4);
  }

  return {
    left: buildLeg('left'),
    right: buildLeg('right'),
    back: buildLeg('back'),
    bump,
  };
}

function createBootLeatherBump(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(55);
  for (let i = 0; i < 4200; i++) {
    const v = 100 + Math.floor(rand() * 56);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 1.5 + rand() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createHairBump(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#606060';
  ctx.fillRect(0, 0, 256, 256);
  const rand = seededRand(77);
  for (let i = 0; i < 360; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 8 + rand() * 14;
    ctx.strokeStyle = rand() > 0.4 ? '#d4d4d4' : '#303030';
    ctx.lineWidth = 3 + rand() * 3;
    ctx.beginPath();
    ctx.arc(x, y, r, rand() * Math.PI, rand() * Math.PI + Math.PI * 1.5);
    ctx.stroke();
  }
  return canvas;
}

function createContactShadow(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.34)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function createFloorGrid(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(1024, 1024);
  ctx.fillStyle = '#15181e';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle architectural studio turntable radial rings
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 2;
  for (const r of [180, 320, 440, 496]) {
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine grid crosshair
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1.5;
  for (let p = 64; p < 1024; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  // Axis center ticks
  ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(512, 0);
  ctx.lineTo(512, 1024);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 512);
  ctx.lineTo(1024, 512);
  ctx.stroke();

  return canvas;
}

export function createCharacterTextures(maxAnisotropy: number): CharacterTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const [jacketC, jacketB] = createJacketFabricCanvas();
  const jeans = createJeansTextureSet();

  const faceMap = configureColorTex(createFaceCanvas(), aniso);
  const skinBump = configureDataTex(createBootLeatherBump(), aniso);
  const jacketFabricMap = configureColorTex(jacketC, aniso);
  jacketFabricMap.wrapS = jacketFabricMap.wrapT = THREE.RepeatWrapping;
  jacketFabricMap.repeat.set(2, 2);

  const jacketBump = configureDataTex(jacketB, aniso);
  jacketBump.wrapS = jacketBump.wrapT = THREE.RepeatWrapping;
  jacketBump.repeat.set(2, 2);

  const ribKnitBump = configureDataTex(createRibKnitBumpCanvas(), aniso);
  ribKnitBump.wrapS = ribKnitBump.wrapT = THREE.RepeatWrapping;
  ribKnitBump.repeat.set(6, 1);

  const sleeveStripeMap = configureColorTex(createSleeveStripeCanvas(), aniso);
  const fictorLogoMap = configureColorTex(createFictorLogoCanvas(), aniso);

  const jeansLeftMap = configureColorTex(jeans.left, aniso);
  const jeansRightMap = configureColorTex(jeans.right, aniso);
  const jeansBackMap = configureColorTex(jeans.back, aniso);
  const jeansBump = configureDataTex(jeans.bump, aniso);
  jeansBump.wrapS = jeansBump.wrapT = THREE.RepeatWrapping;
  jeansBump.repeat.set(2, 4);

  const bootLeatherBump = configureDataTex(createBootLeatherBump(), aniso);
  const hairBump = configureDataTex(createHairBump(), aniso);
  hairBump.wrapS = hairBump.wrapT = THREE.RepeatWrapping;

  const contactShadowMap = configureColorTex(createContactShadow(), 1);
  const floorGridMap = configureColorTex(createFloorGrid(), aniso);

  return {
    faceMap,
    skinBump,
    jacketFabricMap,
    jacketBump,
    ribKnitBump,
    sleeveStripeMap,
    fictorLogoMap,
    jeansLeftMap,
    jeansRightMap,
    jeansBump,
    jeansBackMap,
    bootLeatherBump,
    hairBump,
    contactShadowMap,
    floorGridMap,
    dispose: () => {
      faceMap.dispose();
      skinBump.dispose();
      jacketFabricMap.dispose();
      jacketBump.dispose();
      ribKnitBump.dispose();
      sleeveStripeMap.dispose();
      fictorLogoMap.dispose();
      jeansLeftMap.dispose();
      jeansRightMap.dispose();
      jeansBump.dispose();
      jeansBackMap.dispose();
      bootLeatherBump.dispose();
      hairBump.dispose();
      contactShadowMap.dispose();
      floorGridMap.dispose();
    },
  };
}
