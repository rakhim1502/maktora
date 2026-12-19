import { encode } from 'uqr';

/** The QR matrix for a link: true = dark module. No quiet zone (the card adds its own). */
export function qrMatrix(text: string): boolean[][] {
  return encode(text, { ecc: 'M', border: 0 }).data;
}

/** One SVG path for every dark module, so the code stays crisp at any size. */
export function qrPath(matrix: boolean[][]): string {
  let d = '';
  matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    });
  });
  return d;
}

/**
 * The code alone as a PNG (black on white, 4-module quiet zone), for
 * "PNG yuklab olish" in the dashboard. Browser only.
 */
export async function qrPng(matrix: boolean[][], moduleSize = 16): Promise<Blob | null> {
  const quiet = 4;
  const modules = matrix.length + quiet * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = modules * moduleSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#292522';
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark)
        ctx.fillRect((x + quiet) * moduleSize, (y + quiet) * moduleSize, moduleSize, moduleSize);
    }),
  );
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
