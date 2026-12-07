import { renderPosterToCanvas } from './posterRenderer.js';
const getJSZip = () => window.JSZip;
export function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function canvasToBlob(canvas, format) {
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob)
                resolve(blob);
            else
                reject(new Error('Gagal mengonversi canvas ke gambar.'));
        }, mime, 0.95);
    });
}
export function buildCaptionTxt(ai, poster, brandKit, carousel, designMode) {
    const lines = [
        `=== PAKET KONTEN SIAP POSTING ===`,
        `Desa: ${brandKit.villageName}`,
        `Tanggal: ${poster.dateLabel || new Date().toLocaleDateString('id-ID')}`,
        ``,
        `--- JUDUL KONTEN ---`,
        ai?.posterTitle || poster.title,
        ``,
        `--- RINGKASAN BERITA ---`,
        ai?.newsSummary || poster.subtitle,
        ``,
        `--- CAPTION INSTAGRAM ---`,
        ai?.captionInstagram || `${poster.title}\n\n${poster.subtitle}`,
        ``,
        `--- CAPTION FACEBOOK ---`,
        ai?.captionFacebook || `${poster.title}\n\n${poster.subtitle}`,
        ``,
        `--- KETERANGAN FOTO ---`,
        ai?.photoCaption || `Dokumentasi ${brandKit.villageName}`,
        ``,
        `--- HASHTAG ---`,
        ai?.hashtags || '#InfoDesa #DesaMaju',
    ];
    if (designMode === 'carousel' && carousel && carousel.slides.length > 0) {
        lines.push(``, `--- SLIDE CAROUSEL (${carousel.slides.length} SLIDE) ---`, ...carousel.slides.map((s, i) => `Slide ${i + 1} [${s.badgeText || 'INFO'}]: ${s.title} — ${s.subtitle}`));
    }
    if (ai?.reelsConcept) {
        lines.push(``, `--- KONSEP REELS ---`, `Hook: ${ai.reelsConcept.hook}`, ...ai.reelsConcept.slides.map((s, i) => `Slide ${i + 1} (${s.durationSec}s): ${s.headline} — ${s.subtitle}`), `Outro CTA: ${ai.reelsConcept.outroCta}`);
    }
    return lines.join('\n');
}
async function renderCarouselBlobs(params) {
    const { carousel, posterState, brandKit, templates, formats } = params;
    const offscreen = document.createElement('canvas');
    const results = [];
    const total = carousel.slides.length;
    for (let i = 0; i < total; i++) {
        const slide = carousel.slides[i];
        const tpl = templates.find((t) => t.id === slide.templateId) || templates[0];
        const slidePoster = {
            ...posterState,
            templateId: slide.templateId || posterState.templateId,
            badgeText: slide.badgeText,
            title: slide.title,
            subtitle: slide.subtitle,
            dateLabel: slide.dateLabel,
            photoUrl: slide.photoUrl,
            photoOffsetX: slide.photoOffsetX ?? 0,
            photoOffsetY: slide.photoOffsetY ?? 0,
            photoZoom: slide.photoZoom ?? 1,
        };
        await renderPosterToCanvas(offscreen, slidePoster, brandKit, tpl, {
            current: i + 1,
            total,
            showSlideNumber: carousel.showSlideNumber,
        });
        const num = String(i + 1).padStart(2, '0');
        for (const fmt of formats) {
            const blob = await canvasToBlob(offscreen, fmt);
            results.push({ filename: `slide-${num}.${fmt}`, blob });
        }
    }
    return results;
}
export async function downloadCarouselZip(params) {
    const { carousel, posterState, brandKit, templates, baseFilename, format = 'png', } = params;
    const JSZip = getJSZip();
    const zip = new JSZip();
    const safeBase = baseFilename.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase() || 'carousel-desa';
    const formats = format === 'both' ? ['png', 'jpg'] : [format];
    const files = await renderCarouselBlobs({
        carousel,
        posterState,
        brandKit,
        templates,
        formats,
    });
    for (const f of files) {
        zip.file(`${safeBase}-${f.filename}`, f.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, `${safeBase}-carousel.zip`);
}
export async function downloadZipPackage(params) {
    const { posterCanvas, reelsBlob, reelsExt = 'mp4', aiContent, posterState, brandKit, baseFilename, designMode = 'single', carousel, templates = [], } = params;
    const JSZip = getJSZip();
    const zip = new JSZip();
    const safeBase = baseFilename.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase() || 'konten-desa-tobadak';
    if (designMode === 'carousel' && carousel && carousel.slides.length > 0) {
        const files = await renderCarouselBlobs({
            carousel,
            posterState,
            brandKit,
            templates,
            formats: ['png', 'jpg'],
        });
        for (const f of files) {
            zip.file(`carousel/${safeBase}-${f.filename}`, f.blob);
        }
    }
    else if (posterCanvas) {
        const pngBlob = await canvasToBlob(posterCanvas, 'png');
        const jpgBlob = await canvasToBlob(posterCanvas, 'jpg');
        zip.file(`${safeBase}-konten.png`, pngBlob);
        zip.file(`${safeBase}-konten.jpg`, jpgBlob);
    }
    if (reelsBlob) {
        zip.file(`${safeBase}-reels.${reelsExt}`, reelsBlob);
    }
    const txt = buildCaptionTxt(aiContent, posterState, brandKit, carousel, designMode);
    zip.file(`${safeBase}-caption.txt`, txt);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, `${safeBase}-paket-konten.zip`);
}
