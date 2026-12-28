// F3: скільки кадрів, яка відеокарта і що саме малюється. Друг може сфотографувати це й надіслати.
export function createStats(view, extra) {
  const gl = view.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), raw = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), gpu = raw.replace(/^ANGLE \((?:[^,]+, )?/, '').replace(/ (Direct3D|\(0x|vs_).*$/, '').replace(/\)$/, '').slice(0, 70);
  const box = document.createElement('pre'); box.style.cssText = 'position:fixed;right:12px;top:12px;margin:0;padding:10px 12px;z-index:50;border-radius:8px;background:rgb(16 20 22 / .88);color:#f1efe8;font:13px/1.45 ui-monospace,Consolas,monospace;pointer-events:none;white-space:pre-wrap;max-width:340px'; box.hidden = true; document.body.append(box);
  let last = performance.now(), n = 0, worst = 0, since = last, js = 0;
  addEventListener('keydown', (e) => { if (e.code === 'F3') { e.preventDefault(); box.hidden = !box.hidden; n = worst = js = 0; since = last = performance.now(); } });
  return {
    gpu, /** Браузер малює процесором: апаратне прискорення вимкнене або не працює. */ software: /swiftshader|llvmpipe|basic render|software/i.test(raw),
    frame(spent) {
      const now = performance.now(), d = now - last; last = now; if (box.hidden) return; n++; js += spent; worst = Math.max(worst, d); if (now - since < 700) return; const i = view.renderer.info.render, c = view.renderer.domElement;
      box.textContent = `${(n * 1000 / (now - since)).toFixed(0)} fps, найдовший кадр ${worst.toFixed(0)} мс\nпроцесор ${(js / n).toFixed(1)} мс на кадр\n${gpu}\nякість ${view.quality} ×${view.ratio}, ${c.width}×${c.height}\n${i.calls} викликів, ${(i.triangles / 1e6).toFixed(2)} млн трикутників${extra?.() ? '\n' + extra() : ''}`; n = worst = js = 0; since = now;
    },
  };
}
