// Faz a máscara da aura fora da thread principal: baixa a imagem (vem do cache do navegador),
// decodifica já reduzida para o tamanho da máscara, desenha num OffscreenCanvas e borra.
import { MASK_SIZE, maskFromPixels, maskPlacement } from './mask.ts';

self.onmessage = async (e: MessageEvent<{ id: number; url: string; pad: number }>) => {
  const { id, url, pad } = e.data;
  try {
    const blob = await (await fetch(url)).blob();
    const { inner, off } = maskPlacement(pad);
    // Decodificar direto no tamanho final evita guardar a imagem de 2048×2048 inteira
    const bitmap = await createImageBitmap(blob, {
      resizeWidth: inner,
      resizeHeight: inner,
      resizeQuality: 'high',
    });
    const canvas = new OffscreenCanvas(MASK_SIZE, MASK_SIZE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, off, off);
    bitmap.close();
    const data = maskFromPixels(ctx.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data);
    self.postMessage({ id, data }, { transfer: [data.buffer] });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
