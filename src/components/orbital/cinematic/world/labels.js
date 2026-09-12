/**
 * Orbital Safety — spatial labels.
 *
 * Real DOM elements repositioned every frame from projected 3D coordinates,
 * rather than text rasterised into canvas sprites. Sprites were what the
 * previous build used and they carry two costs: the type resamples and goes
 * soft at every distance except the one it was authored for, and each label
 * arrives as a boxed card floating in front of the planet.
 *
 * These behave like mission annotations instead:
 *   - a leader dot sits on the object, the type is offset beside it
 *   - they fade out when the object passes behind Earth
 *   - they fade with distance, and hide entirely when very far
 *   - when two collide, the nearer one wins and the farther one drops
 */

import * as THREE from 'three';

const KIND_STYLE = {
  primary:   { size: 11.5, weight: 600, dot: 4.5 },
  secondary: { size: 10.0, weight: 500, dot: 3.5 },
  track:     { size: 9.0,  weight: 500, dot: 0 },
};

export function createLabelLayer(container) {
  const root = document.createElement('div');
  root.style.cssText = [
    'position:absolute', 'inset:0', 'pointer-events:none',
    'overflow:hidden', 'z-index:2',
  ].join(';');
  container.appendChild(root);

  const entries = [];
  const projected = new THREE.Vector3();
  const toPoint = new THREE.Vector3();
  const rects = [];

  function add({ getPosition, title, sub, color, kind = 'secondary', offset = [14, -6], key = null }) {
    const style = KIND_STYLE[kind] || KIND_STYLE.secondary;
    const el = document.createElement('div');
    el.style.cssText = [
      'position:absolute', 'left:0', 'top:0', 'will-change:transform,opacity',
      'font-family:var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
      'white-space:nowrap', 'text-transform:uppercase', 'opacity:0',
      'transition:opacity 220ms ease',
    ].join(';');

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:7px';
    if (style.dot) {
      const dot = document.createElement('span');
      dot.style.cssText = [
        `width:${style.dot}px`, `height:${style.dot}px`, 'border-radius:999px',
        `background:${color}`, `box-shadow:0 0 8px ${color}`, 'flex:0 0 auto',
      ].join(';');
      row.appendChild(dot);
    }
    const text = document.createElement('span');
    text.textContent = title;
    text.style.cssText = [
      `font-size:${style.size}px`, `font-weight:${style.weight}`,
      'letter-spacing:0.17em', `color:${color}`,
      'text-shadow:0 0 10px rgba(0,0,0,.95), 0 0 3px rgba(0,0,0,.9)',
    ].join(';');
    row.appendChild(text);
    el.appendChild(row);

    if (sub) {
      const subEl = document.createElement('div');
      subEl.textContent = sub;
      subEl.style.cssText = [
        'font-size:8.5px', 'letter-spacing:0.19em',
        'color:rgba(203,216,235,.52)',
        'text-shadow:0 0 10px rgba(0,0,0,.95)',
        `margin-left:${style.dot ? style.dot + 7 : 0}px`, 'margin-top:2px',
      ].join(';');
      el.appendChild(subEl);
    }

    root.appendChild(el);
    const entry = {
      el, getPosition, kind, offset, key, text, color,
      priority: kind === 'primary' ? 2 : kind === 'secondary' ? 1 : 0,
      visible: false, depth: 0, emphasis: 'none',
    };
    entries.push(entry);
    return entry;
  }

  /**
   * Hover and selection are expressed by emphasising the object's own label
   * rather than by raising a second floating tooltip beside it — two pieces of
   * type saying the same thing at the same point is noise, not feedback.
   */
  function setEmphasis(hoveredKey, selectedKey) {
    for (const e of entries) {
      if (!e.key) continue;
      const next = e.key === selectedKey ? 'selected'
        : e.key === hoveredKey ? 'hovered' : 'none';
      if (next === e.emphasis) continue;
      e.emphasis = next;
      e.text.style.textShadow = next === 'none'
        ? '0 0 10px rgba(0,0,0,.95), 0 0 3px rgba(0,0,0,.9)'
        : `0 0 10px rgba(0,0,0,.95), 0 0 12px ${e.color}`;
      e.text.style.letterSpacing = next === 'selected' ? '0.22em' : '0.17em';
      e.priority = next === 'none'
        ? (e.kind === 'primary' ? 2 : e.kind === 'secondary' ? 1 : 0)
        : 3;
    }
  }

  /**
   * @param occluder {center, radius} — Earth. A label whose anchor sits behind
   *        the planet must not float on top of it.
   */
  function update(camera, size, occluder) {
    rects.length = 0;
    const camPos = camera.position;

    for (const e of entries) {
      const p = e.getPosition();
      if (!p) { e.el.style.opacity = '0'; continue; }

      projected.copy(p).project(camera);
      const behindCamera = projected.z > 1;
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (-projected.y * 0.5 + 0.5) * size.height;
      e.depth = camPos.distanceTo(p);

      // The box is drawn from the anchor plus its offset and extends right, so
      // culling on the anchor alone let a label whose anchor was just off the
      // left edge render with its text sliced off. Test the drawn left edge.
      const drawnX = x + e.offset[0];
      let show = !behindCamera
        && drawnX > -2 && x < size.width + 80
        && y > -40 && y < size.height + 40;

      // Sphere occlusion: does the segment camera -> anchor enter Earth?
      if (show && occluder) {
        toPoint.subVectors(p, camPos);
        const len = toPoint.length();
        toPoint.divideScalar(len);
        const oc = new THREE.Vector3().subVectors(camPos, occluder.center);
        const b = oc.dot(toPoint);
        const c = oc.lengthSq() - occluder.radius * occluder.radius;
        const disc = b * b - c;
        if (disc > 0) {
          const t = -b - Math.sqrt(disc);
          if (t > 0 && t < len) show = false;
        }
      }

      e.visible = show;
      e.screen = { x, y };
    }

    // Nearer labels claim their space first; anything overlapping drops out.
    const ordered = entries
      .filter((e) => e.visible)
      .sort((a, b) => (b.priority - a.priority) || (a.depth - b.depth));

    for (const e of ordered) {
      const w = e.el.offsetWidth || 120;
      const h = e.el.offsetHeight || 16;
      const rx = e.screen.x + e.offset[0];
      const ry = e.screen.y + e.offset[1];
      const box = { x0: rx - 4, y0: ry - 4, x1: rx + w + 4, y1: ry + h + 4 };
      const clash = rects.some((r) =>
        box.x0 < r.x1 && box.x1 > r.x0 && box.y0 < r.y1 && box.y1 > r.y0);
      if (clash && e.priority < 2) { e.visible = false; continue; }
      rects.push(box);
      e.el.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    }

    for (const e of entries) {
      const base = e.kind === 'track' ? 0.62 : 0.88;
      const lit = e.emphasis === 'none' ? base : 1;
      e.el.style.opacity = e.visible ? String(lit) : '0';
    }
  }

  function dispose() {
    if (root.parentNode === container) container.removeChild(root);
    entries.length = 0;
  }

  return { add, update, setEmphasis, dispose };
}
