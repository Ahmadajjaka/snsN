import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

export async function exportElementToPdf(element: HTMLElement, filename: string): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: '#FFFFFF',
    skipAutoScale: true,
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Failed to load rendered report image'));
    i.src = dataUrl;
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const imgWidthMm = usableWidth;
  const imgHeightMm = (img.height * imgWidthMm) / img.width;

  if (imgHeightMm <= usableHeight) {
    pdf.addImage(dataUrl, 'PNG', margin, margin, imgWidthMm, imgHeightMm, undefined, 'FAST');
  } else {
    const pxPerMm = img.width / imgWidthMm;
    const sliceHeightPx = Math.floor(usableHeight * pxPerMm);
    let offsetY = 0;
    let pageIdx = 0;

    while (offsetY < img.height) {
      const currentHeightPx = Math.min(sliceHeightPx, img.height - offsetY);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = currentHeightPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, offsetY, img.width, currentHeightPx, 0, 0, img.width, currentHeightPx);

      const pagePng = canvas.toDataURL('image/png');
      const sliceHeightMm = currentHeightPx / pxPerMm;
      if (pageIdx > 0) pdf.addPage();
      pdf.addImage(pagePng, 'PNG', margin, margin, imgWidthMm, sliceHeightMm, undefined, 'FAST');

      offsetY += currentHeightPx;
      pageIdx += 1;
    }
  }

  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  pdf.save(safeName);
}
