/**
 * Hides what is behind a person, on this device alone. It gets one picture of the camera after another and gives each back with the room blurred or replaced.
 * The program that finds the person (MediaPipe, Apache 2.0) expects a web page around it, so the few things it looks for stand here in place of one.
 */
self.window = self;
self.document = {
  currentScript: null, body: { appendChild: (e) => { try { importScripts(e.src); e.on.load(); } catch { e.on.error(); } } }, addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null,
  createElement: (kind) => (kind === 'canvas' ? new OffscreenCanvas(1, 1) : { on: {}, setAttribute(name, value) { this[name] = value; }, addEventListener(name, f) { this.on[name] = f; } }),
};
const HOME = self.location.pathname.replace(/[^/]*$/, ''), W = 256, H = 144, EVERY = 45;
let finder, mask = null, how = { kind: 'soft' }, picture = null, last = 0, times = [], simple = false;
const canvases = {}, plain = (name, w, h) => { const c = (canvases[name] ??= new OffscreenCanvas(w, h)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.imageSmoothingQuality = 'high'; return [c, g]; };

/** What stands behind the person. */
function behind(g, frame, w, h) {
  if (how.kind === 'own' && picture) { const k = Math.max(w / picture.width, h / picture.height); g.drawImage(picture, (w - picture.width * k) / 2, (h - picture.height * k) / 2, picture.width * k, picture.height * k); return; }
  if (how.kind === 'navy' || how.kind === 'green' || how.kind === 'own') { const p = g.createLinearGradient(0, 0, w, h), [a, b] = how.kind === 'green' ? ['#2c9a62', '#0f4d2e'] : ['#1f3d73', '#0a1833']; p.addColorStop(0, a); p.addColorStop(1, b); g.fillStyle = p; g.fillRect(0, 0, w, h); return; }
  // Smaller and larger again: that alone blurs, also in browsers that cannot do it by themselves.
  const by = how.kind === 'strong' ? 22 : 10, [a, x] = plain('small', Math.max(8, Math.round(w / by)), Math.max(6, Math.round(h / by))); x.drawImage(frame, 0, 0, a.width, a.height); const [b, y] = plain('middle', Math.round(w / 4), Math.round(h / 4)); if ('filter' in y) y.filter = `blur(${how.kind === 'strong' ? 5 : 2}px)`; y.drawImage(a, -8, -8, b.width + 16, b.height + 16); g.drawImage(b, 0, 0, w, h);
}
async function dress(frame) {
  const w = frame.width, h = frame.height, [, small] = plain('look', W, H); small.drawImage(frame, 0, 0, W, H); const begun = performance.now(); await finder.send({ image: canvases.look }); times.push(performance.now() - begun);
  // Without a good graphics card the simple way is several times faster.
  if (times.length === 12) { const usual = [...times].sort((a, b) => a - b)[6]; if (!simple && usual > 40) { simple = true; finder.setOptions({ useCpuInference: true }); } times = []; }
  const [c, g] = plain('out', w, h); g.clearRect(0, 0, w, h); if (mask) { g.drawImage(mask, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.drawImage(frame, 0, 0); g.globalCompositeOperation = 'destination-over'; } behind(g, frame, w, h); return c.transferToImageBitmap();
}
self.onmessage = async ({ data }) => {
  try {
    if (data.start) {
      simple = data.simple; importScripts(`${HOME}selfie_segmentation.js`); finder = new self.SelfieSegmentation({ locateFile: (f) => HOME + f }); finder.setOptions({ modelSelection: 1, selfieMode: false, useCpuInference: simple }); finder.onResults((r) => { mask?.close?.(); mask = r.segmentationMask; }); await finder.initialize(); self.postMessage({ next: true });
    } else if (data.how) { picture = data.how.picture ?? null; how = data.how; }
    else if (data.frame) { const done = await dress(data.frame); data.frame.close(); self.postMessage({ done }, [done]); const wait = Math.max(0, last + EVERY - performance.now()); setTimeout(() => { last = performance.now(); self.postMessage({ next: true }); }, wait); }
    else if (data.later) setTimeout(() => self.postMessage({ next: true }), 100);
  } catch (e) { self.postMessage({ failed: String(e) }); }
};
