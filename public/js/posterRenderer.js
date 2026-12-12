import { PLATFORM_PRESETS } from './constants.js';
const imageCache = new Map();
export function clearImageCache() {
    imageCache.clear();
}
export function resolveCorsSafeImageUrl(url) {
    if (!url)
        return '';
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/')) {
        return url;
    }
    return `/api/proxy-image?url=${encodeURIComponent(url)}`;
}
export function loadImage(url) {
    if (!url)
        return Promise.resolve(null);
    const safeUrl = resolveCorsSafeImageUrl(url);
    if (imageCache.has(safeUrl)) {
        return Promise.resolve(imageCache.get(safeUrl));
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            if (imageCache.size >= 30) {
                const oldestKey = imageCache.keys().next().value;
                if (oldestKey)
                    imageCache.delete(oldestKey);
            }
            imageCache.set(safeUrl, img);
            resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = safeUrl;
    });
}
function drawCoverImage(ctx, img, x, y, w, h, adjust) {
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    const zoom = Math.max(0.6, Math.min(2.5, adjust?.zoom ?? 1));
    const offsetX = Math.max(-100, Math.min(100, adjust?.offsetX ?? 0));
    const offsetY = Math.max(-100, Math.min(100, adjust?.offsetY ?? 0));
    // If user pans on an axis where cover-fit has 0 overflow at zoom=1, auto-boost scale slightly
    // or allow direct pixel pan so sliders ALWAYS move the photo without dead zones.
    let baseW = w;
    let baseH = h;
    if (imgRatio > boxRatio) {
        baseH = h;
        baseW = h * imgRatio;
    }
    else {
        baseW = w;
        baseH = w / imgRatio;
    }
    const drawW = baseW * zoom;
    const drawH = baseH * zoom;
    const overflowX = Math.abs(drawW - w) / 2;
    const overflowY = Math.abs(drawH - h) / 2;
    const panRangeX = Math.max(overflowX, w * 0.35);
    const panRangeY = Math.max(overflowY, h * 0.35);
    const centerX = x + (w - drawW) / 2;
    const centerY = y + (h - drawH) / 2;
    const drawX = centerX + (offsetX / 100) * panRangeX;
    const drawY = centerY + (offsetY / 100) * panRangeY;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    // Draw blurred/scaled backdrop fill first so zooming out or panning beyond edge never leaves blank void
    ctx.filter = 'blur(18px) brightness(0.55)';
    ctx.drawImage(img, x - 24, y - 24, w + 48, h + 48);
    ctx.filter = 'none';
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();
}
export function wrapText(ctx, text, maxWidth) {
    const paragraphs = String(text || '').split(/\r?\n/);
    const lines = [];
    for (const para of paragraphs) {
        const words = para.split(/[ \t]+/).filter(Boolean);
        if (words.length === 0) {
            if (lines.length > 0)
                lines.push('');
            continue;
        }
        let current = '';
        for (const word of words) {
            const test = current ? `${current} ${word}` : word;
            if (ctx.measureText(test).width <= maxWidth) {
                current = test;
                continue;
            }
            if (current) {
                lines.push(current);
                current = '';
            }
            if (ctx.measureText(word).width <= maxWidth) {
                current = word;
            }
            else {
                let chunk = '';
                for (const ch of word) {
                    const nextChunk = chunk + ch;
                    if (ctx.measureText(nextChunk).width <= maxWidth) {
                        chunk = nextChunk;
                    }
                    else {
                        if (chunk)
                            lines.push(chunk);
                        chunk = ch;
                    }
                }
                current = chunk;
            }
        }
        if (current)
            lines.push(current);
    }
    return lines;
}
/**
 * Secara otomatis menyesuaikan ukuran font & jumlah baris agar teks maksimal tampil
 * sesuai ruang vertikal & horizontal yang tersedia pada masing-masing template.
 */
function fitTextBlockToSpace({
    ctx,
    font,
    titleText,
    subText,
    maxWidth,
    maxHeight,
    baseTitleSize,
    baseSubSize,
    minTitleSize = Math.max(18, Math.round(baseTitleSize * 0.52)),
    minSubSize = Math.max(14, Math.round(baseSubSize * 0.56)),
    titleLineRatio = 1.16,
    subLineRatio = 1.38,
    gapRatio = 0.45,
}) {
    const cleanTitle = (titleText || '').trim();
    const cleanSub = (subText || '').trim();
    const safeMaxH = Math.max(60, maxHeight);
    const steps = [1, 0.92, 0.85, 0.78, 0.72, 0.66, 0.6, 0.54];
    let best = null;

    for (const factor of steps) {
        const titleSize = Math.max(minTitleSize, Math.round(baseTitleSize * factor));
        const subSize = Math.max(minSubSize, Math.round(baseSubSize * factor));
        const titleLineH = Math.round(titleSize * titleLineRatio);
        const subLineH = Math.round(subSize * subLineRatio);
        const gap = cleanTitle && cleanSub ? Math.round(subSize * gapRatio) : 0;

        ctx.font = `800 ${titleSize}px "${font}", sans-serif`;
        const titleLines = cleanTitle ? wrapText(ctx, cleanTitle, maxWidth) : [];
        ctx.font = `500 ${subSize}px "${font}", sans-serif`;
        const subLines = cleanSub ? wrapText(ctx, cleanSub, maxWidth) : [];

        const totalH = titleLines.length * titleLineH + gap + subLines.length * subLineH;
        best = { titleSize, subSize, titleLineH, subLineH, gap, titleLines, subLines, totalH };
        if (totalH <= safeMaxH) {
            return best;
        }
        if (titleSize <= minTitleSize && subSize <= minSubSize) {
            break;
        }
    }

    if (!best) {
        return { titleSize: baseTitleSize, subSize: baseSubSize, titleLineH: Math.round(baseTitleSize * titleLineRatio), subLineH: Math.round(baseSubSize * subLineRatio), gap: 0, titleLines: [], subLines: [], totalH: 0 };
    }
    const maxTitleLines = Math.max(1, Math.min(best.titleLines.length, Math.floor((safeMaxH * 0.48) / best.titleLineH)));
    const clampedTitle = best.titleLines.slice(0, maxTitleLines);
    const usedByTitle = clampedTitle.length * best.titleLineH + (best.subLines.length > 0 ? best.gap : 0);
    const availForSub = Math.max(0, safeMaxH - usedByTitle);
    const maxSubLines = Math.max(0, Math.floor(availForSub / best.subLineH));
    const clampedSub = best.subLines.slice(0, maxSubLines);
    if (best.subLines.length > maxSubLines && clampedSub.length > 0) {
        const last = clampedSub[clampedSub.length - 1];
        clampedSub[clampedSub.length - 1] = last.length > 3 ? `${last.slice(0, -3).trimEnd()}...` : `${last}...`;
    }
    const totalH = clampedTitle.length * best.titleLineH + (clampedSub.length > 0 ? best.gap : 0) + clampedSub.length * best.subLineH;
    return { ...best, titleLines: clampedTitle, subLines: clampedSub, totalH };
}
function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.closePath();
}
function hexToRgb(hex) {
    const clean = (hex || '#1b2a78').replace('#', '');
    const full = clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
    };
}
function drawContainLogo(ctx, img, x, y, boxSize) {
    const ratio = img.width / img.height;
    let drawW = boxSize;
    let drawH = boxSize;
    let drawX = x;
    let drawY = y;
    if (ratio > 1) {
        drawH = boxSize / ratio;
        drawY = y + (boxSize - drawH) / 2;
    }
    else {
        drawW = boxSize * ratio;
        drawX = x + (boxSize - drawW) / 2;
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
}
function drawDefaultEmblemLogo(ctx, x, y, size, variant, accentColor) {
    ctx.save();
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size * 0.46;
    // Outer shield/circle with subtle border
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = variant === 'regency' ? '#0f172a' : '#1b2a78';
    ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.strokeStyle = variant === 'regency' ? accentColor : '#ffffff';
    ctx.stroke();
    // Inner ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(1, size * 0.02);
    ctx.stroke();
    // Center emblem typography
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(size * 0.22)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('DT', cx, cy - size * 0.04);
    ctx.fillStyle = accentColor;
    ctx.font = `700 ${Math.round(size * 0.11)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('TOBADAK', cx, cy + size * 0.18);
    ctx.restore();
}
function drawJournalisticBackdrop(ctx, W, H, primary, secondary) {
    const rgb = hexToRgb(primary);
    const grad = ctx.createLinearGradient(0, 0, W * 0.4, H);
    grad.addColorStop(0, primary);
    grad.addColorStop(0.5, secondary);
    grad.addColorStop(1, '#090d26');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Subtle radial editorial glow using primary theme color (no hardcoded green)
    const rad = ctx.createRadialGradient(W * 0.72, H * 0.34, 40, W * 0.72, H * 0.34, W * 0.75);
    rad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`);
    rad.addColorStop(0.6, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.1)`);
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);
    // Subtle newsroom grid lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    const step = Math.round(W / 12);
    for (let gx = step; gx < W; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
    }
    for (let gy = step; gy < H; gy += step) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
    }
    ctx.restore();
}
function drawPemdesMinimalIcons(ctx, x, y, maxRightX, scale, websiteUrl, socialHandle, font, accent, iconBgTextColor = '#0f1847', hideRubric = false) {
    ctx.save();
    const r = Math.round(13 * scale);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(1.8, 2.2 * scale);
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(24 * scale)}px "${font}", sans-serif`;
    let cursorX = x;
    if (websiteUrl) {
        // Globe icon
        const cx = cursorX + r;
        ctx.beginPath();
        ctx.arc(cx, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, y, r * 0.45, r, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - r, y);
        ctx.lineTo(cx + r, y);
        ctx.stroke();
        cursorX += r * 2 + Math.round(10 * scale);
        ctx.fillText(websiteUrl, cursorX, y);
        cursorX += ctx.measureText(websiteUrl).width + Math.round(26 * scale);
    }
    if (socialHandle) {
        const iconSize = Math.round(26 * scale);
        // FB circle badge
        ctx.beginPath();
        ctx.arc(cursorX + iconSize * 0.5, y, iconSize * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = iconBgTextColor;
        ctx.font = `800 ${Math.round(17 * scale)}px "${font}", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('f', cursorX + iconSize * 0.5, y + 1);
        ctx.textAlign = 'left';
        cursorX += iconSize + Math.round(8 * scale);
        // IG rounded square
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.roundRect(cursorX, y - iconSize * 0.44, iconSize * 0.88, iconSize * 0.88, 5 * scale);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cursorX + iconSize * 0.44, y, iconSize * 0.2, 0, Math.PI * 2);
        ctx.stroke();
        cursorX += iconSize + Math.round(12 * scale);
        // Handle text
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.font = `600 ${Math.round(24 * scale)}px "${font}", sans-serif`;
        ctx.fillText(socialHandle, cursorX, y);
    }
    // Right-side editorial rubric tag
    const rubric = 'PORTAL INFORMASI RESMI';
    ctx.font = `700 ${Math.round(18 * scale)}px "${font}", sans-serif`;
    const rw = ctx.measureText(rubric).width;
    if (!hideRubric && maxRightX - rw > cursorX + Math.round(160 * scale)) {
        ctx.fillStyle = accent;
        ctx.textAlign = 'right';
        ctx.fillText(rubric, maxRightX, y);
    }
    ctx.restore();
}
/** Garis vertikal aksen masthead (seragam untuk semua template): terbelah di tengah dengan potongan miring. */
export function drawMastheadRule(ctx, x, y, height, width, color) {
    ctx.save();
    const r = width / 2;
    const midY = y + height / 2;
    const gap = Math.max(4, width * 0.9);
    const slant = width * 0.75;
    const topCutLeft = midY - gap / 2 + slant / 2;
    const topCutRight = midY - gap / 2 - slant / 2;
    const botCutLeft = midY + gap / 2 + slant / 2;
    const botCutRight = midY + gap / 2 - slant / 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.round(width * 1.6);
    // Top half: rounded top, diagonal cut at center
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.arcTo(x + width, y, x + width, y + r, r);
    ctx.lineTo(x + width, topCutRight);
    ctx.lineTo(x, topCutLeft);
    ctx.closePath();
    ctx.fill();
    // Bottom half: parallel diagonal cut at center, rounded bottom
    const grad = ctx.createLinearGradient(x, botCutRight, x, y + height);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.8)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, botCutLeft);
    ctx.lineTo(x + width, botCutRight);
    ctx.lineTo(x + width, y + height - r);
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
    ctx.arcTo(x, y + height, x, y + height - r, r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}
function drawCarouselSlideBadge(ctx, scale, font, accent, centerY, rightX, meta) {
    if (!meta || !meta.showSlideNumber || meta.total <= 1)
        return;
    const label = `${String(meta.current).padStart(2, '0')} / ${String(meta.total).padStart(2, '0')}`;
    ctx.save();
    ctx.font = `800 ${Math.round(16 * scale)}px "${font}", sans-serif`;
    const textW = ctx.measureText(label).width;
    const padX = Math.round(14 * scale);
    const pillW = textW + padX * 2;
    const pillH = Math.round(32 * scale);
    const x = rightX - pillW;
    const y = centerY - pillH / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    drawRoundedRect(ctx, x, y, pillW, pillH, 999);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    drawRoundedRect(ctx, x, y, pillW, pillH, 999);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + pillW / 2, y + pillH / 2 + 1);
    ctx.restore();
}
function drawSparkleStar(ctx, cx, cy, r, color, alpha = 0.85) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.28;
        const angle = (i * Math.PI) / 4;
        const px = cx + Math.cos(angle) * rad;
        const py = cy + Math.sin(angle) * rad;
        if (i === 0)
            ctx.moveTo(px, py);
        else
            ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}
function drawSnowflake(ctx, cx, cy, r, color, alpha = 0.35) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.stroke();
    }
    ctx.restore();
}
function drawFireworkBurst(ctx, cx, cy, r, color, alpha = 0.5) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    const rays = 14;
    for (let i = 0; i < rays; i++) {
        const a = (i * Math.PI * 2) / rays;
        const inner = r * 0.22;
        const outer = i % 2 === 0 ? r : r * 0.68;
        ctx.lineWidth = Math.max(1.5, r * 0.04);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer, Math.max(2, r * 0.045), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}
function drawFloatingMasthead(ctx, W, scale, font, accent, brandKit, villageLogoImg, regencyLogoImg) {
    const logoSize = Math.round(58 * scale);
    const logoTopY = Math.round(30 * scale);
    let lx = Math.round(38 * scale);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10 * scale;
    if (regencyLogoImg) {
        drawContainLogo(ctx, regencyLogoImg, lx, logoTopY, logoSize);
    }
    else {
        drawDefaultEmblemLogo(ctx, lx, logoTopY, logoSize, 'regency', accent);
    }
    lx += logoSize + Math.round(12 * scale);
    if (villageLogoImg) {
        drawContainLogo(ctx, villageLogoImg, lx, logoTopY, logoSize);
    }
    else {
        drawDefaultEmblemLogo(ctx, lx, logoTopY, logoSize, 'village', accent);
    }
    ctx.restore();
    const rawName = (brandKit.villageName || 'PEMERINTAH DESA TOBADAK').trim().toUpperCase();
    const hasPem = rawName.startsWith('PEMERINTAH ');
    const line1 = 'PEMERINTAH';
    const line2 = hasPem ? rawName.replace(/^PEMERINTAH\s+/, '') : rawName;
    const line1FontSize = Math.round(26 * scale);
    const line2FontSize = Math.round(20 * scale);
    ctx.font = `800 ${line1FontSize}px "${font}", sans-serif`;
    const w1 = ctx.measureText(line1).width;
    ctx.font = `700 ${line2FontSize}px "${font}", sans-serif`;
    const w2 = ctx.measureText(line2).width;
    const ruleW = Math.round(6 * scale);
    const ruleGapText = Math.round(14 * scale);
    const textBlockW = Math.max(w1, w2);
    const rightPadX = Math.round(38 * scale);
    const barX = W - rightPadX - textBlockW - ruleW - ruleGapText;
    const mastheadTop = logoTopY + Math.round((logoSize - Math.round(48 * scale)) / 2);
    const textX = barX + ruleW + ruleGapText;
    drawMastheadRule(ctx, barX, mastheadTop + Math.round(2 * scale), Math.round(45 * scale), ruleW, accent);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${line1FontSize}px "${font}", sans-serif`;
    ctx.fillText(line1, textX, mastheadTop);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${line2FontSize}px "${font}", sans-serif`;
    ctx.fillText(line2, textX, mastheadTop + Math.round(28 * scale));
}
function drawCrescentMoon(ctx, cx, cy, r, color, cutoutColor, alpha = 0.9) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cutoutColor;
    ctx.beginPath();
    ctx.arc(cx + r * 0.36, cy - r * 0.14, r * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}
function drawOctagramStar(ctx, cx, cy, r, color, alpha = 0.25) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((i * Math.PI) / 4);
        const s = r * 1.4;
        ctx.strokeRect(-s / 2, -s / 2, s, s);
        ctx.restore();
    }
    ctx.restore();
}
function drawFestivePemdesHeader(ctx, W, scale, font, headerBg, stripColor, brandKit, villageLogoImg, regencyLogoImg, headerH) {
    ctx.fillStyle = headerBg;
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = stripColor;
    ctx.fillRect(0, headerH - Math.round(5 * scale), W, Math.round(5 * scale));
    const logoSize = Math.round(60 * scale);
    const padH = Math.round(34 * scale);
    const logoY = Math.round((headerH - logoSize) / 2 - 2 * scale);
    let lx = padH;
    if (regencyLogoImg) drawContainLogo(ctx, regencyLogoImg, lx, logoY, logoSize);
    else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'regency', stripColor);
    lx += logoSize + Math.round(12 * scale);
    if (villageLogoImg) drawContainLogo(ctx, villageLogoImg, lx, logoY, logoSize);
    else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'village', stripColor);
    lx += logoSize + Math.round(18 * scale);

    const logoCenterY = logoY + logoSize / 2;
    const ruleW = Math.round(6 * scale);
    const ruleH = Math.round(44 * scale);
    drawMastheadRule(ctx, lx, Math.round(logoCenterY - ruleH / 2), ruleH, ruleW, stripColor);
    lx += ruleW + Math.round(14 * scale);

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(25 * scale)}px "${font}", sans-serif`;
    ctx.fillText(brandKit.villageName.toUpperCase(), lx, logoCenterY - Math.round(12 * scale));
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 ${Math.round(18 * scale)}px "${font}", sans-serif`;
    ctx.fillText(brandKit.districtName || brandKit.headerText, lx, logoCenterY + Math.round(14 * scale));
}
function renderFestiveTemplate(params) {
    const {
        ctx, layout, W, H, scale, isLandscape, font, primary, secondary, accent,
        poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta,
    } = params;
    const isCarouselBodySlide = Boolean(carouselMeta && carouselMeta.total > 1 && carouselMeta.current > 1);
    const shortVillage = (brandKit.villageName || 'Desa Tobadak').replace(/^Pemerintah\s+/i, '');
    const defaultSigns = `Kepala Desa & Perangkat ${shortVillage}`;

    const themeMap = {
        'ucapan-nasional': {
            mode: 'glass',
            headerBg: primary,
            footerBg: secondary,
            bgStart: primary,
            bgMid: '#0f2d6b',
            bgEnd: secondary,
            cardBg: 'rgba(9, 25, 58, 0.90)',
            gold: '#ffc91b',
            stripEnd: accent,
            badgeBg: '#ffc91b',
            badgeInk: '#093b6e',
            tileAccent: accent,
            calHeader: 'PERINGATAN',
            defaultTitle: 'Selamat Memperingati Hari Besar Nasional',
            defaultHope: 'Bersatu, Bergotong Royong, & Maju Bersama Masyarakat Desa',
            defaultMoment: poster.dateLabel || todayShort(),
        },
        'idul-fitri': {
            mode: 'framed',
            headerBg: '#064e3b',
            footerBg: '#022c22',
            surfaceStart: '#f4fbf7',
            surfaceEnd: '#ecfdf5',
            cardPrimary: '#064e3b',
            cardSecondary: '#047857',
            gold: '#f59e0b',
            badgeBg: '#065f46',
            badgeInk: '#fef3c7',
            titleColor: '#064e3b',
            calHeader: 'HARI RAYA',
            defaultTitle: 'Selamat Hari Raya Idul Fitri',
            defaultHope: 'Minal Aidin Wal Faizin, Mohon Maaf Lahir dan Batin',
            defaultMoment: '1 SYAWAL • IDUL FITRI',
        },
        'natal-elegan': {
            mode: 'glass',
            headerBg: '#063b2b',
            footerBg: '#031a13',
            bgStart: '#064e3b',
            bgMid: '#063b2b',
            bgEnd: '#021b13',
            cardBg: 'rgba(4, 34, 24, 0.90)',
            gold: '#f5c451',
            stripEnd: '#34d399',
            badgeBg: '#f5c451',
            badgeInk: '#052e22',
            tileAccent: '#6ee7b7',
            calHeader: 'HARI NATAL',
            defaultTitle: 'Selamat Hari Raya Natal',
            defaultHope: 'Semoga Damai, Kasih, & Sukacita Natal Menyertai Warga Desa',
            defaultMoment: '25 DES • NATAL',
        },
        'natal-hangat': {
            mode: 'framed',
            headerBg: '#7f1d1d',
            footerBg: '#7f1d1d',
            surfaceStart: '#fdf8f0',
            surfaceEnd: '#fef2f2',
            cardPrimary: '#7f1d1d',
            cardSecondary: '#b91c1c',
            gold: '#eab308',
            badgeBg: '#991b1b',
            badgeInk: '#fef3c7',
            titleColor: '#7f1d1d',
            calHeader: 'DAMAI NATAL',
            defaultTitle: 'Selamat Hari Natal & Damai Sejahtera',
            defaultHope: 'Damai di Hati, Damai di Desa, Kebersamaan untuk Semua',
            defaultMoment: '25 DES • DAMAI NATAL',
        },
        'tahun-baru': {
            mode: 'glass',
            headerBg: '#0b193c',
            footerBg: '#040a1c',
            bgStart: '#0b193c',
            bgMid: '#132456',
            bgEnd: '#030817',
            cardBg: 'rgba(10, 18, 46, 0.90)',
            gold: '#fbbf24',
            stripEnd: '#38bdf8',
            badgeBg: '#fbbf24',
            badgeInk: '#091538',
            tileAccent: '#38bdf8',
            calHeader: 'TAHUN BARU',
            defaultTitle: 'Selamat Tahun Baru Penuh Harapan',
            defaultHope: 'Langkah Baru Menuju Desa Semakin Maju, Mandiri & Sejahtera',
            defaultMoment: '01 JAN • TAHUN BARU',
        },
        'hari-guru': {
            mode: 'framed',
            headerBg: '#0f3b5c',
            footerBg: '#09263d',
            surfaceStart: '#fefbf4',
            surfaceEnd: '#eff6ff',
            cardPrimary: '#0f3b5c',
            cardSecondary: '#0284c7',
            gold: '#f59e0b',
            badgeBg: '#0f3b5c',
            badgeInk: '#fef3c7',
            titleColor: '#0f3b5c',
            pillIcon: '📚',
            calHeader: 'HARI GURU',
            defaultTitle: 'Selamat Hari Guru Nasional',
            defaultHope: 'Guru Hebat, Generasi Cerdas, Desa Semakin Maju',
            defaultMoment: '25 NOV • HARI GURU',
        },
        'hari-nyepi': {
            mode: 'glass',
            headerBg: '#1e1b4b',
            footerBg: '#0f0e2a',
            bgStart: '#1e1b4b',
            bgMid: '#312e81',
            bgEnd: '#090d26',
            cardBg: 'rgba(19, 18, 56, 0.90)',
            gold: '#fbbf24',
            stripEnd: '#c084fc',
            badgeBg: '#fbbf24',
            badgeInk: '#1e1b4b',
            tileAccent: '#e9d5ff',
            calHeader: 'HARI NYEPI',
            defaultTitle: 'Selamat Hari Raya Nyepi',
            defaultHope: 'Kedamaian Hati, Harmoni Alam, & Ketenteraman Bersama',
            defaultMoment: 'TAHUN BARU SAKA',
        },
        'hut-ri': {
            mode: 'glass',
            headerBg: '#881337',
            footerBg: '#4c0519',
            bgStart: '#991b1b',
            bgMid: '#7f1d1d',
            bgEnd: '#3b0712',
            cardBg: 'rgba(62, 11, 20, 0.91)',
            gold: '#ffc91b',
            stripEnd: '#ffffff',
            badgeBg: '#ffc91b',
            badgeInk: '#7f1d1d',
            tileAccent: '#fde68a',
            calHeader: 'HUT RI',
            defaultTitle: 'Dirgahayu Republik Indonesia',
            defaultHope: 'Merdeka! Desa Bersatu, Warga Berdaya, Indonesia Maju',
            defaultMoment: '17 AGUSTUS • HUT RI',
        },
        'sumpah-pemuda': {
            mode: 'glass',
            headerBg: '#1e3a8a',
            footerBg: '#0f172a',
            bgStart: '#1e3a8a',
            bgMid: '#4338ca',
            bgEnd: '#0f172a',
            cardBg: 'rgba(15, 23, 66, 0.90)',
            gold: '#fb923c',
            stripEnd: '#fbbf24',
            badgeBg: '#fb923c',
            badgeInk: '#0f172a',
            tileAccent: '#fcd34d',
            calHeader: 'SUMPAH PEMUDA',
            defaultTitle: 'Selamat Hari Sumpah Pemuda',
            defaultHope: 'Pemuda Desa Bersatu, Bangkit, Kreatif, & Berdaya Saing',
            defaultMoment: '28 OKT • SUMPAH PEMUDA',
        },
        'hari-ibu': {
            mode: 'framed',
            headerBg: '#831843',
            footerBg: '#500724',
            surfaceStart: '#fff7f9',
            surfaceEnd: '#fdf2f8',
            cardPrimary: '#831843',
            cardSecondary: '#db2777',
            gold: '#f59e0b',
            badgeBg: '#9d174d',
            badgeInk: '#fdf2f8',
            titleColor: '#831843',
            pillIcon: '💐',
            calHeader: 'HARI IBU',
            defaultTitle: 'Selamat Hari Ibu',
            defaultHope: 'Terima Kasih Ibu Hebat, Pilar Keluarga & Cahaya Desa',
            defaultMoment: '22 DES • HARI IBU',
        },
    };
    const theme = themeMap[layout] || themeMap['ucapan-nasional'];
    const signText = (poster.greetingSign || defaultSigns).trim();
    const hopeText = (poster.greetingHope || theme.defaultHope).trim();
    const momentText = (poster.greetingMoment || theme.defaultMoment).trim();

    const headerH = poster.showHeader ? Math.round(118 * scale) : 0;
    const footerH = poster.showFooter ? Math.round(86 * scale) : 0;
    const contentTop = headerH;
    const contentH = H - headerH - footerH;

    // ========================================================================
    // ARCHITECTURE A: FRAMED SHOWCASE CARD (terinspirasi Potensi & UMKM Desa)
    // ========================================================================
    if (theme.mode === 'framed') {
        const bgGrad = ctx.createLinearGradient(0, contentTop, W, H - footerH);
        bgGrad.addColorStop(0, theme.surfaceStart);
        bgGrad.addColorStop(1, theme.surfaceEnd);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, contentTop, W, contentH);

        // Decorative corner circles & cultural/festive motifs
        ctx.save();
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = theme.cardPrimary;
        ctx.beginPath();
        ctx.arc(W * 0.92, contentTop + contentH * 0.14, Math.round(210 * scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = theme.gold;
        ctx.beginPath();
        ctx.arc(W * 0.08, H - footerH - contentH * 0.12, Math.round(160 * scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (layout === 'idul-fitri') {
            drawOctagramStar(ctx, W * 0.12, contentTop + contentH * 0.16, Math.round(26 * scale), '#059669', 0.18);
            drawOctagramStar(ctx, W * 0.89, contentTop + contentH * 0.24, Math.round(32 * scale), '#d97706', 0.2);
            drawSparkleStar(ctx, W * 0.86, H - footerH - contentH * 0.18, Math.round(16 * scale), '#d97706', 0.45);
        }
        else if (layout === 'hari-guru') {
            drawSparkleStar(ctx, W * 0.11, contentTop + contentH * 0.16, Math.round(20 * scale), '#0284c7', 0.25);
            drawOctagramStar(ctx, W * 0.89, contentTop + contentH * 0.22, Math.round(28 * scale), '#f59e0b', 0.22);
            drawSparkleStar(ctx, W * 0.86, H - footerH - contentH * 0.18, Math.round(16 * scale), '#0f3b5c', 0.3);
        }
        else if (layout === 'hari-ibu') {
            drawSparkleStar(ctx, W * 0.12, contentTop + contentH * 0.16, Math.round(22 * scale), '#db2777', 0.26);
            drawSparkleStar(ctx, W * 0.88, contentTop + contentH * 0.24, Math.round(20 * scale), '#f59e0b', 0.35);
            drawSparkleStar(ctx, W * 0.86, H - footerH - contentH * 0.18, Math.round(16 * scale), '#be185d', 0.35);
        }
        else {
            drawSnowflake(ctx, W * 0.11, contentTop + contentH * 0.16, Math.round(26 * scale), '#b91c1c', 0.16);
            drawSnowflake(ctx, W * 0.89, contentTop + contentH * 0.22, Math.round(32 * scale), '#14532d', 0.16);
            drawSparkleStar(ctx, W * 0.87, H - footerH - contentH * 0.18, Math.round(16 * scale), '#d97706', 0.5);
        }

        const pad = Math.round(44 * scale);
        const gap = Math.round(28 * scale);

        let photoX = pad;
        let photoY = contentTop + Math.round(28 * scale);
        let photoW = W - pad * 2;
        let photoH = Math.round(contentH * 0.43);

        let cardX = pad;
        let cardY = photoY + photoH - Math.round(28 * scale);
        let cardW = W - pad * 2;
        let cardH = H - footerH - cardY - Math.round(24 * scale);

        if (isLandscape) {
            photoW = Math.round((W - pad * 2 - gap) * 0.45);
            photoH = contentH - Math.round(52 * scale);
            photoY = contentTop + Math.round(26 * scale);
            cardX = photoX + photoW + gap;
            cardY = photoY;
            cardW = W - pad - cardX;
            cardH = photoH;
        }
        else if (isCarouselBodySlide) {
            // Carousel body slide: compact emblem strip, larger card for message
            photoH = Math.round(contentH * 0.26);
            cardY = photoY + photoH - Math.round(22 * scale);
            cardH = H - footerH - cardY - Math.round(24 * scale);
        }

        // Photo/Emblem showcase frame
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
        ctx.shadowBlur = Math.round(26 * scale);
        ctx.shadowOffsetY = Math.round(10 * scale);
        ctx.fillStyle = theme.cardPrimary;
        drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
        ctx.fill();
        ctx.restore();

        ctx.save();
        drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
        ctx.clip();
        if (photoImg) {
            drawCoverImage(ctx, photoImg, photoX, photoY, photoW, photoH, photoAdjust);
            const sheen = ctx.createLinearGradient(photoX, photoY, photoX, photoY + photoH);
            sheen.addColorStop(0, 'rgba(0,0,0,0.12)');
            sheen.addColorStop(1, 'rgba(0,0,0,0.28)');
            ctx.fillStyle = sheen;
            ctx.fillRect(photoX, photoY, photoW, photoH);
        }
        else {
            const pg = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
            pg.addColorStop(0, theme.cardPrimary);
            pg.addColorStop(1, theme.cardSecondary);
            ctx.fillStyle = pg;
            ctx.fillRect(photoX, photoY, photoW, photoH);
            const cx = photoX + photoW * 0.5;
            const cy = photoY + photoH * 0.48;
            if (layout === 'idul-fitri') {
                drawOctagramStar(ctx, cx, cy, Math.round(78 * scale), theme.gold, 0.28);
                drawCrescentMoon(ctx, cx - Math.round(8 * scale), cy, Math.round(42 * scale), theme.gold, theme.cardPrimary, 0.95);
                drawSparkleStar(ctx, cx + Math.round(34 * scale), cy - Math.round(16 * scale), Math.round(16 * scale), '#fef3c7', 0.95);
            }
            else if (layout === 'hari-guru') {
                drawOctagramStar(ctx, cx, cy, Math.round(74 * scale), theme.gold, 0.28);
                drawSparkleStar(ctx, cx, cy - Math.round(6 * scale), Math.round(42 * scale), theme.gold, 0.95);
                drawSparkleStar(ctx, cx - Math.round(56 * scale), cy - Math.round(18 * scale), Math.round(16 * scale), '#bae6fd', 0.8);
                drawSparkleStar(ctx, cx + Math.round(56 * scale), cy + Math.round(12 * scale), Math.round(14 * scale), '#fde68a', 0.8);
            }
            else if (layout === 'hari-ibu') {
                ctx.save();
                ctx.strokeStyle = 'rgba(253, 242, 248, 0.28)';
                ctx.lineWidth = Math.max(2, Math.round(3 * scale));
                ctx.beginPath();
                ctx.arc(cx, cy - Math.round(6 * scale), Math.round(64 * scale), 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
                drawSparkleStar(ctx, cx, cy - Math.round(6 * scale), Math.round(44 * scale), '#fbcfe8', 0.95);
                drawSparkleStar(ctx, cx - Math.round(52 * scale), cy + Math.round(18 * scale), Math.round(16 * scale), theme.gold, 0.88);
                drawSparkleStar(ctx, cx + Math.round(52 * scale), cy - Math.round(24 * scale), Math.round(14 * scale), theme.gold, 0.88);
            }
            else {
                drawSnowflake(ctx, cx - Math.round(70 * scale), cy - Math.round(18 * scale), Math.round(28 * scale), '#fef3c7', 0.25);
                drawSnowflake(ctx, cx + Math.round(74 * scale), cy + Math.round(16 * scale), Math.round(24 * scale), '#fef3c7', 0.25);
                drawSparkleStar(ctx, cx, cy - Math.round(8 * scale), Math.round(46 * scale), theme.gold, 0.95);
            }
            if (!isCarouselBodySlide) {
                ctx.fillStyle = 'rgba(254, 243, 199, 0.92)';
                ctx.font = `700 ${Math.round(20 * scale)}px "${font}", sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(brandKit.villageName.toUpperCase(), cx, photoY + photoH * 0.78, photoW - Math.round(48 * scale));
                ctx.textAlign = 'left';
            }
        }
        ctx.restore();

        // Gold border around showcase frame
        ctx.save();
        ctx.strokeStyle = theme.gold;
        ctx.lineWidth = Math.max(2.5, Math.round(3.5 * scale));
        drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
        ctx.stroke();
        ctx.restore();

        // Floating spotlight moment pill on top-left of photo
        if (momentText) {
            ctx.save();
            ctx.font = `800 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            const pillEmoji = theme.pillIcon || (layout === 'idul-fitri' ? '🌙' : '🎄');
            const label = `${pillEmoji}  ${momentText.toUpperCase()}`;
            const pillW = Math.min(photoW - Math.round(40 * scale), ctx.measureText(label).width + Math.round(36 * scale));
            const pillH = Math.round(40 * scale);
            const px = photoX + Math.round(20 * scale);
            const py = photoY + Math.round(18 * scale);
            ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
            ctx.shadowBlur = Math.round(14 * scale);
            ctx.fillStyle = theme.gold;
            drawRoundedRect(ctx, px, py, pillW, pillH, 999);
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.fillStyle = '#0f172a';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, px + Math.round(18 * scale), py + pillH / 2 + 1, pillW - Math.round(36 * scale));
            ctx.restore();
        }

        // Overlapping modern white greeting card
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
        ctx.shadowBlur = Math.round(28 * scale);
        ctx.shadowOffsetY = Math.round(8 * scale);
        ctx.fillStyle = '#ffffff';
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24 * scale);
        ctx.fill();
        ctx.restore();

        // Top gold-to-theme accent bar clipped inside white card
        ctx.save();
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24 * scale);
        ctx.clip();
        const cardBar = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
        cardBar.addColorStop(0, theme.gold);
        cardBar.addColorStop(1, theme.cardSecondary);
        ctx.fillStyle = cardBar;
        ctx.fillRect(cardX, cardY, cardW, Math.round(7 * scale));
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.lineWidth = Math.max(1.5, Math.round(1.5 * scale));
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24 * scale);
        ctx.stroke();
        ctx.restore();

        const innerPadX = Math.round(36 * scale);
        const innerPadY = Math.round(30 * scale);
        const ix = cardX + innerPadX;
        const iw = cardW - innerPadX * 2;
        let cy = cardY + innerPadY;

        if (poster.badgeText) {
            const bText = poster.badgeText.toUpperCase();
            ctx.font = `800 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            const bw = Math.min(iw, ctx.measureText(bText).width + Math.round(30 * scale));
            const bh = Math.round(38 * scale);
            ctx.fillStyle = theme.badgeBg;
            drawRoundedRect(ctx, ix, cy, bw, bh, 999);
            ctx.fill();
            ctx.fillStyle = theme.badgeInk;
            ctx.textBaseline = 'middle';
            ctx.fillText(bText, ix + Math.round(15 * scale), cy + bh / 2 + 1, bw - Math.round(30 * scale));
            if (poster.dateLabel && bw + Math.round(100 * scale) < iw) {
                ctx.fillStyle = '#64748b';
                ctx.font = `600 ${Math.round(19 * scale)}px "${font}", sans-serif`;
                ctx.fillText(poster.dateLabel, ix + bw + Math.round(16 * scale), cy + bh / 2 + 1, iw - bw - Math.round(16 * scale));
            }
            cy += bh + Math.round(16 * scale);
        }

        const cardBottom = cardY + cardH - Math.round(22 * scale);
        const hopeH = hopeText ? Math.round(46 * scale) : 0;
        const hopeY = cardBottom - hopeH;
        const chipH = Math.round(34 * scale);
        const bottomReserve = (hopeText ? hopeH + Math.round(12 * scale) : 0) + (signText ? chipH + Math.round(12 * scale) : 0);
        const availTextH = Math.max(70, cardBottom - bottomReserve - cy);

        const fitted = fitTextBlockToSpace({
            ctx,
            font,
            titleText: poster.title || theme.defaultTitle,
            subText: poster.subtitle || '',
            maxWidth: iw,
            maxHeight: availTextH,
            baseTitleSize: Math.round((isLandscape ? 38 : 48) * scale),
            baseSubSize: Math.round((isLandscape ? 22 : 26) * scale),
        });

        ctx.fillStyle = theme.titleColor;
        ctx.textBaseline = 'top';
        ctx.font = `800 ${fitted.titleSize}px "${font}", sans-serif`;
        for (const line of fitted.titleLines) {
            ctx.fillText(line, ix, cy);
            cy += fitted.titleLineH;
        }
        if (fitted.subLines.length > 0) {
            cy += fitted.gap;
            ctx.fillStyle = '#334155';
            ctx.font = `500 ${fitted.subSize}px "${font}", sans-serif`;
            for (const line of fitted.subLines) {
                ctx.fillText(line, ix, cy);
                cy += fitted.subLineH;
            }
        }

        if (signText && hopeY - cy > Math.round(44 * scale)) {
            const signLabel = `🏛️  ${signText}`;
            ctx.font = `700 ${Math.round(18 * scale)}px "${font}", sans-serif`;
            const chipW = Math.min(iw, ctx.measureText(signLabel).width + Math.round(32 * scale));
            const chipY = hopeY - chipH - Math.round(10 * scale);
            ctx.fillStyle = '#f1f5f9';
            drawRoundedRect(ctx, ix, chipY, chipW, chipH, 10 * scale);
            ctx.fill();
            ctx.fillStyle = '#1e293b';
            ctx.textBaseline = 'middle';
            ctx.fillText(signLabel, ix + Math.round(16 * scale), chipY + chipH / 2 + 1, chipW - Math.round(32 * scale));
        }

        if (hopeText) {
            ctx.save();
            const hGrad = ctx.createLinearGradient(ix, hopeY, ix + iw, hopeY);
            hGrad.addColorStop(0, theme.cardPrimary);
            hGrad.addColorStop(1, theme.cardSecondary);
            ctx.fillStyle = hGrad;
            drawRoundedRect(ctx, ix, hopeY, iw, hopeH, 14 * scale);
            ctx.fill();
            ctx.fillStyle = '#fef3c7';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            ctx.fillText(`✨  ${hopeText}`, ix + iw / 2, hopeY + hopeH / 2 + 1, iw - Math.round(32 * scale));
            ctx.restore();
        }
    }
    // ========================================================================
    // ARCHITECTURE B: VIBRANT GLASS SHOWCASE (terinspirasi Agenda & Kegiatan)
    // ========================================================================
    else {
        if (photoImg) {
            drawCoverImage(ctx, photoImg, 0, contentTop, W, contentH, photoAdjust);
            const ov = ctx.createLinearGradient(0, contentTop, 0, H - footerH);
            ov.addColorStop(0, `${theme.bgStart}55`);
            ov.addColorStop(0.45, `${theme.bgMid}99`);
            ov.addColorStop(1, `${theme.bgEnd}eb`);
            ctx.fillStyle = ov;
            ctx.fillRect(0, contentTop, W, contentH);
        }
        else {
            const bgGrad = ctx.createLinearGradient(0, contentTop, W, H - footerH);
            bgGrad.addColorStop(0, theme.bgStart);
            bgGrad.addColorStop(0.55, theme.bgMid);
            bgGrad.addColorStop(1, theme.bgEnd);
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, contentTop, W, contentH);

            // Eye-catching decorative radial rings
            ctx.save();
            ctx.strokeStyle = `${theme.gold}28`;
            ctx.lineWidth = Math.max(2, Math.round(3 * scale));
            ctx.beginPath();
            ctx.arc(W * 0.83, contentTop + contentH * 0.22, Math.round(170 * scale), 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(W * 0.83, contentTop + contentH * 0.22, Math.round(255 * scale), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        // Festive / celebratory ornaments per theme
        if (layout === 'natal-elegan') {
            ctx.save();
            ctx.strokeStyle = 'rgba(245, 196, 81, 0.34)';
            ctx.lineWidth = Math.max(1.5, Math.round(2 * scale));
            const inset = Math.round(18 * scale);
            drawRoundedRect(ctx, inset, contentTop + inset, W - inset * 2, contentH - inset * 2, 20 * scale);
            ctx.stroke();
            ctx.restore();
            drawSparkleStar(ctx, W * 0.14, contentTop + contentH * 0.16, Math.round(22 * scale), theme.gold, 0.9);
            drawSparkleStar(ctx, W * 0.24, contentTop + contentH * 0.24, Math.round(12 * scale), '#ffffff', 0.75);
            drawSnowflake(ctx, W * 0.62, contentTop + contentH * 0.14, Math.round(20 * scale), '#ffffff', 0.3);
        }
        else if (layout === 'tahun-baru') {
            drawFireworkBurst(ctx, W * 0.22, contentTop + contentH * 0.18, Math.round(78 * scale), theme.gold, 0.58);
            drawFireworkBurst(ctx, W * 0.64, contentTop + contentH * 0.15, Math.round(56 * scale), theme.stripEnd, 0.45);
            drawSparkleStar(ctx, W * 0.42, contentTop + contentH * 0.12, Math.round(14 * scale), '#ffffff', 0.8);
        }
        else if (layout === 'hari-nyepi') {
            drawOctagramStar(ctx, W * 0.22, contentTop + contentH * 0.18, Math.round(58 * scale), theme.gold, 0.24);
            drawOctagramStar(ctx, W * 0.22, contentTop + contentH * 0.18, Math.round(36 * scale), theme.stripEnd, 0.3);
            drawSparkleStar(ctx, W * 0.22, contentTop + contentH * 0.18, Math.round(16 * scale), '#ffffff', 0.85);
            drawSparkleStar(ctx, W * 0.64, contentTop + contentH * 0.13, Math.round(14 * scale), theme.gold, 0.8);
        }
        else if (layout === 'hut-ri') {
            // Bold Merah-Putih diagonal ribbon accent at top-left corner
            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.beginPath();
            ctx.moveTo(0, contentTop);
            ctx.lineTo(W * 0.42, contentTop);
            ctx.lineTo(0, contentTop + contentH * 0.28);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            drawFireworkBurst(ctx, W * 0.24, contentTop + contentH * 0.17, Math.round(70 * scale), theme.gold, 0.55);
            drawSparkleStar(ctx, W * 0.64, contentTop + contentH * 0.13, Math.round(18 * scale), '#ffffff', 0.85);
        }
        else if (layout === 'sumpah-pemuda') {
            ctx.save();
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.24)';
            ctx.lineWidth = Math.round(6 * scale);
            for (let k = 0; k < 3; k++) {
                ctx.beginPath();
                ctx.moveTo(W * (0.08 + k * 0.05), contentTop + contentH * 0.25);
                ctx.lineTo(W * (0.28 + k * 0.05), contentTop + contentH * 0.06);
                ctx.stroke();
            }
            ctx.restore();
            drawSparkleStar(ctx, W * 0.18, contentTop + contentH * 0.14, Math.round(18 * scale), theme.gold, 0.9);
            drawSparkleStar(ctx, W * 0.62, contentTop + contentH * 0.13, Math.round(16 * scale), theme.stripEnd, 0.85);
        }
        else {
            // 'ucapan-nasional'
            drawSparkleStar(ctx, W * 0.14, contentTop + contentH * 0.14, Math.round(18 * scale), theme.gold, 0.88);
            drawSparkleStar(ctx, W * 0.66, contentTop + contentH * 0.12, Math.round(14 * scale), theme.stripEnd, 0.85);
        }

        const pad = Math.round(42 * scale);

        // Floating Calendar / Moment Badge (Top-Right below header on portrait/square)
        if (!isLandscape) {
            const rawMoment = (poster.dateLabel || momentText || todayShort()).trim();
            const mParts = rawMoment.split(/\s+/);
            const calMain = mParts[0] || '★';
            const calSub = mParts.slice(1).join(' ').toUpperCase() || theme.calHeader;
            const calW = Math.round(170 * scale);
            const calH = Math.round(136 * scale);
            const calX = W - pad - calW;
            const calY = contentTop + Math.round(26 * scale);

            ctx.save();
            ctx.shadowColor = 'rgba(2, 6, 23, 0.35)';
            ctx.shadowBlur = Math.round(22 * scale);
            ctx.shadowOffsetY = Math.round(8 * scale);
            ctx.fillStyle = '#ffffff';
            drawRoundedRect(ctx, calX, calY, calW, calH, 20 * scale);
            ctx.fill();
            ctx.restore();

            ctx.save();
            drawRoundedRect(ctx, calX, calY, calW, calH, 20 * scale);
            ctx.clip();
            ctx.fillStyle = theme.gold;
            ctx.fillRect(calX, calY, calW, Math.round(38 * scale));
            ctx.restore();

            ctx.fillStyle = theme.badgeInk;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `800 ${Math.round(16 * scale)}px "${font}", sans-serif`;
            ctx.fillText(theme.calHeader, calX + calW / 2, calY + Math.round(19 * scale), calW - Math.round(12 * scale));

            ctx.fillStyle = theme.headerBg;
            ctx.font = `800 ${Math.round(42 * scale)}px "${font}", sans-serif`;
            ctx.fillText(calMain, calX + calW / 2, calY + Math.round(73 * scale), calW - Math.round(16 * scale));

            ctx.fillStyle = '#0088cc';
            ctx.font = `700 ${Math.round(17 * scale)}px "${font}", sans-serif`;
            ctx.fillText(calSub, calX + calW / 2, calY + Math.round(112 * scale), calW - Math.round(16 * scale));
            ctx.textAlign = 'left';
        }

        // Modern Glass Showcase Card
        const cardX = pad;
        const cardW = W - pad * 2;
        const minCardTop = isLandscape || isCarouselBodySlide
            ? contentTop + Math.round(24 * scale)
            : contentTop + Math.round(contentH * 0.24);
        const cardMaxBottom = H - footerH - Math.round(24 * scale);

        const innerPadX = Math.round(38 * scale);
        const iw = cardW - innerPadX * 2;
        const ix = cardX + innerPadX;

        const badgeH = Math.round(40 * scale);
        const metaBoxH = Math.round(72 * scale);
        const hopeH = hopeText ? Math.round(42 * scale) : 0;
        const topInsidePad = Math.round(32 * scale);
        const bottomInsidePad = Math.round(26 * scale);
        const fixedInsideH =
            topInsidePad +
            (poster.badgeText ? badgeH + Math.round(18 * scale) : 0) +
            Math.round(22 * scale) +
            metaBoxH +
            (hopeH ? Math.round(14 * scale) + hopeH : 0) +
            bottomInsidePad;

        const maxCardH = cardMaxBottom - minCardTop;
        const availTextH = Math.max(80, maxCardH - fixedInsideH);

        const fitted = fitTextBlockToSpace({
            ctx,
            font,
            titleText: poster.title || theme.defaultTitle,
            subText: poster.subtitle || '',
            maxWidth: iw,
            maxHeight: availTextH,
            baseTitleSize: Math.round((isLandscape ? 42 : 54) * scale),
            baseSubSize: Math.round((isLandscape ? 23 : 28) * scale),
        });

        const cardH = Math.min(maxCardH, fixedInsideH + fitted.totalH);
        const cardTop = cardMaxBottom - cardH;

        // Glass card container
        ctx.save();
        ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
        ctx.shadowBlur = Math.round(32 * scale);
        ctx.shadowOffsetY = Math.round(10 * scale);
        ctx.fillStyle = theme.cardBg;
        drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
        ctx.fill();
        ctx.restore();

        // Top Gold -> Accent strip
        ctx.save();
        drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
        ctx.clip();
        const stripGrad = ctx.createLinearGradient(cardX, cardTop, cardX + cardW, cardTop);
        stripGrad.addColorStop(0, theme.gold);
        stripGrad.addColorStop(1, theme.stripEnd);
        ctx.fillStyle = stripGrad;
        ctx.fillRect(cardX, cardTop, cardW, Math.round(8 * scale));
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = Math.max(1.5, Math.round(1.5 * scale));
        drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
        ctx.stroke();
        ctx.restore();

        let cy = cardTop + topInsidePad;

        if (poster.badgeText) {
            const bText = poster.badgeText.toUpperCase();
            ctx.font = `800 ${Math.round(20 * scale)}px "${font}", sans-serif`;
            const bw = Math.min(iw, ctx.measureText(bText).width + Math.round(32 * scale));
            ctx.fillStyle = theme.badgeBg;
            drawRoundedRect(ctx, ix, cy, bw, badgeH, 999);
            ctx.fill();
            ctx.fillStyle = theme.badgeInk;
            ctx.textBaseline = 'middle';
            ctx.fillText(bText, ix + Math.round(16 * scale), cy + badgeH / 2 + 1, bw - Math.round(32 * scale));
            if (poster.dateLabel && bw + Math.round(90 * scale) < iw) {
                ctx.fillStyle = theme.stripEnd;
                ctx.font = `700 ${Math.round(20 * scale)}px "${font}", sans-serif`;
                ctx.fillText(`🗓️  ${poster.dateLabel.toUpperCase()}`, ix + bw + Math.round(18 * scale), cy + badgeH / 2 + 1, iw - bw - Math.round(18 * scale));
            }
            cy += badgeH + Math.round(18 * scale);
        }

        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'top';
        ctx.font = `800 ${fitted.titleSize}px "${font}", sans-serif`;
        for (const line of fitted.titleLines) {
            ctx.fillText(line, ix, cy);
            cy += fitted.titleLineH;
        }
        if (fitted.subLines.length > 0) {
            cy += fitted.gap;
            ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
            ctx.font = `500 ${fitted.subSize}px "${font}", sans-serif`;
            for (const line of fitted.subLines) {
                ctx.fillText(line, ix, cy);
                cy += fitted.subLineH;
            }
        }

        // 2-Column Signature & Moment Metadata Tiles
        const infoBottomY = cardTop + cardH - bottomInsidePad;
        const hopeY = infoBottomY - hopeH;
        const metaY = (hopeH ? hopeY - Math.round(14 * scale) : infoBottomY) - metaBoxH;
        const colGap = Math.round(16 * scale);
        const colW = Math.round((iw - colGap) / 2);

        const drawMetaTile = (tx, labelTitle, valueText, tileAccent) => {
            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
            drawRoundedRect(ctx, tx, metaY, colW, metaBoxH, 14 * scale);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            drawRoundedRect(ctx, tx, metaY, colW, metaBoxH, 14 * scale);
            ctx.stroke();

            ctx.fillStyle = tileAccent;
            ctx.textBaseline = 'top';
            ctx.font = `800 ${Math.round(15 * scale)}px "${font}", sans-serif`;
            ctx.fillText(labelTitle, tx + Math.round(16 * scale), metaY + Math.round(12 * scale), colW - Math.round(32 * scale));

            ctx.fillStyle = '#ffffff';
            ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            ctx.fillText(valueText, tx + Math.round(16 * scale), metaY + Math.round(36 * scale), colW - Math.round(32 * scale));
            ctx.restore();
        };

        drawMetaTile(ix, '✍️  ATAS NAMA', signText, theme.gold);
        drawMetaTile(ix + colW + colGap, '🌟  MOMEN PERINGATAN', momentText, theme.tileAccent);

        if (hopeText) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
            drawRoundedRect(ctx, ix, hopeY, iw, hopeH, 12 * scale);
            ctx.fill();
            ctx.strokeStyle = `${theme.gold}66`;
            ctx.lineWidth = 1;
            drawRoundedRect(ctx, ix, hopeY, iw, hopeH, 12 * scale);
            ctx.stroke();

            ctx.fillStyle = '#fde68a';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            ctx.fillText(`✨  ${hopeText}`, ix + iw / 2, hopeY + hopeH / 2 + 1, iw - Math.round(28 * scale));
            ctx.textAlign = 'left';
        }
    }

    // Uniform Pemdes Header & Footer Bars
    if (poster.showHeader) {
        drawFestivePemdesHeader(ctx, W, scale, font, theme.headerBg, theme.gold, brandKit, villageLogoImg, regencyLogoImg, headerH);
    }
    if (poster.showFooter) {
        const footerY = H - footerH;
        ctx.fillStyle = theme.footerBg;
        ctx.fillRect(0, footerY, W, footerH);
        const padFooterX = Math.round(44 * scale);
        drawPemdesMinimalIcons(ctx, padFooterX, footerY + footerH / 2, W - padFooterX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, theme.gold, theme.footerBg, Boolean(carouselMeta?.showSlideNumber));
    }
    drawCarouselSlideBadge(ctx, scale, font, theme.gold, footerH > 0 ? H - footerH / 2 : H - Math.round(30 * scale), W - Math.round(44 * scale), carouselMeta);
}
function renderGaleriKegiatan(params) {
    const { ctx, W, H, scale, isLandscape, font, primary, secondary, accent, poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta, } = params;
    const isPhotoOnlySlide = Boolean(carouselMeta && carouselMeta.total > 1 && carouselMeta.current > 1);
    const footerH = poster.showFooter ? Math.round(104 * scale) : 0;
    // Slide 2+: Foto kegiatan saja dengan tema header & footer Pemdes yang sama (tanpa teks judul/subjudul)
    if (photoImg) {
        drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
    }
    else {
        drawJournalisticBackdrop(ctx, W, H, primary, secondary);
    }
    const rgb = hexToRgb(primary);
    const secRgb = hexToRgb(secondary);
    const alpha = Math.max(0.35, Math.min(0.95, poster.overlayOpacity));
    if (poster.showHeader) {
        const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.32);
        topGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(0.92, alpha + 0.1)})`);
        topGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, W, H * 0.32);
        drawFloatingMasthead(ctx, W, scale, font, accent, brandKit, villageLogoImg, regencyLogoImg);
    }
    if (poster.showFooter) {
        const botGrad = ctx.createLinearGradient(0, H - Math.round(160 * scale), 0, H);
        botGrad.addColorStop(0, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0)`);
        botGrad.addColorStop(1, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0.92)`);
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, H - Math.round(160 * scale), W, Math.round(160 * scale));
        const padX = Math.round(52 * scale);
        const dividerY = H - Math.round(82 * scale);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(padX, dividerY, W - padX * 2, Math.max(1, Math.round(1.5 * scale)));
        drawPemdesMinimalIcons(ctx, padX, H - Math.round(42 * scale), W - padX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, accent, secondary, Boolean(carouselMeta?.showSlideNumber));
    }
    if (isPhotoOnlySlide) {
        drawCarouselSlideBadge(ctx, scale, font, accent, poster.showFooter ? H - Math.round(42 * scale) : H - Math.round(30 * scale), W - Math.round(52 * scale), carouselMeta);
    }
    void footerH;
    void isLandscape;
}
function renderAgendaKegiatan(params) {
    const {
        ctx, W, H, scale, isLandscape, font, primary, secondary, accent,
        poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta,
    } = params;

    const headerH = poster.showHeader ? Math.round(118 * scale) : 0;
    const footerH = poster.showFooter ? Math.round(86 * scale) : 0;
    const contentTop = headerH;
    const contentH = H - headerH - footerH;

    // 1. Vibrant Full-Bleed Photo or Modern Community Event Gradient Backdrop
    if (photoImg) {
        drawCoverImage(ctx, photoImg, 0, contentTop, W, contentH, photoAdjust);
        const ov = ctx.createLinearGradient(0, contentTop, 0, H - footerH);
        ov.addColorStop(0, 'rgba(9, 59, 110, 0.25)');
        ov.addColorStop(0.45, 'rgba(15, 23, 42, 0.55)');
        ov.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
        ctx.fillStyle = ov;
        ctx.fillRect(0, contentTop, W, contentH);
    }
    else {
        const bgGrad = ctx.createLinearGradient(0, contentTop, W, H - footerH);
        bgGrad.addColorStop(0, primary);
        bgGrad.addColorStop(0.55, '#0f2d6b');
        bgGrad.addColorStop(1, secondary);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, contentTop, W, contentH);

        // Eye-catching decorative radial rings & festive stars
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 201, 27, 0.16)';
        ctx.lineWidth = Math.max(2, Math.round(3 * scale));
        ctx.beginPath();
        ctx.arc(W * 0.84, contentTop + contentH * 0.22, Math.round(170 * scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(W * 0.84, contentTop + contentH * 0.22, Math.round(250 * scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        drawSparkleStar(ctx, W * 0.15, contentTop + contentH * 0.16, Math.round(18 * scale), '#ffc91b', 0.85);
        drawSparkleStar(ctx, W * 0.88, contentTop + contentH * 0.14, Math.round(14 * scale), accent, 0.85);
    }

    const pad = Math.round(42 * scale);

    // 2. Floating Calendar Date Card (Top-Left or Top-Right below Header)
    const rawDate = (poster.dateLabel || todayShort()).trim();
    const dateParts = rawDate.split(/\s+/);
    const calDay = dateParts[0] || '11';
    const calSub = dateParts.slice(1).join(' ').toUpperCase() || 'AGENDA';

    if (!isLandscape) {
        const calW = Math.round(166 * scale);
        const calH = Math.round(138 * scale);
        const calX = W - pad - calW;
        const calY = contentTop + Math.round(28 * scale);

        ctx.save();
        ctx.shadowColor = 'rgba(2, 6, 23, 0.35)';
        ctx.shadowBlur = Math.round(22 * scale);
        ctx.shadowOffsetY = Math.round(8 * scale);
        ctx.fillStyle = '#ffffff';
        drawRoundedRect(ctx, calX, calY, calW, calH, 20 * scale);
        ctx.fill();
        ctx.restore();

        // Gold top calendar header strip
        ctx.save();
        drawRoundedRect(ctx, calX, calY, calW, calH, 20 * scale);
        ctx.clip();
        ctx.fillStyle = '#ffc91b';
        ctx.fillRect(calX, calY, calW, Math.round(38 * scale));
        ctx.restore();

        ctx.fillStyle = '#093b6e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(17 * scale)}px "${font}", sans-serif`;
        ctx.fillText('TANGGAL', calX + calW / 2, calY + Math.round(19 * scale));

        ctx.fillStyle = '#093b6e';
        ctx.font = `800 ${Math.round(44 * scale)}px "${font}", sans-serif`;
        ctx.fillText(calDay, calX + calW / 2, calY + Math.round(74 * scale), calW - Math.round(16 * scale));

        ctx.fillStyle = '#0088cc';
        ctx.font = `700 ${Math.round(18 * scale)}px "${font}", sans-serif`;
        ctx.fillText(calSub, calX + calW / 2, calY + Math.round(114 * scale), calW - Math.round(16 * scale));
        ctx.textAlign = 'left';
    }

    // 3. Modern Event Showcase Card (lower-third on portrait/square, full balanced on landscape)
    const cardX = pad;
    const cardW = W - pad * 2;
    const minCardTop = isLandscape
        ? contentTop + Math.round(24 * scale)
        : contentTop + Math.round(contentH * 0.25);
    const cardMaxBottom = H - footerH - Math.round(24 * scale);

    const innerPadX = Math.round(38 * scale);
    const iw = cardW - innerPadX * 2;
    const ix = cardX + innerPadX;

    const timeText = (poster.agendaTime || '08.00 WITA – Selesai').trim();
    const locText = (poster.agendaLocation || `Balai ${brandKit.villageName.replace(/^Pemerintah\s+/i, '')}`).trim();
    const inviteText = (poster.agendaInvite || 'Terbuka untuk Seluruh Warga Desa').trim();

    const badgeH = Math.round(40 * scale);
    const metaBoxH = Math.round(74 * scale);
    const inviteH = inviteText ? Math.round(40 * scale) : 0;
    const topInsidePad = Math.round(32 * scale);
    const bottomInsidePad = Math.round(26 * scale);
    const fixedInsideH =
        topInsidePad +
        (poster.badgeText ? badgeH + Math.round(18 * scale) : 0) +
        Math.round(22 * scale) +
        metaBoxH +
        (inviteH ? Math.round(14 * scale) + inviteH : 0) +
        bottomInsidePad;

    const maxCardH = cardMaxBottom - minCardTop;
    const availTextH = Math.max(80, maxCardH - fixedInsideH);

    const fitted = fitTextBlockToSpace({
        ctx,
        font,
        titleText: poster.title || 'Agenda & Kegiatan Masyarakat Desa',
        subText: poster.subtitle || '',
        maxWidth: iw,
        maxHeight: availTextH,
        baseTitleSize: Math.round((isLandscape ? 42 : 54) * scale),
        baseSubSize: Math.round((isLandscape ? 23 : 28) * scale),
    });

    const cardH = Math.min(maxCardH, fixedInsideH + fitted.totalH);
    const cardTop = cardMaxBottom - cardH;

    // Glass card container
    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
    ctx.shadowBlur = Math.round(32 * scale);
    ctx.shadowOffsetY = Math.round(10 * scale);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
    ctx.fill();
    ctx.restore();

    // Vibrant Gold -> Cyan top accent strip clipped to card rounded top
    ctx.save();
    drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
    ctx.clip();
    const stripGrad = ctx.createLinearGradient(cardX, cardTop, cardX + cardW, cardTop);
    stripGrad.addColorStop(0, '#ffc91b');
    stripGrad.addColorStop(1, accent);
    ctx.fillStyle = stripGrad;
    ctx.fillRect(cardX, cardTop, cardW, Math.round(8 * scale));
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1.5, Math.round(1.5 * scale));
    drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 26 * scale);
    ctx.stroke();
    ctx.restore();

    let cy = cardTop + topInsidePad;

    // Badge + Date inline on landscape
    if (poster.badgeText) {
        const bText = poster.badgeText.toUpperCase();
        ctx.font = `800 ${Math.round(20 * scale)}px "${font}", sans-serif`;
        const bw = Math.min(iw, ctx.measureText(bText).width + Math.round(32 * scale));
        ctx.fillStyle = '#ffc91b';
        drawRoundedRect(ctx, ix, cy, bw, badgeH, 999);
        ctx.fill();
        ctx.fillStyle = '#093b6e';
        ctx.textBaseline = 'middle';
        ctx.fillText(bText, ix + Math.round(16 * scale), cy + badgeH / 2 + 1, bw - Math.round(32 * scale));
        if (poster.dateLabel && bw + Math.round(90 * scale) < iw) {
            ctx.fillStyle = accent;
            ctx.font = `700 ${Math.round(20 * scale)}px "${font}", sans-serif`;
            ctx.fillText(`📅  ${poster.dateLabel.toUpperCase()}`, ix + bw + Math.round(18 * scale), cy + badgeH / 2 + 1, iw - bw - Math.round(18 * scale));
        }
        cy += badgeH + Math.round(18 * scale);
    }

    // Event Headline & Description
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${fitted.titleSize}px "${font}", sans-serif`;
    for (const line of fitted.titleLines) {
        ctx.fillText(line, ix, cy);
        cy += fitted.titleLineH;
    }

    if (fitted.subLines.length > 0) {
        cy += fitted.gap;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.94)';
        ctx.font = `500 ${fitted.subSize}px "${font}", sans-serif`;
        for (const line of fitted.subLines) {
            ctx.fillText(line, ix, cy);
            cy += fitted.subLineH;
        }
    }

    // 2-Column Time & Location Info Strip anchored near bottom of card
    const infoBottomY = cardTop + cardH - bottomInsidePad;
    const inviteY = infoBottomY - inviteH;
    const metaY = (inviteH ? inviteY - Math.round(14 * scale) : infoBottomY) - metaBoxH;
    const colGap = Math.round(16 * scale);
    const colW = Math.round((iw - colGap) / 2);

    const drawMetaTile = (tx, labelTitle, valueText, tileAccent) => {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        drawRoundedRect(ctx, tx, metaY, colW, metaBoxH, 14 * scale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, tx, metaY, colW, metaBoxH, 14 * scale);
        ctx.stroke();

        ctx.fillStyle = tileAccent;
        ctx.textBaseline = 'top';
        ctx.font = `800 ${Math.round(15 * scale)}px "${font}", sans-serif`;
        ctx.fillText(labelTitle, tx + Math.round(16 * scale), metaY + Math.round(12 * scale), colW - Math.round(32 * scale));

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(20 * scale)}px "${font}", sans-serif`;
        ctx.fillText(valueText, tx + Math.round(16 * scale), metaY + Math.round(36 * scale), colW - Math.round(32 * scale));
        ctx.restore();
    };

    drawMetaTile(ix, '🕒  WAKTU PELAKSANAAN', timeText, '#ffc91b');
    drawMetaTile(ix + colW + colGap, '📍  LOKASI KEGIATAN', locText, accent);

    if (inviteText) {
        const invGrad = ctx.createLinearGradient(ix, inviteY, ix + iw, inviteY);
        invGrad.addColorStop(0, accent);
        invGrad.addColorStop(1, '#38bdf8');
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        drawRoundedRect(ctx, ix, inviteY, iw, inviteH, 12 * scale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, ix, inviteY, iw, inviteH, 12 * scale);
        ctx.stroke();

        ctx.fillStyle = '#fde047';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
        ctx.fillText(`✨  ${inviteText}`, ix + iw / 2, inviteY + inviteH / 2 + 1, iw - Math.round(28 * scale));
        ctx.textAlign = 'left';
    }

    // 4. Header Branding Bar
    if (poster.showHeader) {
        ctx.fillStyle = primary;
        ctx.fillRect(0, 0, W, headerH);
        ctx.fillStyle = '#ffc91b';
        ctx.fillRect(0, headerH - Math.round(5 * scale), W, Math.round(5 * scale));
        const logoSize = Math.round(60 * scale);
        const padH = Math.round(34 * scale);
        const logoY = Math.round((headerH - logoSize) / 2 - 2 * scale);
        let lx = padH;
        if (regencyLogoImg) drawContainLogo(ctx, regencyLogoImg, lx, logoY, logoSize);
        else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'regency', '#ffc91b');
        lx += logoSize + Math.round(12 * scale);
        if (villageLogoImg) drawContainLogo(ctx, villageLogoImg, lx, logoY, logoSize);
        else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'village', '#ffc91b');
        lx += logoSize + Math.round(18 * scale);

        const logoCenterY = logoY + logoSize / 2;
        const ruleW = Math.round(6 * scale);
        const ruleH = Math.round(44 * scale);
        drawMastheadRule(ctx, lx, Math.round(logoCenterY - ruleH / 2), ruleH, ruleW, '#ffc91b');
        lx += ruleW + Math.round(14 * scale);

        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(25 * scale)}px "${font}", sans-serif`;
        ctx.fillText(brandKit.villageName.toUpperCase(), lx, logoCenterY - Math.round(12 * scale));
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `600 ${Math.round(18 * scale)}px "${font}", sans-serif`;
        ctx.fillText(brandKit.districtName || brandKit.headerText, lx, logoCenterY + Math.round(14 * scale));
    }

    // 5. Footer Branding Bar
    if (poster.showFooter) {
        const footerY = H - footerH;
        ctx.fillStyle = secondary;
        ctx.fillRect(0, footerY, W, footerH);
        const padFooterX = Math.round(44 * scale);
        drawPemdesMinimalIcons(ctx, padFooterX, footerY + footerH / 2, W - padFooterX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, accent, secondary, Boolean(carouselMeta?.showSlideNumber));
    }
    drawCarouselSlideBadge(ctx, scale, font, accent, footerH > 0 ? H - footerH / 2 : H - Math.round(30 * scale), W - Math.round(44 * scale), carouselMeta);
}
function todayShort() {
    return new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
function renderUmkmPotensi(params) {
    const {
        ctx, W, H, scale, isLandscape, font, primary, secondary, accent,
        poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta,
    } = params;

    const headerH = poster.showHeader ? Math.round(118 * scale) : 0;
    const footerH = poster.showFooter ? Math.round(86 * scale) : 0;
    const contentTop = headerH;
    const contentH = H - headerH - footerH;

    // 1. Modern clean light-surface background with subtle decorative gradient & soft glow
    const bgGrad = ctx.createLinearGradient(0, contentTop, W, H - footerH);
    bgGrad.addColorStop(0, '#f8fafc');
    bgGrad.addColorStop(1, '#eef2ff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, contentTop, W, contentH);

    // Subtle decorative corner circle accents
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(W * 0.92, contentTop + contentH * 0.14, Math.round(210 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(W * 0.08, H - footerH - contentH * 0.12, Math.round(160 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const pad = Math.round(44 * scale);
    const gap = Math.round(28 * scale);

    // Compute layout areas (Landscape = Left Photo + Right Card; Portrait/Square = Top Photo + Overlapping Bottom Card)
    let photoX = pad;
    let photoY = contentTop + Math.round(28 * scale);
    let photoW = W - pad * 2;
    let photoH = Math.round(contentH * 0.45);

    let cardX = pad;
    let cardY = photoY + photoH - Math.round(28 * scale);
    let cardW = W - pad * 2;
    let cardH = H - footerH - cardY - Math.round(24 * scale);

    if (isLandscape) {
        photoW = Math.round((W - pad * 2 - gap) * 0.46);
        photoH = contentH - Math.round(52 * scale);
        photoY = contentTop + Math.round(26 * scale);
        cardX = photoX + photoW + gap;
        cardY = photoY;
        cardW = W - pad - cardX;
        cardH = photoH;
    }

    // 2. Showcase Photo Frame with Soft Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = Math.round(26 * scale);
    ctx.shadowOffsetY = Math.round(10 * scale);
    ctx.fillStyle = primary;
    drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
    ctx.clip();
    if (photoImg) {
        drawCoverImage(ctx, photoImg, photoX, photoY, photoW, photoH, photoAdjust);
    } else {
        const pg = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
        pg.addColorStop(0, primary);
        pg.addColorStop(1, secondary);
        ctx.fillStyle = pg;
        ctx.fillRect(photoX, photoY, photoW, photoH);
        drawSparkleStar(ctx, photoX + photoW * 0.5, photoY + photoH * 0.44, Math.round(42 * scale), accent, 0.7);
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.font = `700 ${Math.round(22 * scale)}px "${font}", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FOTO PRODUK / POTENSI DESA', photoX + photoW / 2, photoY + photoH * 0.62);
        ctx.textAlign = 'left';
    }
    ctx.restore();

    // Subtle frosted inner stroke around photo
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
    drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 26 * scale);
    ctx.stroke();
    ctx.restore();

    // 3. Floating Spotlight Tag Pill (Harga / Unggulan) on Top-Left of Photo
    const spotlightText = (poster.umkmTag || 'PRODUK UNGGULAN DESA').trim();
    if (spotlightText) {
        ctx.save();
        ctx.font = `800 ${Math.round(20 * scale)}px "${font}", sans-serif`;
        const label = `★  ${spotlightText.toUpperCase()}`;
        const pillW = Math.min(photoW - Math.round(40 * scale), ctx.measureText(label).width + Math.round(36 * scale));
        const pillH = Math.round(42 * scale);
        const px = photoX + Math.round(20 * scale);
        const py = photoY + Math.round(20 * scale);
        ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
        ctx.shadowBlur = Math.round(14 * scale);
        ctx.fillStyle = '#ffc91b';
        drawRoundedRect(ctx, px, py, pillW, pillH, 999);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = '#093b6e';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + Math.round(18 * scale), py + pillH / 2 + 1, pillW - Math.round(36 * scale));
        ctx.restore();
    }

    // 4. Modern Floating White Info Card
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = Math.round(28 * scale);
    ctx.shadowOffsetY = Math.round(8 * scale);
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24 * scale);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.8)';
    ctx.lineWidth = Math.max(1.5, Math.round(1.5 * scale));
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24 * scale);
    ctx.stroke();
    ctx.restore();

    // Card inner content
    const innerPadX = Math.round(36 * scale);
    const innerPadY = Math.round(30 * scale);
    const ix = cardX + innerPadX;
    const iw = cardW - innerPadX * 2;
    let cy = cardY + innerPadY;

    // Category pill + Date
    if (poster.badgeText) {
        const bText = poster.badgeText.toUpperCase();
        ctx.font = `800 ${Math.round(19 * scale)}px "${font}", sans-serif`;
        const bw = Math.min(iw, ctx.measureText(bText).width + Math.round(28 * scale));
        const bh = Math.round(36 * scale);
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, ix, cy, bw, bh, 8 * scale);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.textBaseline = 'middle';
        ctx.fillText(bText, ix + Math.round(14 * scale), cy + bh / 2 + 1, bw - Math.round(28 * scale));
        if (poster.dateLabel && bw + Math.round(100 * scale) < iw) {
            ctx.fillStyle = '#64748b';
            ctx.font = `600 ${Math.round(19 * scale)}px "${font}", sans-serif`;
            ctx.fillText(poster.dateLabel, ix + bw + Math.round(16 * scale), cy + bh / 2 + 1, iw - bw - Math.round(16 * scale));
        }
        cy += bh + Math.round(16 * scale);
    }

    // Reserve exact space for Location Chip & CTA Button at bottom of card
    const ctaText = (poster.umkmCta || 'Pesan / Info Lengkap di Kantor Desa').trim();
    const locText = (poster.umkmLocation || brandKit.districtName || 'Desa Tobadak').trim();
    const cardBottom = cardY + cardH - Math.round(22 * scale);
    const ctaH = Math.round(46 * scale);
    const ctaY = cardBottom - ctaH;
    const chipH = Math.round(34 * scale);
    const bottomReserve = (ctaText ? ctaH + Math.round(14 * scale) : 0) + (locText ? chipH + Math.round(14 * scale) : 0);
    const availTextH = Math.max(70, cardBottom - bottomReserve - cy);

    const fitted = fitTextBlockToSpace({
        ctx,
        font,
        titleText: poster.title || 'Potensi & Produk Unggulan Desa',
        subText: poster.subtitle || '',
        maxWidth: iw,
        maxHeight: availTextH,
        baseTitleSize: Math.round((isLandscape ? 38 : 48) * scale),
        baseSubSize: Math.round((isLandscape ? 22 : 26) * scale),
    });

    ctx.fillStyle = primary;
    ctx.textBaseline = 'top';
    ctx.font = `800 ${fitted.titleSize}px "${font}", sans-serif`;
    for (const line of fitted.titleLines) {
        ctx.fillText(line, ix, cy);
        cy += fitted.titleLineH;
    }

    if (fitted.subLines.length > 0) {
        cy += fitted.gap;
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${fitted.subSize}px "${font}", sans-serif`;
        for (const line of fitted.subLines) {
            ctx.fillText(line, ix, cy);
            cy += fitted.subLineH;
        }
    }

    if (locText && ctaY - cy > Math.round(46 * scale)) {
        const locLabel = `📍  ${locText}`;
        ctx.font = `600 ${Math.round(19 * scale)}px "${font}", sans-serif`;
        const chipW = Math.min(iw, ctx.measureText(locLabel).width + Math.round(32 * scale));
        const chipY = ctaY - chipH - Math.round(12 * scale);
        ctx.fillStyle = '#f1f5f9';
        drawRoundedRect(ctx, ix, chipY, chipW, chipH, 10 * scale);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.textBaseline = 'middle';
        ctx.fillText(locLabel, ix + Math.round(16 * scale), chipY + chipH / 2 + 1, chipW - Math.round(32 * scale));
    }

    if (ctaText) {
        ctx.save();
        ctx.font = `700 ${Math.round(21 * scale)}px "${font}", sans-serif`;
        const ctaLabel = `${ctaText}   →`;
        const ctaW = Math.min(iw, Math.max(Math.round(iw * 0.58), ctx.measureText(ctaLabel).width + Math.round(48 * scale)));
        const ctaGrad = ctx.createLinearGradient(ix, ctaY, ix + ctaW, ctaY);
        ctaGrad.addColorStop(0, primary);
        ctaGrad.addColorStop(1, '#0088cc');
        ctx.fillStyle = ctaGrad;
        drawRoundedRect(ctx, ix, ctaY, ctaW, ctaH, 14 * scale);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(ctaLabel, ix + Math.round(24 * scale), ctaY + ctaH / 2 + 1, ctaW - Math.round(48 * scale));
        ctx.restore();
    }

    // 5. Header Branding Bar
    if (poster.showHeader) {
        ctx.fillStyle = primary;
        ctx.fillRect(0, 0, W, headerH);
        ctx.fillStyle = accent;
        ctx.fillRect(0, headerH - Math.round(5 * scale), W, Math.round(5 * scale));
        const logoSize = Math.round(60 * scale);
        const padH = Math.round(34 * scale);
        const logoY = Math.round((headerH - logoSize) / 2 - 2 * scale);
        let lx = padH;
        if (regencyLogoImg) drawContainLogo(ctx, regencyLogoImg, lx, logoY, logoSize);
        else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'regency', accent);
        lx += logoSize + Math.round(12 * scale);
        if (villageLogoImg) drawContainLogo(ctx, villageLogoImg, lx, logoY, logoSize);
        else drawDefaultEmblemLogo(ctx, lx, logoY, logoSize, 'village', accent);
        lx += logoSize + Math.round(18 * scale);

        const logoCenterY = logoY + logoSize / 2;
        const ruleW = Math.round(6 * scale);
        const ruleH = Math.round(44 * scale);
        drawMastheadRule(ctx, lx, Math.round(logoCenterY - ruleH / 2), ruleH, ruleW, accent);
        lx += ruleW + Math.round(14 * scale);

        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(25 * scale)}px "${font}", sans-serif`;
        ctx.fillText(brandKit.villageName.toUpperCase(), lx, logoCenterY - Math.round(12 * scale));
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `600 ${Math.round(18 * scale)}px "${font}", sans-serif`;
        ctx.fillText(brandKit.districtName || brandKit.headerText, lx, logoCenterY + Math.round(14 * scale));
    }

    // 6. Footer Branding Bar
    if (poster.showFooter) {
        const footerY = H - footerH;
        ctx.fillStyle = secondary;
        ctx.fillRect(0, footerY, W, footerH);
        const padFooterX = Math.round(44 * scale);
        drawPemdesMinimalIcons(ctx, padFooterX, footerY + footerH / 2, W - padFooterX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, accent, secondary, Boolean(carouselMeta?.showSlideNumber));
    }
    drawCarouselSlideBadge(ctx, scale, font, accent, footerH > 0 ? H - footerH / 2 : H - Math.round(30 * scale), W - Math.round(44 * scale), carouselMeta);
}

export async function renderPosterToCanvas(canvas, poster, brandKit, template, carouselMeta) {
    const preset = PLATFORM_PRESETS[poster.platform] || PLATFORM_PRESETS.ig_feed;
    const W = preset.width;
    const H = preset.height;
    if (canvas.width !== W)
        canvas.width = W;
    if (canvas.height !== H)
        canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx)
        return;
    const primary = poster.primaryColor || brandKit.colors.primary;
    const secondary = brandKit.colors.secondary || '#0f1847';
    const accent = poster.accentColor || brandKit.colors.accent;
    const font = poster.fontFamily || brandKit.fontFamily || 'Plus Jakarta Sans';
    const layout = template?.layout || 'pemdes-overlay';
    const isLandscape = W > H;
    const scale = Math.min(W, H) / 1080;
    // Load images concurrently
    const [photoImg, villageLogoImg, regencyLogoImg] = await Promise.all([
        loadImage(poster.photoUrl),
        loadImage(brandKit.villageLogo),
        loadImage(brandKit.regencyLogo),
    ]);
    const photoAdjust = {
        offsetX: poster.photoOffsetX ?? 0,
        offsetY: poster.photoOffsetY ?? 0,
        zoom: poster.photoZoom ?? 1,
    };
    if (layout === 'full-bleed') {
        renderAgendaKegiatan({ ctx, W, H, scale, isLandscape, font, primary, secondary, accent, poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta });
        return;
    }
    if (layout === 'split-frame') {
        renderUmkmPotensi({ ctx, W, H, scale, isLandscape, font, primary, secondary, accent, poster, brandKit, photoImg, villageLogoImg, regencyLogoImg, photoAdjust, carouselMeta });
        return;
    }
    if (layout === 'galeri-kegiatan' && carouselMeta && carouselMeta.total > 1 && carouselMeta.current > 1) {
        renderGaleriKegiatan({
            ctx,
            W,
            H,
            scale,
            isLandscape,
            font,
            primary,
            secondary,
            accent,
            poster,
            brandKit,
            photoImg,
            villageLogoImg,
            regencyLogoImg,
            photoAdjust,
            carouselMeta,
        });
        return;
    }
    if (
        layout === 'ucapan-nasional' ||
        layout === 'idul-fitri' ||
        layout === 'natal-elegan' ||
        layout === 'natal-hangat' ||
        layout === 'tahun-baru' ||
        layout === 'hari-guru' ||
        layout === 'hari-nyepi' ||
        layout === 'hut-ri' ||
        layout === 'sumpah-pemuda' ||
        layout === 'hari-ibu'
    ) {
        renderFestiveTemplate({
            ctx,
            layout,
            W,
            H,
            scale,
            isLandscape,
            font,
            primary,
            secondary,
            accent,
            poster,
            brandKit,
            photoImg,
            villageLogoImg,
            regencyLogoImg,
            photoAdjust,
            carouselMeta,
        });
        return;
    }
    const isCarouselBodySlide = Boolean(carouselMeta && carouselMeta.total > 1 && carouselMeta.current > 1);
    // ============================================================================
    // SPECIAL LAYOUT: PEMDES OVERLAY (Top Journalistic Newsroom + Desa Tobadak Style)
    // ============================================================================
    if (layout === 'pemdes-overlay' || layout === 'galeri-kegiatan') {
        if (photoImg) {
            drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
        }
        else {
            drawJournalisticBackdrop(ctx, W, H, primary, secondary);
        }
        const rgb = hexToRgb(primary);
        const secRgb = hexToRgb(secondary);
        const alpha = Math.max(0.35, Math.min(0.95, poster.overlayOpacity));
        const bodyWithPhoto = isCarouselBodySlide && Boolean(photoImg);
        if (isCarouselBodySlide && !photoImg) {
            // Full-frame dark editorial overlay when Slide 2+ has no photo
            const fullOverlayAlpha = Math.min(0.9, Math.max(0.72, alpha));
            const fullGrad = ctx.createLinearGradient(0, 0, 0, H);
            fullGrad.addColorStop(0, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${fullOverlayAlpha})`);
            fullGrad.addColorStop(0.5, `rgba(15, 23, 42, ${Math.min(0.92, fullOverlayAlpha + 0.04)})`);
            fullGrad.addColorStop(1, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${Math.min(0.96, fullOverlayAlpha + 0.08)})`);
            ctx.fillStyle = fullGrad;
            ctx.fillRect(0, 0, W, H);
        }
        else {
            // 1. Smooth atmospheric top gradient (frames masthead & logos while keeping activity photo visible)
            const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.44);
            topGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(0.95, alpha + 0.14)})`);
            topGrad.addColorStop(0.48, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha * 0.55})`);
            topGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
            ctx.fillStyle = topGrad;
            ctx.fillRect(0, 0, W, H * 0.44);
            // 2. Editorial lower-third gradient (anchors headline / activity details cleanly at bottom)
            const botGrad = ctx.createLinearGradient(0, H * 0.36, 0, H);
            botGrad.addColorStop(0, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0)`);
            botGrad.addColorStop(0.36, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${alpha * 0.68})`);
            botGrad.addColorStop(0.7, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${Math.min(0.94, alpha + 0.16)})`);
            botGrad.addColorStop(1, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0.98)`);
            ctx.fillStyle = botGrad;
            ctx.fillRect(0, H * 0.36, W, H * 0.64);
        }
        const padX = Math.round(52 * scale);
        // 3. Floating Top Masthead: Left Emblems + Right Vertical Gold Rule & PEMERINTAH / DESA TOBADAK
        if (poster.showHeader) {
            const logoSize = Math.round(58 * scale);
            const logoTopY = Math.round(30 * scale);
            let lx = Math.round(38 * scale);
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.35)';
            ctx.shadowBlur = 10 * scale;
            if (regencyLogoImg) {
                drawContainLogo(ctx, regencyLogoImg, lx, logoTopY, logoSize);
            }
            else {
                drawDefaultEmblemLogo(ctx, lx, logoTopY, logoSize, 'regency', accent);
            }
            lx += logoSize + Math.round(12 * scale);
            if (villageLogoImg) {
                drawContainLogo(ctx, villageLogoImg, lx, logoTopY, logoSize);
            }
            else {
                drawDefaultEmblemLogo(ctx, lx, logoTopY, logoSize, 'village', accent);
            }
            ctx.restore();
            // Top-Right: Accent vertical bar + stacked "PEMERINTAH" / "DESA TOBADAK"
            const rawName = (brandKit.villageName || 'PEMERINTAH DESA TOBADAK').trim().toUpperCase();
            const hasPem = rawName.startsWith('PEMERINTAH ');
            const line1 = 'PEMERINTAH';
            const line2 = hasPem ? rawName.replace(/^PEMERINTAH\s+/, '') : rawName;
            const line1FontSize = Math.round(26 * scale);
            const line2FontSize = Math.round(20 * scale);
            ctx.font = `800 ${line1FontSize}px "${font}", sans-serif`;
            const w1 = ctx.measureText(line1).width;
            ctx.font = `700 ${line2FontSize}px "${font}", sans-serif`;
            const w2 = ctx.measureText(line2).width;
            const ruleW = Math.round(6 * scale);
            const ruleGapText = Math.round(14 * scale);
            const textBlockW = Math.max(w1, w2);
            const rightPadX = Math.round(38 * scale);
            const barX = W - rightPadX - textBlockW - ruleW - ruleGapText;
            const mastheadTop = logoTopY + Math.round((logoSize - Math.round(48 * scale)) / 2);
            const textX = barX + ruleW + ruleGapText;
            // Rapi & eye-catching: garis 2-segmen menyesuaikan tinggi teks yang lebih ringkas
            drawMastheadRule(ctx, barX, mastheadTop + Math.round(2 * scale), Math.round(45 * scale), ruleW, accent);
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'top';
            ctx.font = `800 ${line1FontSize}px "${font}", sans-serif`;
            ctx.fillText(line1, textX, mastheadTop);
            ctx.fillStyle = '#f8fafc';
            ctx.font = `700 ${line2FontSize}px "${font}", sans-serif`;
            ctx.fillText(line2, textX, mastheadTop + Math.round(28 * scale));
        }
        // 4. Journalistic News Block (Cover on Slide 1, Editorial Body / Activity Detail on Slide 2+)
        const footerAreaH = poster.showFooter ? Math.round(104 * scale) : Math.round(44 * scale);
        const textOnlyBody = isCarouselBodySlide && !bodyWithPhoto;
        const ruleGap = textOnlyBody ? 0 : Math.round(26 * scale);
        const textX = padX + ruleGap;
        const contentW = W - padX * 2 - ruleGap;
        const badgeH = Math.round(44 * scale);
        const topReserved = bodyWithPhoto
            ? Math.round(H * 0.38)
            : textOnlyBody
                ? Math.round(160 * scale) + (!carouselMeta?.showSlideNumber ? Math.round(60 * scale) : 0)
                : Math.round(165 * scale);
        const badgeReserve = !textOnlyBody ? badgeH + Math.round(20 * scale) : 0;
        const availH = Math.max(100, H - footerAreaH - Math.round(28 * scale) - topReserved - badgeReserve);
        const fitted = fitTextBlockToSpace({
            ctx,
            font,
            titleText: poster.title || 'Informasi Resmi Pemerintah Desa Tobadak',
            subText: poster.subtitle || '',
            maxWidth: contentW,
            maxHeight: availH,
            baseTitleSize: Math.round((isLandscape ? 46 : bodyWithPhoto ? 50 : textOnlyBody ? 58 : 62) * scale),
            baseSubSize: Math.round((isLandscape ? 24 : bodyWithPhoto ? 28 : textOnlyBody ? 34 : 31) * scale),
            subLineRatio: 1.4,
        });
        const titleFontSize = fitted.titleSize;
        const subFontSize = fitted.subSize;
        const titleLines = fitted.titleLines;
        const subLines = fitted.subLines;
        const titleLineH = fitted.titleLineH;
        const subLineH = fitted.subLineH;
        const totalNewsBlockH = (textOnlyBody && carouselMeta && !carouselMeta.showSlideNumber ? Math.round(60 * scale) : badgeReserve) + fitted.totalH;
        let cursorY = textOnlyBody
            ? Math.max(Math.round(160 * scale), Math.round((H - footerAreaH - totalNewsBlockH) * 0.56))
            : H - footerAreaH - totalNewsBlockH - Math.round(28 * scale);
        if (cursorY < Math.round(145 * scale))
            cursorY = Math.round(145 * scale);
        if (textOnlyBody && carouselMeta && !carouselMeta.showSlideNumber) {
            // Accent label + short underline bar (slide counter itself lives in bottom-right corner)
            const curStr = String(carouselMeta.current).padStart(2, '0');
            const slideLabel = (poster.badgeText || `SLIDE ${curStr}`).toUpperCase();
            ctx.fillStyle = accent;
            ctx.textBaseline = 'top';
            ctx.font = `800 ${Math.round(24 * scale)}px "${font}", sans-serif`;
            ctx.fillText(slideLabel, padX, cursorY, contentW);
            cursorY += Math.round(34 * scale);
            ctx.fillStyle = accent;
            drawRoundedRect(ctx, padX, cursorY, Math.round(64 * scale), Math.round(5 * scale), 3 * scale);
            ctx.fill();
            cursorY += Math.round(26 * scale);
        }
        else if (!textOnlyBody) {
            // Kicker Pill + Journalistic Dateline
            const kickerText = (poster.badgeText || (isCarouselBodySlide ? `KEGIATAN • SLIDE ${carouselMeta.current}` : 'KABAR TOBADAK')).toUpperCase();
            ctx.font = `800 ${Math.round(21 * scale)}px "${font}", sans-serif`;
            const bw = Math.min(contentW, ctx.measureText(kickerText).width + Math.round(32 * scale));
            ctx.fillStyle = accent;
            drawRoundedRect(ctx, padX, cursorY, bw, badgeH, 7 * scale);
            ctx.fill();
            ctx.fillStyle = secondary;
            ctx.textBaseline = 'middle';
            ctx.fillText(kickerText, padX + Math.round(16 * scale), cursorY + badgeH / 2 + 1, bw - Math.round(32 * scale));
            if (poster.dateLabel && bw + Math.round(80 * scale) < contentW) {
                ctx.fillStyle = 'rgba(255,255,255,0.92)';
                ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
                ctx.fillText(poster.dateLabel.toUpperCase(), padX + bw + Math.round(18 * scale), cursorY + badgeH / 2 + 1, contentW - bw - Math.round(18 * scale));
            }
            cursorY += badgeH + Math.round(18 * scale);
        }
        // Editorial Vertical Gold Bar alongside Headline (aligned to cap-height & baseline)
        if (titleLines.length > 0) {
            if (!textOnlyBody) {
                const barTop = cursorY + Math.round(titleFontSize * 0.13);
                const barH = (titleLines.length - 1) * titleLineH + Math.round(titleFontSize * 0.74);
                ctx.fillStyle = accent;
                drawRoundedRect(ctx, padX, barTop, Math.round(6 * scale), Math.max(Math.round(20 * scale), barH), 3 * scale);
                ctx.fill();
            }
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.45)';
            ctx.shadowBlur = 14 * scale;
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'top';
            ctx.font = `800 ${titleFontSize}px "${font}", sans-serif`;
            for (const line of titleLines) {
                ctx.fillText(line, textX, cursorY);
                cursorY += titleLineH;
            }
            ctx.restore();
        }
        // Lead / Deck paragraph
        if (subLines.length > 0) {
            cursorY += fitted.gap;
            ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
            ctx.textBaseline = 'top';
            ctx.font = `500 ${subFontSize}px "${font}", sans-serif`;
            for (const line of subLines) {
                ctx.fillText(line, textX, cursorY);
                cursorY += subLineH;
            }
        }
        // Watermark
        if (poster.showWatermark && brandKit.watermarkText) {
            ctx.save();
            ctx.globalAlpha = Math.max(0.05, Math.min(0.6, brandKit.watermarkOpacity || 0.18));
            ctx.fillStyle = '#ffffff';
            ctx.font = `700 ${Math.round(18 * scale)}px "${font}", sans-serif`;
            ctx.textBaseline = 'middle';
            const wmW = ctx.measureText(brandKit.watermarkText).width;
            ctx.fillText(brandKit.watermarkText, W - wmW - padX, H - footerAreaH - Math.round(14 * scale));
            ctx.restore();
        }
        // 5. Journalistic Footer Bar with Top Hairline Divider
        if (poster.showFooter) {
            const dividerY = H - Math.round(82 * scale);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.fillRect(padX, dividerY, W - padX * 2, Math.max(1, Math.round(1.5 * scale)));
            drawPemdesMinimalIcons(ctx, padX, H - Math.round(42 * scale), W - padX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, accent, secondary, Boolean(carouselMeta?.showSlideNumber));
        }
        drawCarouselSlideBadge(ctx, scale, font, accent, poster.showFooter ? H - Math.round(42 * scale) : H - Math.round(30 * scale), W - padX, carouselMeta);
        return;
    }
    // 1. Background
    ctx.fillStyle = layout === 'editorial-card' ? brandKit.colors.background : '#0f172a';
    ctx.fillRect(0, 0, W, H);
    // Header & Footer heights
    const headerH = poster.showHeader ? Math.round(128 * scale) : 0;
    const footerH = poster.showFooter ? Math.round(86 * scale) : 0;
    const contentTop = headerH;
    const contentH = H - headerH - footerH;
    // 2. Photo / Main Visual Area by layout
    if (layout === 'full-bleed') {
        if (photoImg) {
            drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
        }
        else {
            const grad = ctx.createLinearGradient(0, 0, W, H);
            grad.addColorStop(0, primary);
            grad.addColorStop(1, secondary);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, W, H);
        }
        // Dark gradient overlay for readability
        const alpha = Math.max(0.25, Math.min(0.95, poster.overlayOpacity));
        const grad = ctx.createLinearGradient(0, H * 0.25, 0, H);
        grad.addColorStop(0, `rgba(15, 23, 42, ${alpha * 0.25})`);
        grad.addColorStop(0.55, `rgba(15, 23, 42, ${alpha * 0.72})`);
        grad.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.96, alpha + 0.12)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
    }
    else if (layout === 'banner-official') {
        // Modern editorial announcement backdrop
        if (photoImg) {
            drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
            const ov = ctx.createLinearGradient(0, contentTop, 0, H);
            ov.addColorStop(0, `rgba(15, 23, 42, ${Math.max(0.28, poster.overlayOpacity * 0.45)})`);
            ov.addColorStop(1, `rgba(15, 23, 42, ${Math.min(0.92, poster.overlayOpacity * 0.9)})`);
            ctx.fillStyle = ov;
            ctx.fillRect(0, 0, W, H);
        }
        else {
            drawJournalisticBackdrop(ctx, W, H, primary, secondary);
            // Soft modern ambient accent glow
            const glow = ctx.createRadialGradient(W * 0.82, contentTop + contentH * 0.2, 10, W * 0.82, contentTop + contentH * 0.2, W * 0.65);
            glow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
            glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
            ctx.fillStyle = glow;
            ctx.fillRect(0, contentTop, W, contentH);
        }
    }
    else if (layout === 'split-frame') {
        ctx.fillStyle = primary;
        ctx.fillRect(0, contentTop, W, contentH);
        const pad = Math.round(48 * scale);
        if (isLandscape) {
            const photoW = Math.round(W * 0.46);
            if (photoImg) {
                ctx.save();
                drawRoundedRect(ctx, pad, contentTop + pad * 0.6, photoW - pad, contentH - pad * 1.2, 24 * scale);
                ctx.clip();
                drawCoverImage(ctx, photoImg, pad, contentTop + pad * 0.6, photoW - pad, contentH - pad * 1.2, photoAdjust);
                ctx.restore();
            }
        }
        else {
            const photoH = Math.round(contentH * 0.54);
            if (photoImg) {
                ctx.save();
                drawRoundedRect(ctx, pad, contentTop + pad * 0.6, W - pad * 2, photoH, 28 * scale);
                ctx.clip();
                drawCoverImage(ctx, photoImg, pad, contentTop + pad * 0.6, W - pad * 2, photoH, photoAdjust);
                ctx.restore();
            }
            else {
                ctx.fillStyle = secondary;
                drawRoundedRect(ctx, pad, contentTop + pad * 0.6, W - pad * 2, photoH, 28 * scale);
                ctx.fill();
            }
        }
    }
    else if (layout === 'editorial-card') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, contentTop, W, contentH);
        const pad = Math.round(52 * scale);
        const photoH = isLandscape ? contentH - pad : Math.round(contentH * 0.48);
        const photoW = isLandscape ? Math.round(W * 0.44) : W - pad * 2;
        if (photoImg) {
            ctx.save();
            drawRoundedRect(ctx, pad, contentTop + pad * 0.5, photoW, photoH, 24 * scale);
            ctx.clip();
            drawCoverImage(ctx, photoImg, pad, contentTop + pad * 0.5, photoW, photoH, photoAdjust);
            ctx.restore();
        }
        else {
            ctx.fillStyle = '#e2e8f0';
            drawRoundedRect(ctx, pad, contentTop + pad * 0.5, photoW, photoH, 24 * scale);
            ctx.fill();
        }
    }
    else {
        // Default: photo-top (clean split between top photo and crisp solid bottom news panel)
        const photoH = isLandscape ? Math.round(contentH * 0.5) : Math.round(contentH * 0.54);
        if (photoImg) {
            drawCoverImage(ctx, photoImg, 0, contentTop, W, photoH, photoAdjust);
        }
        else {
            const grad = ctx.createLinearGradient(0, contentTop, W, contentTop + photoH);
            grad.addColorStop(0, primary);
            grad.addColorStop(1, secondary);
            ctx.fillStyle = grad;
            ctx.fillRect(0, contentTop, W, photoH);
        }
        ctx.fillStyle = secondary;
        ctx.fillRect(0, contentTop + photoH, W, contentH - photoH);
        ctx.fillStyle = accent;
        ctx.fillRect(0, contentTop + photoH, W, Math.round(5 * scale));
    }
    // 3. Header Branding Bar
    if (poster.showHeader) {
        ctx.fillStyle = primary;
        ctx.fillRect(0, 0, W, headerH);
        // Accent bottom border of header
        ctx.fillStyle = accent;
        ctx.fillRect(0, headerH - Math.round(6 * scale), W, Math.round(6 * scale));
        const logoSize = Math.round(62 * scale);
        const padX = Math.round(34 * scale);
        const logoY = Math.round((headerH - logoSize) / 2 - 4 * scale);
        let textStartX = padX;
        if (regencyLogoImg) {
            drawContainLogo(ctx, regencyLogoImg, padX, logoY, logoSize);
        }
        else {
            drawDefaultEmblemLogo(ctx, padX, logoY, logoSize, 'regency', accent);
        }
        textStartX += logoSize + Math.round(12 * scale);
        if (villageLogoImg) {
            drawContainLogo(ctx, villageLogoImg, textStartX, logoY, logoSize);
        }
        else {
            drawDefaultEmblemLogo(ctx, textStartX, logoY, logoSize, 'village', accent);
        }
        textStartX += logoSize + Math.round(18 * scale);
        // Garis vertikal aksen (sama dengan template utama) sejajar dengan tengah logo
        const logoCenterY = logoY + logoSize / 2;
        const ruleW = Math.round(6 * scale);
        const ruleH = Math.round(44 * scale);
        const ruleTop = Math.round(logoCenterY - ruleH / 2);
        drawMastheadRule(ctx, textStartX, ruleTop, ruleH, ruleW, accent);
        textStartX += ruleW + Math.round(14 * scale);
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(26 * scale)}px "${font}", sans-serif`;
        ctx.fillText(brandKit.villageName.toUpperCase(), textStartX, logoCenterY - Math.round(12 * scale));
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `600 ${Math.round(19 * scale)}px "${font}", sans-serif`;
        const subHeader = brandKit.districtName || brandKit.headerText;
        ctx.fillText(subHeader, textStartX, logoCenterY + Math.round(14 * scale));
    }
    // 4. Text Block (Badge, Title, Subtitle, Date)
    const padX = Math.round(54 * scale);
    let textAreaX = padX;
    let textAreaW = W - padX * 2;
    let textAnchorBottom = H - footerH - Math.round(48 * scale);
    let availTextTop = contentTop + Math.round(32 * scale);

    if (layout === 'banner-official') {
        textAreaX = Math.round(88 * scale);
        textAreaW = W - textAreaX - Math.round(76 * scale);
        textAnchorBottom = H - footerH - Math.round(68 * scale);
        availTextTop = contentTop + Math.round(68 * scale);
    } else if (layout === 'editorial-card') {
        if (isLandscape) {
            textAreaX = Math.round(W * 0.49);
            textAreaW = W - textAreaX - padX;
        } else {
            const edPad = Math.round(52 * scale);
            const edPhotoH = Math.round(contentH * 0.48);
            availTextTop = contentTop + Math.round(edPad * 0.5) + edPhotoH + Math.round(24 * scale);
            textAnchorBottom = H - footerH - Math.round(28 * scale);
        }
    } else if (layout === 'photo-top') {
        if (!isLandscape) {
            const ptPhotoH = Math.round(contentH * 0.54);
            availTextTop = contentTop + ptPhotoH + Math.round(24 * scale);
            textAnchorBottom = H - footerH - Math.round(26 * scale);
        }
    }

    const isLightBg = layout === 'editorial-card';
    const titleColor = isLightBg ? brandKit.colors.textDark : '#ffffff';
    const subColor = isLightBg ? '#334155' : 'rgba(241, 245, 249, 0.94)';
    const badgeH = Math.round(44 * scale);
    const badgeReserve = poster.badgeText ? badgeH + Math.round(24 * scale) : 0;
    const availH = Math.max(80, textAnchorBottom - availTextTop - badgeReserve);

    const fitted = fitTextBlockToSpace({
        ctx,
        font,
        titleText: poster.title || 'Judul Konten Desa',
        subText: poster.subtitle || '',
        maxWidth: textAreaW,
        maxHeight: availH,
        baseTitleSize: Math.round((isLandscape ? 48 : 60) * scale),
        baseSubSize: Math.round((isLandscape ? 26 : 31) * scale),
        subLineRatio: 1.35,
    });

    const titleFontSize = fitted.titleSize;
    const subFontSize = fitted.subSize;
    const titleLines = fitted.titleLines;
    const subLines = fitted.subLines;
    const titleLineH = fitted.titleLineH;
    const subLineH = fitted.subLineH;
    const totalBlockH = badgeReserve + fitted.totalH;

    let cursorY = layout === 'banner-official' && !photoImg
        ? Math.max(availTextTop, contentTop + Math.round((contentH - totalBlockH) / 2))
        : Math.max(availTextTop, textAnchorBottom - totalBlockH);
    if (layout === 'banner-official') {
        // Auto-sized modern frosted glass notice card tightly framing the announcement content
        const cardX = Math.round(44 * scale);
        const cardW = W - cardX * 2;
        const padCardY = Math.round(42 * scale);
        const cardTop = Math.max(contentTop + Math.round(24 * scale), cursorY - padCardY);
        const cardH = Math.min(H - footerH - cardTop - Math.round(24 * scale), totalBlockH + padCardY * 2);
        ctx.save();
        ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
        ctx.shadowBlur = Math.round(34 * scale);
        ctx.shadowOffsetY = Math.round(12 * scale);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 24 * scale);
        ctx.fill();
        ctx.restore();

        // Subtle frosted hairline border + modern left accent bar inside card
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = Math.max(1.5, Math.round(2 * scale));
        drawRoundedRect(ctx, cardX, cardTop, cardW, cardH, 24 * scale);
        ctx.stroke();

        const barInset = Math.round(22 * scale);
        const barH = Math.max(Math.round(40 * scale), cardH - barInset * 2);
        drawMastheadRule(ctx, cardX + Math.round(20 * scale), cardTop + barInset, barH, Math.round(6 * scale), accent);
        ctx.restore();
    }
    // Badge + Date
    if (poster.badgeText) {
        ctx.font = `800 ${Math.round(23 * scale)}px "${font}", sans-serif`;
        const badgeW = Math.min(textAreaW, ctx.measureText(poster.badgeText.toUpperCase()).width + Math.round(40 * scale));
        ctx.fillStyle = accent;
        drawRoundedRect(ctx, textAreaX, cursorY, badgeW, badgeH, 10 * scale);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.textBaseline = 'middle';
        ctx.fillText(poster.badgeText.toUpperCase(), textAreaX + Math.round(20 * scale), cursorY + badgeH / 2, badgeW - Math.round(40 * scale));
        if (poster.dateLabel && badgeW + Math.round(90 * scale) < textAreaW) {
            ctx.fillStyle = isLightBg ? '#475569' : 'rgba(255,255,255,0.9)';
            ctx.font = `600 ${Math.round(22 * scale)}px "${font}", sans-serif`;
            ctx.fillText(poster.dateLabel, textAreaX + badgeW + Math.round(20 * scale), cursorY + badgeH / 2, textAreaW - badgeW - Math.round(20 * scale));
        }
        cursorY += badgeH + Math.round(24 * scale);
    }
    // Title
    ctx.fillStyle = titleColor;
    ctx.textBaseline = 'top';
    ctx.font = `800 ${titleFontSize}px "${font}", sans-serif`;
    for (const line of titleLines) {
        ctx.fillText(line, textAreaX, cursorY);
        cursorY += titleLineH;
    }
    if (subLines.length > 0) {
        cursorY += fitted.gap;
        // Subtitle
        ctx.fillStyle = subColor;
        ctx.font = `500 ${subFontSize}px "${font}", sans-serif`;
        for (const line of subLines) {
            ctx.fillText(line, textAreaX, cursorY);
            cursorY += subLineH;
        }
    }
    // 5. Watermark
    if (poster.showWatermark && brandKit.watermarkText) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.05, Math.min(0.6, brandKit.watermarkOpacity || 0.18));
        ctx.fillStyle = isLightBg ? '#0f172a' : '#ffffff';
        ctx.font = `700 ${Math.round(22 * scale)}px "${font}", sans-serif`;
        ctx.textBaseline = 'middle';
        const wmText = brandKit.watermarkText;
        const wmWidth = ctx.measureText(wmText).width;
        const margin = Math.round(32 * scale);
        if (brandKit.watermarkPosition === 'center') {
            ctx.translate(W / 2, H / 2);
            ctx.rotate(-Math.PI / 10);
            ctx.textAlign = 'center';
            ctx.fillText(wmText, 0, 0);
        }
        else if (brandKit.watermarkPosition === 'bottom-left') {
            ctx.fillText(wmText, margin, H - footerH - margin);
        }
        else if (brandKit.watermarkPosition === 'top-right') {
            ctx.fillText(wmText, W - wmWidth - margin, headerH + margin);
        }
        else {
            ctx.fillText(wmText, W - wmWidth - margin, H - footerH - margin);
        }
        ctx.restore();
    }
    // 6. Footer Branding Bar (Seragam untuk semua template master)
    if (poster.showFooter) {
        const footerY = H - footerH;
        ctx.fillStyle = secondary;
        ctx.fillRect(0, footerY, W, footerH);
        const padFooterX = Math.round(44 * scale);
        drawPemdesMinimalIcons(ctx, padFooterX, footerY + footerH / 2, W - padFooterX, scale, brandKit.websiteUrl || 'www.tobadak.desa.id', brandKit.socialHandle || 'Pemdes Tobadak', font, accent, secondary, Boolean(carouselMeta?.showSlideNumber));
    }
    drawCarouselSlideBadge(ctx, scale, font, accent, footerH > 0 ? H - footerH / 2 : H - Math.round(30 * scale), W - Math.round(44 * scale), carouselMeta);
}
