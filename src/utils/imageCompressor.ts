// Keep inline photos small enough for the shared catalog snapshot.
export async function compressImage(file: File): Promise<string> {
  if (file.size > 15000000) throw new Error('Choose a photo smaller than 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing unavailable.');
    for (const edge of [900, 720, 560, 400]) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.55]) {
        const data = canvas.toDataURL('image/webp', quality);
        if (data.startsWith('data:image/') && data.length < 145000) return data;
      }
    }
    throw new Error('Photo too large. Try a smaller image.');
  } finally { URL.revokeObjectURL(url); }
}
