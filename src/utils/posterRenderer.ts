import {
  BrandKit,
  MasterTemplate,
  PLATFORM_PRESETS,
  PosterState,
} from '../types';

const imageCache = new Map<string, HTMLImageElement>();

export function clearImageCache(): void {
  imageCache.clear();
}

export function resolveCorsSafeImageUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('/')) {
    return url;
  }
  return `/api/proxy-image?url=${encodeURIComponent(url)}`;
}

export function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const safeUrl = resolveCorsSafeImageUrl(url);
  if (imageCache.has(safeUrl)) {
    return Promise.resolve(imageCache.get(safeUrl)!);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (imageCache.size >= 30) {
        const oldestKey = imageCache.keys().next().value;
        if (oldestKey) imageCache.delete(oldestKey);
      }
      imageCache.set(safeUrl, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = safeUrl;
  });
}

interface PhotoAdjust {
  offsetX?: number;
  offsetY?: number;
  zoom?: number;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  adjust?: PhotoAdjust
) {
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
  } else {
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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#1b2a78').replace('#', '');
  const full =
    clean.length === 3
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

function drawContainLogo(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  boxSize: number
) {
  const ratio = img.width / img.height;
  let drawW = boxSize;
  let drawH = boxSize;
  let drawX = x;
  let drawY = y;
  if (ratio > 1) {
    drawH = boxSize / ratio;
    drawY = y + (boxSize - drawH) / 2;
  } else {
    drawW = boxSize * ratio;
    drawX = x + (boxSize - drawW) / 2;
  }
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function drawDefaultEmblemLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  variant: 'regency' | 'village',
  accentColor: string
) {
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

function drawJournalisticBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  primary: string,
  secondary: string
) {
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

function drawPemdesMinimalIcons(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxRightX: number,
  scale: number,
  websiteUrl: string,
  socialHandle: string,
  font: string,
  accent: string,
  iconBgTextColor = '#0f1847',
  hideRubric = false
) {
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
export function drawMastheadRule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  width: number,
  color: string
) {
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

export interface CarouselRenderMeta {
  current: number;
  total: number;
  showSlideNumber: boolean;
}

function drawCarouselSlideBadge(
  ctx: CanvasRenderingContext2D,
  scale: number,
  font: string,
  accent: string,
  centerY: number,
  rightX: number,
  meta?: CarouselRenderMeta
) {
  if (!meta || !meta.showSlideNumber || meta.total <= 1) return;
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

export async function renderPosterToCanvas(
  canvas: HTMLCanvasElement,
  poster: PosterState,
  brandKit: BrandKit,
  template?: MasterTemplate,
  carouselMeta?: CarouselRenderMeta
): Promise<void> {
  const preset = PLATFORM_PRESETS[poster.platform] || PLATFORM_PRESETS.ig_feed;
  const W = preset.width;
  const H = preset.height;

  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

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

  const photoAdjust: PhotoAdjust = {
    offsetX: poster.photoOffsetX ?? 0,
    offsetY: poster.photoOffsetY ?? 0,
    zoom: poster.photoZoom ?? 1,
  };

  const isCarouselBodySlide = Boolean(
    carouselMeta && carouselMeta.total > 1 && carouselMeta.current > 1
  );

  // ============================================================================
  // SPECIAL LAYOUT: PEMDES OVERLAY (Top Journalistic Newsroom + Desa Tobadak Style)
  // ============================================================================
  if (layout === 'pemdes-overlay') {
    if (photoImg) {
      drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
    } else {
      drawJournalisticBackdrop(ctx, W, H, primary, secondary);
    }

    const rgb = hexToRgb(primary);
    const secRgb = hexToRgb(secondary);
    const alpha = Math.max(0.35, Math.min(0.95, poster.overlayOpacity));

    if (isCarouselBodySlide) {
      // Full-frame dark editorial overlay for crisp body-text readability on Slide 2+
      const fullOverlayAlpha = Math.min(0.9, Math.max(0.72, alpha));
      const fullGrad = ctx.createLinearGradient(0, 0, 0, H);
      fullGrad.addColorStop(0, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${fullOverlayAlpha})`);
      fullGrad.addColorStop(0.5, `rgba(15, 23, 42, ${Math.min(0.92, fullOverlayAlpha + 0.04)})`);
      fullGrad.addColorStop(1, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${Math.min(0.96, fullOverlayAlpha + 0.08)})`);
      ctx.fillStyle = fullGrad;
      ctx.fillRect(0, 0, W, H);
    } else {
      // 1. Smooth atmospheric top gradient (frames masthead & logos)
      const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.44);
      topGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(0.95, alpha + 0.14)})`);
      topGrad.addColorStop(0.48, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha * 0.55})`);
      topGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, W, H * 0.44);

      // 2. Editorial lower-third gradient (anchors journalistic headline cleanly at bottom)
      const botGrad = ctx.createLinearGradient(0, H * 0.38, 0, H);
      botGrad.addColorStop(0, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0)`);
      botGrad.addColorStop(0.38, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${alpha * 0.65})`);
      botGrad.addColorStop(0.72, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, ${Math.min(0.94, alpha + 0.14)})`);
      botGrad.addColorStop(1, `rgba(${secRgb.r}, ${secRgb.g}, ${secRgb.b}, 0.98)`);
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H * 0.38, W, H * 0.62);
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
      } else {
        drawDefaultEmblemLogo(ctx, lx, logoTopY, logoSize, 'regency', accent);
      }
      lx += logoSize + Math.round(12 * scale);

      if (villageLogoImg) {
        drawContainLogo(ctx, villageLogoImg, lx, logoTopY, logoSize);
      } else {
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
      drawMastheadRule(
        ctx,
        barX,
        mastheadTop + Math.round(2 * scale),
        Math.round(45 * scale),
        ruleW,
        accent
      );

      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${line1FontSize}px "${font}", sans-serif`;
      ctx.fillText(line1, textX, mastheadTop);

      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${line2FontSize}px "${font}", sans-serif`;
      ctx.fillText(line2, textX, mastheadTop + Math.round(28 * scale));
    }

    // 4. Journalistic News Block (Cover on Slide 1, Editorial Body on Slide 2+)
    const footerAreaH = poster.showFooter ? Math.round(104 * scale) : Math.round(44 * scale);
    const ruleGap = isCarouselBodySlide ? 0 : Math.round(26 * scale);
    const textX = padX + ruleGap;
    const contentW = W - padX * 2 - ruleGap;

    const titleFontSize = Math.round((isLandscape ? 48 : isCarouselBodySlide ? 58 : 62) * scale);
    const subFontSize = Math.round((isLandscape ? 25 : isCarouselBodySlide ? 34 : 31) * scale);

    ctx.font = `800 ${titleFontSize}px "${font}", sans-serif`;
    const titleLines = wrapText(ctx, poster.title || 'Informasi Resmi Pemerintah Desa Tobadak', contentW).slice(0, 4);

    ctx.font = `500 ${subFontSize}px "${font}", sans-serif`;
    const subLines = wrapText(ctx, poster.subtitle || '', contentW).slice(0, isCarouselBodySlide ? 7 : 3);

    const titleLineH = Math.round(titleFontSize * 1.16);
    const subLineH = Math.round(subFontSize * 1.42);
    const badgeH = Math.round(44 * scale);

    const headlineH = titleLines.length * titleLineH;
    const deckH = subLines.length > 0 ? Math.round(24 * scale) + subLines.length * subLineH : 0;
    const totalNewsBlockH = badgeH + Math.round(22 * scale) + headlineH + deckH;

    let cursorY = isCarouselBodySlide
      ? Math.max(
          Math.round(180 * scale),
          Math.round((H - footerAreaH - totalNewsBlockH) * 0.56)
        )
      : H - footerAreaH - totalNewsBlockH - Math.round(28 * scale);
    if (cursorY < Math.round(145 * scale)) cursorY = Math.round(145 * scale);

    if (isCarouselBodySlide && carouselMeta && !carouselMeta.showSlideNumber) {
      // Accent label + short underline bar (slide counter itself lives in bottom-right corner)
      const curStr = String(carouselMeta.current).padStart(2, '0');
      const slideLabel = (poster.badgeText || `SLIDE ${curStr}`).toUpperCase();
      ctx.fillStyle = accent;
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(24 * scale)}px "${font}", sans-serif`;
      ctx.fillText(slideLabel, padX, cursorY);

      cursorY += Math.round(34 * scale);
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, padX, cursorY, Math.round(64 * scale), Math.round(5 * scale), 3 * scale);
      ctx.fill();
      cursorY += Math.round(26 * scale);
    } else if (!isCarouselBodySlide) {
      // Kicker Pill + Journalistic Dateline (e.g., [INFO DESA]  DESA TOBADAK • 22 Nov 2026)
      const kickerText = (poster.badgeText || 'KABAR TOBADAK').toUpperCase();
      ctx.font = `800 ${Math.round(21 * scale)}px "${font}", sans-serif`;
      const bw = ctx.measureText(kickerText).width + Math.round(32 * scale);
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, padX, cursorY, bw, badgeH, 7 * scale);
      ctx.fill();

      ctx.fillStyle = secondary;
      ctx.textBaseline = 'middle';
      ctx.fillText(kickerText, padX + Math.round(16 * scale), cursorY + badgeH / 2 + 1);

      const dateline = poster.dateLabel
        ? `DESA TOBADAK  •  ${poster.dateLabel.toUpperCase()}`
        : 'DESA TOBADAK';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `700 ${Math.round(19 * scale)}px "${font}", sans-serif`;
      ctx.fillText(dateline, padX + bw + Math.round(18 * scale), cursorY + badgeH / 2 + 1);

      cursorY += badgeH + Math.round(18 * scale);
    }

    // Editorial Vertical Gold Bar alongside Headline (on Cover Slide 1)
    if (titleLines.length > 0) {
      if (!isCarouselBodySlide) {
        ctx.fillStyle = accent;
        drawRoundedRect(
          ctx,
          padX,
          cursorY + Math.round(4 * scale),
          Math.round(6 * scale),
          headlineH - Math.round(10 * scale),
          3 * scale
        );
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
      cursorY += Math.round(14 * scale);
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

      drawPemdesMinimalIcons(
        ctx,
        padX,
        H - Math.round(42 * scale),
        W - padX,
        scale,
        brandKit.websiteUrl || 'www.tobadak.desa.id',
        brandKit.socialHandle || 'Pemdes Tobadak',
        font,
        accent,
        secondary,
        Boolean(carouselMeta?.showSlideNumber)
      );
    }
    drawCarouselSlideBadge(
      ctx,
      scale,
      font,
      accent,
      poster.showFooter ? H - Math.round(42 * scale) : H - Math.round(30 * scale),
      W - padX,
      carouselMeta
    );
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
  if (layout === 'full-bleed' || layout === 'banner-official') {
    if (photoImg) {
      drawCoverImage(ctx, photoImg, 0, 0, W, H, photoAdjust);
    } else {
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
  } else if (layout === 'split-frame') {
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
    } else {
      const photoH = Math.round(contentH * 0.54);
      if (photoImg) {
        ctx.save();
        drawRoundedRect(ctx, pad, contentTop + pad * 0.6, W - pad * 2, photoH, 28 * scale);
        ctx.clip();
        drawCoverImage(ctx, photoImg, pad, contentTop + pad * 0.6, W - pad * 2, photoH, photoAdjust);
        ctx.restore();
      } else {
        ctx.fillStyle = secondary;
        drawRoundedRect(ctx, pad, contentTop + pad * 0.6, W - pad * 2, photoH, 28 * scale);
        ctx.fill();
      }
    }
  } else if (layout === 'editorial-card') {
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
    } else {
      ctx.fillStyle = '#e2e8f0';
      drawRoundedRect(ctx, pad, contentTop + pad * 0.5, photoW, photoH, 24 * scale);
      ctx.fill();
    }
  } else {
    // Default: photo-top
    const photoH = isLandscape ? contentH : Math.round(contentH * 0.6);
    if (photoImg) {
      drawCoverImage(ctx, photoImg, 0, contentTop, W, photoH, photoAdjust);
    } else {
      const grad = ctx.createLinearGradient(0, contentTop, W, contentTop + photoH);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, secondary);
      ctx.fillStyle = grad;
      ctx.fillRect(0, contentTop, W, photoH);
    }

    const grad = ctx.createLinearGradient(0, contentTop + photoH * 0.45, 0, contentTop + contentH);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(0.55, `rgba(15, 23, 42, ${poster.overlayOpacity})`);
    grad.addColorStop(1, secondary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, contentTop, W, contentH);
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
    } else {
      drawDefaultEmblemLogo(ctx, padX, logoY, logoSize, 'regency', accent);
    }
    textStartX += logoSize + Math.round(12 * scale);

    if (villageLogoImg) {
      drawContainLogo(ctx, villageLogoImg, textStartX, logoY, logoSize);
    } else {
      drawDefaultEmblemLogo(ctx, textStartX, logoY, logoSize, 'village', accent);
    }
    textStartX += logoSize + Math.round(18 * scale);

    // Garis vertikal aksen (sama dengan template utama) sejajar dengan tengah logo
    const logoCenterY = logoY + logoSize / 2;
    const ruleW = Math.round(6 * scale);
    const ruleH = Math.round(44 * scale);
    const ruleTop = Math.round(logoCenterY - ruleH / 2);
    drawMastheadRule(
      ctx,
      textStartX,
      ruleTop,
      ruleH,
      ruleW,
      accent
    );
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

  if ((layout === 'editorial-card' || layout === 'split-frame') && isLandscape) {
    textAreaX = Math.round(W * 0.49);
    textAreaW = W - textAreaX - padX;
  }

  const isLightBg = layout === 'editorial-card';
  const titleColor = isLightBg ? brandKit.colors.textDark : '#ffffff';
  const subColor = isLightBg ? '#334155' : 'rgba(241, 245, 249, 0.94)';

  const titleFontSize = Math.round((isLandscape ? 48 : 60) * scale);
  const subFontSize = Math.round((isLandscape ? 26 : 31) * scale);

  ctx.font = `800 ${titleFontSize}px "${font}", sans-serif`;
  const titleLines = wrapText(ctx, poster.title || 'Judul Konten Desa', textAreaW).slice(0, 4);

  ctx.font = `500 ${subFontSize}px "${font}", sans-serif`;
  const subLines = wrapText(ctx, poster.subtitle || '', textAreaW).slice(0, isCarouselBodySlide ? 6 : 3);

  const titleLineH = Math.round(titleFontSize * 1.18);
  const subLineH = Math.round(subFontSize * 1.35);
  const badgeH = Math.round(44 * scale);
  const totalBlockH =
    badgeH +
    Math.round(22 * scale) +
    titleLines.length * titleLineH +
    Math.round(16 * scale) +
    subLines.length * subLineH;

  let cursorY = textAnchorBottom - totalBlockH;
  if (cursorY < contentTop + Math.round(32 * scale)) {
    cursorY = contentTop + Math.round(32 * scale);
  }

  // Badge + Date
  if (poster.badgeText) {
    ctx.font = `800 ${Math.round(23 * scale)}px "${font}", sans-serif`;
    const badgeW = ctx.measureText(poster.badgeText.toUpperCase()).width + Math.round(40 * scale);
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, textAreaX, cursorY, badgeW, badgeH, 10 * scale);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      poster.badgeText.toUpperCase(),
      textAreaX + Math.round(20 * scale),
      cursorY + badgeH / 2
    );

    if (poster.dateLabel) {
      ctx.fillStyle = isLightBg ? '#475569' : 'rgba(255,255,255,0.9)';
      ctx.font = `600 ${Math.round(22 * scale)}px "${font}", sans-serif`;
      ctx.fillText(
        poster.dateLabel,
        textAreaX + badgeW + Math.round(20 * scale),
        cursorY + badgeH / 2
      );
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

  cursorY += Math.round(14 * scale);

  // Subtitle
  ctx.fillStyle = subColor;
  ctx.font = `500 ${subFontSize}px "${font}", sans-serif`;
  for (const line of subLines) {
    ctx.fillText(line, textAreaX, cursorY);
    cursorY += subLineH;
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
    } else if (brandKit.watermarkPosition === 'bottom-left') {
      ctx.fillText(wmText, margin, H - footerH - margin);
    } else if (brandKit.watermarkPosition === 'top-right') {
      ctx.fillText(wmText, W - wmWidth - margin, headerH + margin);
    } else {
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
    drawPemdesMinimalIcons(
      ctx,
      padFooterX,
      footerY + footerH / 2,
      W - padFooterX,
      scale,
      brandKit.websiteUrl || 'www.tobadak.desa.id',
      brandKit.socialHandle || 'Pemdes Tobadak',
      font,
      accent,
      secondary,
      Boolean(carouselMeta?.showSlideNumber)
    );
  }

  drawCarouselSlideBadge(
    ctx,
    scale,
    font,
    accent,
    footerH > 0 ? H - footerH / 2 : H - Math.round(30 * scale),
    W - Math.round(44 * scale),
    carouselMeta
  );
}
