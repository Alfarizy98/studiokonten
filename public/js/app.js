import {
  COMMEMORATIVE_PRESETS,
  DEFAULT_TEMPLATES_FALLBACK,
  FONT_OPTIONS,
  INITIAL_BRAND_KIT,
  INITIAL_SETTINGS,
  PLATFORM_PRESETS,
  SAMPLE_VILLAGE_ARTICLES,
} from './constants.js';
import {
  authFetch,
  clearAuthToken,
  safeParseJson,
  saveAuthToken,
  verifySessionUser,
} from './auth.js';
import {
  clearImageCache,
  renderPosterToCanvas,
  resolveCorsSafeImageUrl,
} from './posterRenderer.js';
import { exportReelsToMp4 } from './reelsExporter.js';
import {
  buildCaptionTxt,
  canvasToBlob,
  downloadBlob,
  downloadCarouselZip,
  downloadZipPackage,
} from './downloadPackage.js';
import { escapeHtml, renderBrandKitModal, renderSettingsModal } from './modals.js';

function getOrCreateSessionId() {
  const existing = sessionStorage.getItem('studio_session_id');
  if (existing) return existing;
  const id = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  sessionStorage.setItem('studio_session_id', id);
  return id;
}

function todayFormatted() {
  return new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function createInitialPoster(brandKit, settings) {
  return {
    platform: settings.defaultPlatform || 'ig_feed',
    templateId: brandKit.defaultTemplateId || 'pemdes-editorial',
    badgeText: 'INFO DESA',
    title: 'Informasi & Layanan Terbaru Desa Tobadak',
    subtitle: 'Ambil artikel terbaru dari tobadak.desa.id atau tulis materi manual untuk mulai membuat konten.',
    dateLabel: todayFormatted(),
    photoUrl: '',
    photoOffsetX: 0,
    photoOffsetY: 0,
    photoZoom: 1,
    fontFamily: brandKit.fontFamily || 'Open Sans',
    primaryColor: brandKit.colors.primary,
    accentColor: brandKit.colors.accent,
    overlayOpacity: 0.78,
    showHeader: true,
    showFooter: true,
    showWatermark: false,
  };
}

function createInitialCarousel(brandKit) {
  const tplId = brandKit.defaultTemplateId || 'pemdes-editorial';
  const dateLabel = todayFormatted();
  return {
    activeIndex: 0,
    showSlideNumber: true,
    slides: [
      {
        id: 'carousel-init-1',
        templateId: tplId,
        badgeText: 'INFO DESA',
        title: 'Informasi & Layanan Terbaru Desa Tobadak',
        subtitle: 'Geser untuk melihat poin-poin penting informasi resmi desa →',
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      },
      {
        id: 'carousel-init-2',
        templateId: tplId,
        badgeText: 'SLIDE 02',
        title: 'Ringkasan Informasi untuk Warga',
        subtitle: 'Isi poin informasi penting, jadwal kegiatan, atau detail layanan publik desa di slide ini.',
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      },
      {
        id: 'carousel-init-3',
        templateId: tplId,
        badgeText: 'PENUTUP',
        title: 'Bagikan & Ikuti Info Resmi Desa',
        subtitle: 'Simpan dan bagikan postingan ini agar warga sekitar ikut mengetahui.',
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      },
    ],
  };
}

function createInitialReels() {
  return {
    templateStyle: 'berita-cepat',
    showIntro: true,
    showOutro: true,
    introHook: 'Warga Desa Tobadak, simak informasi terbaru hari ini!',
    outroCta: 'Ikuti terus informasi resmi Pemdes Tobadak!',
    slides: [
      {
        id: 'init-1',
        mediaUrl: '',
        mediaType: 'image',
        headline: 'Update Informasi Desa Tobadak',
        subtitle: 'Transparan, cepat, dan terpercaya untuk seluruh warga.',
        durationSec: 4,
      },
    ],
  };
}

const isHolidayTemplate = (tpl) =>
  tpl &&
  (tpl.category === 'Ucapan' ||
    tpl.layout === 'natal-elegan' ||
    tpl.layout === 'natal-hangat' ||
    tpl.layout === 'tahun-baru');

const state = {
  authChecking: true,
  authUser: null,
  authMode: 'login',
  authError: '',
  authBusy: false,

  sessionId: getOrCreateSessionId(),
  step: 'source', // 'source' | 'design' | 'export'
  contentGoal: 'paket', // 'poster' | 'carousel' | 'reels' | 'paket'
  designMode: 'single', // 'single' | 'carousel' | 'reels'
  templateDir: 'master', // 'master' | 'ucapan'

  brandKit: structuredClone(INITIAL_BRAND_KIT),
  settings: structuredClone(INITIAL_SETTINGS),
  templates: structuredClone(DEFAULT_TEMPLATES_FALLBACK),
  openModal: null, // null | 'brand' | 'settings'
  pendingBrandLogos: { regencyLogo: '', villageLogo: '' },

  // Step 1 state
  sourceTab: 'crawl', // 'crawl' | 'manual' | 'ucapan'
  crawling: false,
  crawlMethod: '',
  crawlError: '',
  crawledArticles: [],
  selectedArticle: null,
  manualTitle: '',
  manualDate: new Date().toISOString().slice(0, 10),
  manualContent: '',
  manualPhoto: '',
  leaderName: 'Kepala Desa Tobadak',
  tone: 'informatif-ramah',
  generating: false,
  genError: '',
  aiContent: null,
  copiedKey: null,

  // Step 2 & 3 state
  poster: createInitialPoster(INITIAL_BRAND_KIT, INITIAL_SETTINGS),
  carousel: createInitialCarousel(INITIAL_BRAND_KIT),
  reels: createInitialReels(),
  reelsPreviewIdx: 0,
  reelsPlaying: false,
  reelsExporting: false,
  reelsProgress: 0,
  reelsStatus: '',
  reelsBlob: null,
  reelsExt: 'mp4',
  exportBusy: null,

  sessionExpiresAt: Date.now() + 60 * 60 * 1000,
  minutesLeft: 60,
};

let reelsPlayTimer = null;
const offscreenCanvas = document.createElement('canvas');

function getSafeSlideIdx() {
  return Math.max(0, Math.min(state.carousel.activeIndex, Math.max(0, state.carousel.slides.length - 1)));
}

function getDisplayPoster() {
  if (state.designMode === 'carousel') {
    const slide = state.carousel.slides[getSafeSlideIdx()];
    if (slide) {
      return {
        ...state.poster,
        templateId: slide.templateId || state.poster.templateId,
        badgeText: slide.badgeText,
        title: slide.title,
        subtitle: slide.subtitle,
        dateLabel: slide.dateLabel,
        photoUrl: slide.photoUrl,
        photoOffsetX: slide.photoOffsetX ?? 0,
        photoOffsetY: slide.photoOffsetY ?? 0,
        photoZoom: slide.photoZoom ?? 1,
      };
    }
  }
  return state.poster;
}

function getCurrentTemplate() {
  const dp = getDisplayPoster();
  return state.templates.find((t) => t.id === dp.templateId) || state.templates[0];
}

function updateDesignContent(patch) {
  if (state.designMode === 'carousel') {
    const globalKeys = [
      'platform',
      'fontFamily',
      'primaryColor',
      'accentColor',
      'overlayOpacity',
      'showHeader',
      'showFooter',
      'showWatermark',
    ];
    for (const k of globalKeys) {
      if (k in patch) state.poster[k] = patch[k];
    }
    const idx = getSafeSlideIdx();
    const slide = state.carousel.slides[idx];
    if (slide) {
      const slideKeys = [
        'templateId',
        'badgeText',
        'title',
        'subtitle',
        'dateLabel',
        'photoUrl',
        'photoOffsetX',
        'photoOffsetY',
        'photoZoom',
      ];
      for (const k of slideKeys) {
        if (k in patch) slide[k] = patch[k];
      }
    }
  } else {
    Object.assign(state.poster, patch);
  }
}

async function drawDesignCanvas(targetCanvas = null) {
  const canvas = targetCanvas || document.getElementById('design-canvas') || offscreenCanvas;
  if (!canvas) return;
  const dp = getDisplayPoster();
  const tpl = getCurrentTemplate();
  const meta =
    state.designMode === 'carousel'
      ? {
          current: getSafeSlideIdx() + 1,
          total: state.carousel.slides.length,
          showSlideNumber: state.carousel.showSlideNumber,
        }
      : undefined;
  await renderPosterToCanvas(canvas, dp, state.brandKit, tpl, meta);
  if (canvas !== offscreenCanvas) {
    await renderPosterToCanvas(offscreenCanvas, dp, state.brandKit, tpl, meta);
  }
}

function stopReelsPlayer() {
  if (reelsPlayTimer) {
    clearTimeout(reelsPlayTimer);
    reelsPlayTimer = null;
  }
}

function scheduleReelsTick() {
  stopReelsPlayer();
  if (!state.reelsPlaying || state.reels.slides.length === 0) return;
  const slide = state.reels.slides[state.reelsPreviewIdx] || state.reels.slides[0];
  const ms = Math.max(1500, (slide?.durationSec || 4) * 1000);
  reelsPlayTimer = setTimeout(() => {
    state.reelsPreviewIdx = (state.reelsPreviewIdx + 1) % state.reels.slides.length;
    render();
    scheduleReelsTick();
  }, ms);
}

async function loadPermanentConfig() {
  const fetchOrNull = async (url) => {
    try {
      const res = await authFetch(url);
      if (!res.ok) return null;
      const parsed = await safeParseJson(res);
      return parsed.ok ? parsed.data : null;
    } catch {
      return null;
    }
  };
  const [bk, st, tpls] = await Promise.all([
    fetchOrNull('/api/permanent/brand-kit'),
    fetchOrNull('/api/permanent/settings'),
    fetchOrNull('/api/permanent/templates'),
  ]);
  if (bk?.villageName) {
    state.brandKit = bk;
    state.poster.fontFamily = bk.fontFamily || state.poster.fontFamily;
    state.poster.primaryColor = bk.colors?.primary || state.poster.primaryColor;
    state.poster.accentColor = bk.colors?.accent || state.poster.accentColor;
    state.poster.templateId = bk.defaultTemplateId || state.poster.templateId;
  }
  if (st?.operatorName) {
    state.settings = st;
    state.poster.platform = st.defaultPlatform || state.poster.platform;
    state.sessionExpiresAt = Date.now() + (st.sessionTtlMinutes || 60) * 60 * 1000;
    state.minutesLeft = st.sessionTtlMinutes || 60;
  }
  if (Array.isArray(tpls) && tpls.length > 0) {
    state.templates = tpls;
  }
  render();
}

function clearSession(auto = false) {
  authFetch(`/api/session/${encodeURIComponent(state.sessionId)}`, { method: 'DELETE' }).catch(() => {});
  state.reels.slides.forEach((s) => {
    if (s.mediaUrl && s.mediaUrl.startsWith('blob:')) URL.revokeObjectURL(s.mediaUrl);
  });
  clearImageCache();
  stopReelsPlayer();
  sessionStorage.removeItem('studio_session_id');
  state.sessionId = getOrCreateSessionId();
  state.crawledArticles = [];
  state.selectedArticle = null;
  state.aiContent = null;
  state.manualTitle = '';
  state.manualContent = '';
  state.manualPhoto = '';
  state.poster = createInitialPoster(state.brandKit, state.settings);
  state.designMode = 'single';
  state.carousel = createInitialCarousel(state.brandKit);
  state.reels = createInitialReels();
  state.reelsBlob = null;
  state.reelsPlaying = false;
  state.sessionExpiresAt = Date.now() + (state.settings.sessionTtlMinutes || 60) * 60 * 1000;
  state.minutesLeft = state.settings.sessionTtlMinutes || 60;
  state.step = 'source';
  render();
  if (auto) {
    alert('Batas waktu sesi sementara berakhir. Semua data sementara telah dibersihkan.');
  }
}

// ============================================================================
// VIEW TEMPLATES
// ============================================================================
function renderLoginView() {
  return `
    <div class="login-page">
      <div class="login-card">
        <div class="brand-row" style="margin-bottom:18px">
          <div class="brand-badge">★</div>
          <div>
            <h1 style="margin:0;font-size:18px;font-weight:800;color:var(--navy)">Studio Konten Desa Tobadak</h1>
            <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Masuk untuk mulai produksi konten media sosial desa</p>
          </div>
        </div>

        <div class="tab-group" style="width:100%;margin-bottom:16px">
          <button type="button" class="tab-btn ${state.authMode === 'login' ? 'active' : ''}" style="flex:1" data-action="auth-mode" data-mode="login">Masuk</button>
          <button type="button" class="tab-btn ${state.authMode === 'register' ? 'active' : ''}" style="flex:1" data-action="auth-mode" data-mode="register">Daftar Operator</button>
        </div>

        ${state.authError ? `<div class="error-banner" style="margin-bottom:12px">${escapeHtml(state.authError)}</div>` : ''}

        <form id="auth-form" class="stack-sm">
          ${
            state.authMode === 'register'
              ? `
            <div class="field">
              <label>Nama Lengkap</label>
              <input class="input" name="name" placeholder="Nama operator desa" required />
            </div>
            <div class="field">
              <label>Username</label>
              <input class="input" name="username" placeholder="operator_tobadak" required />
            </div>
            <div class="field">
              <label>Email</label>
              <input class="input" type="email" name="email" placeholder="admin@tobadak.desa.id" required />
            </div>
          `
              : `
            <div class="field">
              <label>Username atau Email</label>
              <input class="input" name="identifier" placeholder="admin atau email" required />
            </div>
          `
          }
          <div class="field">
            <label>Password</label>
            <input class="input" type="password" name="password" placeholder="••••••••" required />
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;padding:10px" ${state.authBusy ? 'disabled' : ''}>
            ${state.authBusy ? 'Memproses...' : state.authMode === 'login' ? 'Masuk ke Studio' : 'Daftar & Masuk'}
          </button>
        </form>
      </div>
    </div>
  `;
}

function renderStep1Source() {
  const rawWebsite = state.brandKit.websiteUrl || 'www.tobadak.desa.id';
  const targetCrawlUrl = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;

  const goals = [
    { id: 'poster', title: 'Single Konten / Feed', desc: '1 desain PNG/JPG + Caption IG & FB' },
    { id: 'carousel', title: 'Konten Carousel', desc: 'Multi-slide (2–10 gambar) untuk IG & FB' },
    { id: 'reels', title: 'Video Reels', desc: 'Slideshow MP4 vertikal + Intro/Outro' },
    { id: 'paket', title: 'Paket Lengkap', desc: 'Konten + Reels + Caption dalam 1 ZIP' },
  ];

  const aiFields = state.aiContent
    ? [
        { key: 'posterTitle', label: 'Judul Konten', rows: 2 },
        { key: 'posterSubtitle', label: 'Subjudul', rows: 2 },
        { key: 'newsSummary', label: 'Ringkasan Berita', rows: 3 },
        { key: 'captionInstagram', label: 'Caption Instagram', rows: 5 },
        { key: 'captionFacebook', label: 'Caption Facebook', rows: 5 },
        { key: 'photoCaption', label: 'Keterangan Foto', rows: 2 },
        { key: 'hashtags', label: 'Hashtag', rows: 2 },
      ]
    : [];

  return `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <span class="eyebrow">Langkah 1</span>
            <h2 class="card-title">Pilih Jenis Konten</h2>
          </div>
          <span style="font-size:11px;color:var(--muted)">Sesi Sementara • Tidak Disimpan ke DB</span>
        </div>
        <div class="grid-4">
          ${goals
            .map(
              (g) => `
            <button type="button" class="option-card ${state.contentGoal === g.id ? 'active' : ''}" data-action="set-goal" data-goal="${g.id}">
              <div class="option-title">${g.title}</div>
              <div class="option-desc">${g.desc}</div>
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="grid-2">
        <div class="card stack-sm">
          <div class="card-header">
            <div>
              <span class="eyebrow">Langkah 2</span>
              <h2 class="card-title">Sumber Konten</h2>
            </div>
            <div class="tab-group">
              <button type="button" class="tab-btn ${state.sourceTab === 'crawl' ? 'active' : ''}" data-action="source-tab" data-tab="crawl">Radar Berita</button>
              <button type="button" class="tab-btn ${state.sourceTab === 'manual' ? 'active' : ''}" data-action="source-tab" data-tab="manual">Input Manual</button>
              <button type="button" class="tab-btn ${state.sourceTab === 'ucapan' ? 'active' : ''}" data-action="source-tab" data-tab="ucapan">Ucapan / Hari Besar</button>
            </div>
          </div>

          ${
            state.sourceTab === 'crawl'
              ? `
            <div class="sub-box row-between">
              <div>
                <div style="font-size:11px;color:var(--muted)">Sumber Website Desa Otomatis</div>
                <div style="font-size:13px;font-weight:800;color:var(--navy)">${escapeHtml(targetCrawlUrl.replace(/^https?:\/\//, ''))}</div>
              </div>
              <button type="button" class="btn btn-primary" data-action="run-radar" ${state.crawling ? 'disabled' : ''}>
                ${state.crawling ? 'Menjalankan Radar...' : 'Jalankan Radar'}
              </button>
            </div>

            <div class="row-between" style="font-size:11px;color:var(--muted)">
              <span>Mendukung WordPress REST API, RSS Feed, &amp; HTML Artikel.</span>
              <button type="button" class="btn btn-outline btn-sm" data-action="load-sample">Muat Contoh Artikel</button>
            </div>

            ${state.crawlError ? `<div class="error-banner">${escapeHtml(state.crawlError)}</div>` : ''}
            ${state.crawlMethod ? `<div style="font-size:11px;color:var(--success);font-weight:700">Sumber: ${escapeHtml(state.crawlMethod)} (${state.crawledArticles.length} artikel)</div>` : ''}

            <div class="article-list">
              ${state.crawledArticles
                .map(
                  (art) => `
                <button type="button" class="option-card ${state.selectedArticle?.id === art.id ? 'active' : ''}" data-action="pick-article" data-id="${escapeHtml(art.id)}">
                  <div class="option-title">${escapeHtml(art.title)}</div>
                  <div class="option-desc">${escapeHtml(art.date || '')} • ${escapeHtml((art.excerpt || '').slice(0, 110))}</div>
                </button>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }

          ${
            state.sourceTab === 'ucapan'
              ? `
            <div class="stack-sm">
              <div class="row">
                ${COMMEMORATIVE_PRESETS.map(
                  (p, i) => `
                  <button type="button" class="btn btn-outline btn-sm" data-action="pick-preset" data-idx="${i}">${escapeHtml(p.label)}</button>
                `
                ).join('')}
              </div>
              <div class="field">
                <label>Nama Tokoh / Pengucap</label>
                <input class="input" id="src-leader" value="${escapeHtml(state.leaderName)}" />
              </div>
            </div>
          `
              : ''
          }

          <div class="field">
            <label>${state.sourceTab === 'ucapan' ? 'Nama Peringatan / Hari Besar' : 'Judul Materi / Berita'}</label>
            <input class="input" id="src-title" value="${escapeHtml(state.manualTitle)}" placeholder="Tulis judul berita atau ucapan..." />
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Tanggal</label>
              <input type="date" class="input" id="src-date" value="${escapeHtml(state.manualDate)}" />
            </div>
            <div class="field">
              <label>Gaya Bahasa AI</label>
              <select class="select" id="src-tone">
                <option value="informatif-ramah" ${state.tone === 'informatif-ramah' ? 'selected' : ''}>Informatif &amp; Ramah</option>
                <option value="resmi-formal" ${state.tone === 'resmi-formal' ? 'selected' : ''}>Resmi Pemerintah</option>
                <option value="ucapan-hangat" ${state.tone === 'ucapan-hangat' ? 'selected' : ''}>Ucapan &amp; Apresiasi</option>
                <option value="antusias-promosi" ${state.tone === 'antusias-promosi' ? 'selected' : ''}>Promosi UMKM / Wisata</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label>${state.sourceTab === 'ucapan' ? 'Pesan / Doa Ucapan' : 'Isi Materi / Ringkasan'}</label>
            <textarea class="textarea" rows="4" id="src-content" placeholder="Tulis materi kegiatan atau pilih dari Radar Berita...">${escapeHtml(state.manualContent)}</textarea>
          </div>

          <div class="row-between">
            <label class="btn btn-outline">
              ${state.manualPhoto ? 'Ganti Foto Utama' : 'Upload Foto (Sementara)'}
              <input type="file" accept="image/*" id="src-photo" class="hidden" />
            </label>
            <button type="button" class="btn btn-primary" data-action="generate-ai" ${state.generating ? 'disabled' : ''}>
              ${state.generating ? 'Menghasilkan...' : '✨ Generate AI'}
            </button>
          </div>

          ${state.genError ? `<div class="error-banner">${escapeHtml(state.genError)}</div>` : ''}
        </div>

        <div class="card stack-sm">
          <div class="card-header">
            <div>
              <span class="eyebrow">AI Content Writer</span>
              <h2 class="card-title">Hasil Generate Naskah &amp; Caption</h2>
            </div>
            ${state.aiContent?.provider ? `<span class="btn btn-outline btn-sm">${escapeHtml(state.aiContent.provider)}</span>` : ''}
          </div>

          ${
            !state.aiContent
              ? `
            <div class="sub-box" style="text-align:center;padding:40px 20px;color:var(--muted)">
              <div style="font-weight:700;color:var(--navy);margin-bottom:6px">Belum ada konten yang di-generate</div>
              <div style="font-size:12px">Pilih artikel dari Radar Berita atau isi materi manual di sebelah kiri, lalu klik <strong>Generate AI</strong>.</div>
            </div>
          `
              : `
            <div class="stack-sm">
              ${aiFields
                .map(
                  (f) => `
                <div class="field">
                  <div class="row-between" style="margin-bottom:4px">
                    <label style="margin:0">${f.label}</label>
                    <button type="button" class="btn btn-outline btn-sm" data-action="copy-ai" data-key="${f.key}">
                      ${state.copiedKey === f.key ? '✓ Disalin' : 'Salin'}
                    </button>
                  </div>
                  <textarea class="textarea" rows="${f.rows}" data-ai-field="${f.key}">${escapeHtml(state.aiContent[f.key] || '')}</textarea>
                </div>
              `
                )
                .join('')}
              <div style="display:flex;justify-content:flex-end;margin-top:6px">
                <button type="button" class="btn btn-primary" data-action="go-step" data-step="design">
                  Lanjut Edit &amp; Preview →
                </button>
              </div>
            </div>
          `
          }
        </div>
      </div>
    </div>
  `;
}

function renderModeSwitcher() {
  const modes = [
    { id: 'single', title: 'Single Konten', desc: '1 gambar feed / story' },
    { id: 'carousel', title: 'Konten Carousel', desc: `Multi-slide (${state.carousel.slides.length} slide)` },
    { id: 'reels', title: 'Video Reels', desc: `Video MP4 (${state.reels.slides.length} slide)` },
  ];
  return `
    <div class="field">
      <label>Mode Desain Konten</label>
      <div class="grid-3">
        ${modes
          .map(
            (m) => `
          <button type="button" class="option-card ${state.designMode === m.id ? 'active' : ''}" data-action="design-mode" data-mode="${m.id}">
            <div class="option-title">${m.title}</div>
            <div class="option-desc">${m.desc}</div>
          </button>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderReelsEmbedded() {
  const activeSlide = state.reels.slides[state.reelsPreviewIdx] || state.reels.slides[0];
  return `
    <div class="stack">
      <div class="card">${renderModeSwitcher()}</div>
      <div class="studio-grid">
        <div class="card stack-sm">
          <div class="card-header">
            <div>
              <span class="eyebrow">Reels Generator</span>
              <h2 class="card-title">Editor Video Vertikal (9:16)</h2>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-action="reels-add-slide">+ Slide</button>
          </div>

          <div class="field">
            <label>Gaya Template Reels</label>
            <div class="grid-3">
              ${[
                { id: 'berita-cepat', label: 'Berita Cepat' },
                { id: 'sorotan-kegiatan', label: 'Sorotan Kegiatan' },
                { id: 'pengumuman-singkat', label: 'Pengumuman' },
              ]
                .map(
                  (t) => `
                <button type="button" class="option-card ${state.reels.templateStyle === t.id ? 'active' : ''}" data-action="reels-style" data-style="${t.id}">
                  <div class="option-title">${t.label}</div>
                </button>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="grid-2">
            <label class="row" style="font-size:12px;font-weight:600">
              <input type="checkbox" id="reels-show-intro" ${state.reels.showIntro ? 'checked' : ''} /> Tampilkan Intro
            </label>
            <label class="row" style="font-size:12px;font-weight:600">
              <input type="checkbox" id="reels-show-outro" ${state.reels.showOutro ? 'checked' : ''} /> Tampilkan Outro
            </label>
          </div>

          ${
            state.reels.showIntro
              ? `<div class="field"><label>Teks Intro Hook</label><input class="input" id="reels-intro-hook" value="${escapeHtml(state.reels.introHook)}" /></div>`
              : ''
          }
          ${
            state.reels.showOutro
              ? `<div class="field"><label>Teks Outro CTA</label><input class="input" id="reels-outro-cta" value="${escapeHtml(state.reels.outroCta)}" /></div>`
              : ''
          }

          <label class="upload-box">
            + Upload Foto / Video ke Slide Reels
            <input type="file" accept="image/*,video/*" multiple id="reels-upload-multi" class="hidden" />
          </label>

          <div class="stack-sm">
            ${state.reels.slides
              .map(
                (s, i) => `
              <div class="sub-box stack-sm">
                <div class="row-between">
                  <button type="button" class="btn btn-outline btn-sm" data-action="reels-select-slide" data-idx="${i}">
                    ${i === state.reelsPreviewIdx ? '● ' : ''}Slide ${i + 1} (${s.durationSec}d)
                  </button>
                  <div class="row">
                    <label class="btn btn-outline btn-sm">
                      Ganti Media
                      <input type="file" accept="image/*,video/*" data-reels-replace="${escapeHtml(s.id)}" class="hidden" />
                    </label>
                    <button type="button" class="btn btn-danger btn-sm" data-action="reels-del-slide" data-id="${escapeHtml(s.id)}" ${state.reels.slides.length <= 1 ? 'disabled' : ''}>Hapus</button>
                  </div>
                </div>
                <input class="input" data-reels-field="headline" data-id="${escapeHtml(s.id)}" value="${escapeHtml(s.headline)}" placeholder="Judul slide" />
                <div class="grid-2">
                  <input class="input" data-reels-field="subtitle" data-id="${escapeHtml(s.id)}" value="${escapeHtml(s.subtitle)}" placeholder="Subjudul slide" />
                  <input type="number" min="2" max="10" class="input" data-reels-field="durationSec" data-id="${escapeHtml(s.id)}" value="${Number(s.durationSec || 4)}" />
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="card sticky-preview stack-sm">
          <div class="card-header">
            <div>
              <span class="eyebrow">Live Preview 9:16</span>
              <h2 class="card-title">Preview Video Reels</h2>
            </div>
            <div class="row">
              <button type="button" class="btn btn-outline btn-sm" data-action="reels-toggle-play">
                ${state.reelsPlaying ? '⏸ Jeda' : '▶ Putar Preview'}
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-action="reels-export" ${state.reelsExporting ? 'disabled' : ''}>
                ${state.reelsExporting ? `Render ${state.reelsProgress}%` : 'Export MP4'}
              </button>
            </div>
          </div>

          <div class="reels-phone" style="background:linear-gradient(160deg, ${escapeHtml(state.brandKit.colors.primary)}, ${escapeHtml(state.brandKit.colors.secondary)});font-family:'${escapeHtml(state.brandKit.fontFamily || 'Open Sans')}',sans-serif">
            ${
              activeSlide?.mediaUrl
                ? activeSlide.mediaType === 'video'
                  ? `<video src="${escapeHtml(activeSlide.mediaUrl)}" autoplay loop muted playsinline class="reels-phone-media"></video>`
                  : `<img src="${escapeHtml(resolveCorsSafeImageUrl(activeSlide.mediaUrl))}" alt="" class="reels-phone-media" />`
                : ''
            }
            <div class="reels-phone-grad"></div>
            <div class="reels-phone-top">
              <div class="row" style="gap:4px">
                ${state.brandKit.regencyLogo ? `<img src="${escapeHtml(state.brandKit.regencyLogo)}" alt="" style="height:20px;width:20px;object-fit:contain" />` : ''}
                ${state.brandKit.villageLogo ? `<img src="${escapeHtml(state.brandKit.villageLogo)}" alt="" style="height:20px;width:20px;object-fit:contain" />` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <svg viewBox="0 0 6 44" style="height:22px;width:3px;overflow:visible;filter:drop-shadow(0 0 4px ${escapeHtml(state.brandKit.colors.accent)})">
                  <path d="M0,3 A3,3 0 0 1 6,3 L6,17 L0,21.5 Z" fill="#ffffff" />
                  <path d="M0,26.5 L6,22 L6,41 A3,3 0 0 1 0,41 Z" fill="${escapeHtml(state.brandKit.colors.accent)}" />
                </svg>
                <div>
                  <div style="font-size:9px;font-weight:800;text-transform:uppercase;line-height:1;color:#ffffff">PEMERINTAH</div>
                  <div style="margin-top:2px;font-size:8px;font-weight:600;text-transform:uppercase;line-height:1;color:#f8fafc">${escapeHtml(state.brandKit.villageName.replace(/^Pemerintah\s+/i, ''))}</div>
                </div>
              </div>
            </div>
            <div class="reels-phone-bottom">
              <div style="border-left:4px solid ${escapeHtml(state.brandKit.colors.accent)};padding-left:10px">
                <div style="font-size:15px;font-weight:800;line-height:1.2;color:#ffffff">${escapeHtml(activeSlide?.headline || 'Judul Slide Reels')}</div>
                <div style="margin-top:4px;font-size:11px;color:rgba(226,232,240,0.92)">${escapeHtml(activeSlide?.subtitle || 'Subtitle informasi desa')}</div>
              </div>
              <div style="margin-top:10px;display:flex;gap:4px">
                ${state.reels.slides
                  .map(
                    (_, i) =>
                      `<div style="height:4px;flex:1;border-radius:99px;background:${i === state.reelsPreviewIdx ? '#34d399' : 'rgba(255,255,255,0.3)'}"></div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${
            state.reelsExporting
              ? `<div style="font-size:12px;text-align:center;color:var(--navy)">${escapeHtml(state.reelsStatus)} (${state.reelsProgress}%)</div>`
              : state.reelsBlob
                ? `<div style="font-size:12px;text-align:center;color:var(--success);font-weight:700">Video siap (${(state.reelsBlob.size / 1024 / 1024).toFixed(2)} MB • ${state.reelsExt.toUpperCase()})</div>`
                : ''
          }
        </div>
      </div>
    </div>
  `;
}

function renderStep2Design() {
  if (state.designMode === 'reels') {
    return renderReelsEmbedded();
  }

  const dp = getDisplayPoster();
  const tpl = getCurrentTemplate();
  const preset = PLATFORM_PRESETS[dp.platform] || PLATFORM_PRESETS.ig_feed;
  const safeIdx = getSafeSlideIdx();
  const masterTemplates = state.templates.filter((t) => !isHolidayTemplate(t));
  const holidayTemplates = state.templates.filter(isHolidayTemplate);
  const visibleTemplates = state.templateDir === 'ucapan' ? holidayTemplates : masterTemplates;

  return `
    <div class="studio-grid">
      <div class="card stack-sm">
        <div class="card-header">
          <div>
            <span class="eyebrow">Design Konten</span>
            <h2 class="card-title">Editor Konten</h2>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-action="save-master">Simpan Master</button>
        </div>

        ${renderModeSwitcher()}

        ${
          state.designMode === 'carousel'
            ? `
          <div class="sub-box stack-sm">
            <div class="row-between">
              <strong style="font-size:12px;color:var(--navy)">Slide Carousel (${safeIdx + 1} / ${state.carousel.slides.length})</strong>
              <div class="row">
                <button type="button" class="btn btn-outline btn-sm" data-action="car-move" data-dir="-1" ${safeIdx === 0 ? 'disabled' : ''}>◀</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="car-move" data-dir="1" ${safeIdx >= state.carousel.slides.length - 1 ? 'disabled' : ''}>▶</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="car-dup" ${state.carousel.slides.length >= 10 ? 'disabled' : ''}>Duplikat</button>
                <button type="button" class="btn btn-danger btn-sm" data-action="car-del" ${state.carousel.slides.length <= 1 ? 'disabled' : ''}>Hapus</button>
                <button type="button" class="btn btn-primary btn-sm" data-action="car-add" ${state.carousel.slides.length >= 10 ? 'disabled' : ''}>+ Tambah</button>
              </div>
            </div>

            <div class="row">
              ${state.carousel.slides
                .map(
                  (s, i) => `
                <button type="button" class="btn btn-sm ${i === safeIdx ? 'btn-primary' : 'btn-outline'}" data-action="car-select" data-idx="${i}">Slide ${i + 1}</button>
              `
                )
                .join('')}
            </div>

            <div class="row-between" style="font-size:11px;border-top:1px solid var(--border);padding-top:8px">
              <label class="row">
                <input type="checkbox" id="car-show-num" ${state.carousel.showSlideNumber ? 'checked' : ''} />
                Tampilkan Nomor Slide (01/${String(state.carousel.slides.length).padStart(2, '0')})
              </label>
              <div class="row">
                <button type="button" class="btn btn-outline btn-sm" data-action="car-sync-tpl">Samakan Template</button>
                ${dp.photoUrl ? `<button type="button" class="btn btn-outline btn-sm" data-action="car-sync-photo">Samakan Foto</button>` : ''}
              </div>
            </div>
          </div>
        `
            : ''
        }

        <div class="field">
          <label>Resolusi Platform Tujuan</label>
          <div class="grid-2">
            ${Object.values(PLATFORM_PRESETS)
              .map(
                (p) => `
              <button type="button" class="option-card ${dp.platform === p.id ? 'active' : ''}" data-action="set-platform" data-platform="${p.id}">
                <div class="option-title">${p.label}</div>
                <div class="option-desc">${p.aspectLabel}</div>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="field">
          <label>Direktori Template Desain</label>
          <div class="tab-group" style="width:100%;margin-bottom:8px">
            <button type="button" class="tab-btn ${state.templateDir === 'master' ? 'active' : ''}" style="flex:1" data-action="tpl-dir" data-dir="master">Template Master (${masterTemplates.length})</button>
            <button type="button" class="tab-btn ${state.templateDir === 'ucapan' ? 'active' : ''}" style="flex:1" data-action="tpl-dir" data-dir="ucapan">Ucapan Hari Raya (${holidayTemplates.length})</button>
          </div>
          <div class="grid-2">
            ${visibleTemplates
              .map(
                (t) => `
              <button type="button" class="option-card ${dp.templateId === t.id ? 'active' : ''}" data-action="set-template" data-id="${escapeHtml(t.id)}">
                <div class="option-title">${escapeHtml(t.name)}</div>
                <div class="option-desc">${escapeHtml(t.category)}</div>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="section-divider stack-sm">
          <div class="row-between">
            <strong style="font-size:12px;color:var(--navy)">
              ${state.designMode === 'carousel' ? `Konten Slide ${safeIdx + 1} (${safeIdx === 0 ? 'Cover' : 'Isi'})` : 'Teks & Foto'}
            </strong>
            ${
              state.designMode === 'carousel'
                ? `<span style="font-size:11px;color:var(--blue)">${tpl?.layout === 'galeri-kegiatan' && safeIdx > 0 ? 'Slide 2+ hanya menampilkan foto' : 'Isi teks berbeda tiap slide'}</span>`
                : ''
            }
          </div>

          ${
            state.designMode === 'carousel' && tpl?.layout === 'galeri-kegiatan' && safeIdx > 0
              ? `<div class="info-banner">Template <strong>Galeri Kegiatan</strong> hanya menampilkan keterangan teks di <strong>Slide 1</strong>. Slide ${safeIdx + 1} otomatis menampilkan <strong>foto kegiatan saja</strong> (dengan header &amp; footer Pemdes).</div>`
              : ''
          }

          <div class="grid-2">
            <div class="field">
              <label>Badge Kategori</label>
              <input class="input" data-design-input="badgeText" value="${escapeHtml(dp.badgeText)}" />
            </div>
            <div class="field">
              <label>Label Tanggal</label>
              <input class="input" data-design-input="dateLabel" value="${escapeHtml(dp.dateLabel)}" />
            </div>
          </div>

          <div class="field">
            <label>${state.designMode === 'carousel' ? `Judul Slide ${safeIdx + 1}` : 'Judul Konten'}</label>
            <textarea class="textarea" rows="2" data-design-input="title">${escapeHtml(dp.title)}</textarea>
          </div>

          <div class="field">
            <label>${state.designMode === 'carousel' ? `Isi Teks / Konten Slide ${safeIdx + 1}` : 'Subjudul / Ringkasan'}</label>
            <textarea class="textarea" rows="${state.designMode === 'carousel' ? 4 : 2}" data-design-input="subtitle">${escapeHtml(dp.subtitle)}</textarea>
          </div>

          <label class="upload-box">
            ${state.designMode === 'carousel' ? `Ganti Foto Slide ${safeIdx + 1} (Sementara)` : 'Ganti Foto Konten (Sementara)'}
            <input type="file" accept="image/*" id="design-photo-upload" class="hidden" />
          </label>

          ${
            dp.photoUrl
              ? `
            <div class="sub-box stack-sm">
              <div class="row-between">
                <strong style="font-size:12px">Atur Posisi &amp; Zoom Foto</strong>
                <button type="button" class="btn btn-outline btn-sm" data-action="reset-photo">Reset</button>
              </div>
              <div class="grid-3">
                <button type="button" class="btn btn-outline btn-sm" data-action="photo-preset" data-y="100">Atas (Wajah)</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="photo-preset" data-y="0">Tengah</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="photo-preset" data-y="-100">Bawah</button>
              </div>
              <div class="field">
                <label>Geser Atas / Bawah (<span id="lbl-off-y">${dp.photoOffsetY ?? 0}%</span>)</label>
                <input type="range" min="-100" max="100" step="2" class="range-input" data-design-range="photoOffsetY" value="${dp.photoOffsetY ?? 0}" />
              </div>
              <div class="field">
                <label>Geser Kiri / Kanan (<span id="lbl-off-x">${dp.photoOffsetX ?? 0}%</span>)</label>
                <input type="range" min="-100" max="100" step="2" class="range-input" data-design-range="photoOffsetX" value="${dp.photoOffsetX ?? 0}" />
              </div>
              <div class="field">
                <label>Zoom Foto (<span id="lbl-zoom">${Math.round((dp.photoZoom ?? 1) * 100)}%</span>)</label>
                <input type="range" min="0.6" max="2.5" step="0.05" class="range-input" data-design-range="photoZoom" value="${dp.photoZoom ?? 1}" />
              </div>
            </div>
          `
              : ''
          }
        </div>

        <div class="section-divider stack-sm">
          <strong style="font-size:12px;color:var(--navy)">Font, Warna &amp; Elemen</strong>
          <div class="grid-3">
            <div class="field">
              <label>Warna Utama</label>
              <input type="color" class="color-input" data-design-input="primaryColor" value="${escapeHtml(dp.primaryColor)}" />
            </div>
            <div class="field">
              <label>Warna Aksen</label>
              <input type="color" class="color-input" data-design-input="accentColor" value="${escapeHtml(dp.accentColor)}" />
            </div>
            <div class="field">
              <label>Font</label>
              <select class="select" data-design-input="fontFamily">
                ${FONT_OPTIONS.map((f) => `<option value="${escapeHtml(f)}" ${dp.fontFamily === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label>Gelap Overlay Foto (<span id="lbl-overlay">${Math.round(dp.overlayOpacity * 100)}%</span>)</label>
            <input type="range" min="0.2" max="0.95" step="0.05" class="range-input" data-design-range="overlayOpacity" value="${dp.overlayOpacity}" />
          </div>

          <div class="row" style="font-size:12px">
            <label class="row"><input type="checkbox" data-design-check="showHeader" ${dp.showHeader ? 'checked' : ''} /> Header Logo</label>
            <label class="row"><input type="checkbox" data-design-check="showFooter" ${dp.showFooter ? 'checked' : ''} /> Footer Desa</label>
            <label class="row"><input type="checkbox" data-design-check="showWatermark" ${dp.showWatermark ? 'checked' : ''} /> Watermark</label>
          </div>
        </div>
      </div>

      <div class="card sticky-preview stack-sm">
        <div class="card-header">
          <div>
            <span class="eyebrow">Redaksi Pemdes Tobadak • Live Preview</span>
            <h2 class="card-title">${escapeHtml(preset.label)} (${escapeHtml(preset.aspectLabel)})</h2>
          </div>
          <div class="row">
            ${
              state.designMode === 'carousel'
                ? `<button type="button" class="btn btn-gold btn-sm" data-action="dl-car-zip" ${state.exportBusy === 'car-zip' ? 'disabled' : ''}>${state.exportBusy === 'car-zip' ? 'Memproses...' : 'Unduh Semua Slide (.ZIP)'}</button>`
                : ''
            }
            <button type="button" class="btn btn-primary btn-sm" data-action="dl-png">${state.designMode === 'carousel' ? 'Slide PNG' : 'Unduh PNG'}</button>
            <button type="button" class="btn btn-outline btn-sm" data-action="dl-jpg">${state.designMode === 'carousel' ? 'Slide JPG' : 'Unduh JPG'}</button>
          </div>
        </div>

        ${
          state.designMode === 'carousel'
            ? `
          <div class="sub-box row-between">
            <button type="button" class="btn btn-outline btn-sm" data-action="car-prev" ${safeIdx === 0 ? 'disabled' : ''}>◀ Prev</button>
            <div class="carousel-dots">
              ${state.carousel.slides
                .map(
                  (_, i) => `<button type="button" class="carousel-dot ${i === safeIdx ? 'active' : ''}" data-action="car-select" data-idx="${i}" aria-label="Slide ${i + 1}"></button>`
                )
                .join('')}
              <span style="margin-left:8px;font-size:12px;font-weight:700">Slide ${safeIdx + 1} / ${state.carousel.slides.length}</span>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-action="car-next" ${safeIdx >= state.carousel.slides.length - 1 ? 'disabled' : ''}>Next ▶</button>
          </div>
        `
            : ''
        }

        <canvas
          id="design-canvas"
          class="preview-canvas ${dp.platform === 'ig_story' ? 'story-size' : ''} ${dp.photoUrl ? 'draggable' : ''}"
        ></canvas>
        ${
          dp.photoUrl
            ? `<div style="text-align:center;font-size:11px;color:var(--muted)">Tips: Klik &amp; geser langsung pada preview foto untuk mengatur posisi.</div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderStep3Export() {
  const preset = PLATFORM_PRESETS[state.poster.platform] || PLATFORM_PRESETS.ig_feed;
  const isCarousel = state.designMode === 'carousel';
  const igText = state.aiContent?.captionInstagram || `${state.poster.title}\n\n${state.poster.subtitle}`;
  const fbText = state.aiContent?.captionFacebook || `${state.poster.title}\n\n${state.poster.subtitle}`;
  const tagsText = state.aiContent?.hashtags || '#PemdesTobadak #InfoDesa #DesaMaju';

  return `
    <div class="stack">
      <div class="card">
        <div class="card-header">
          <div>
            <span class="eyebrow">Tahap Akhir • Download &amp; Post Manual</span>
            <h2 class="card-title">Unduh Hasil Produksi Konten</h2>
            <div style="margin-top:4px;font-size:12px;color:var(--muted)">
              ${isCarousel ? `Carousel ${state.carousel.slides.length} Slide: ${preset.label} (${preset.aspectLabel})` : `Resolusi Konten: ${preset.label} (${preset.aspectLabel})`} • Video Reels: 1080 × 1920 px (9:16)
            </div>
          </div>
          <button type="button" class="btn btn-primary" data-action="export-zip" ${state.exportBusy === 'zip' ? 'disabled' : ''}>
            ${state.exportBusy === 'zip' ? 'Membuat ZIP...' : '📦 Unduh Paket Lengkap (.ZIP)'}
          </button>
        </div>

        <div class="grid-4">
          <button type="button" class="option-card" data-action="export-png" ${state.exportBusy === 'png' ? 'disabled' : ''}>
            <div class="option-title">${isCarousel ? 'Download Semua PNG' : 'Download PNG'}</div>
            <div class="option-desc">${isCarousel ? `${state.carousel.slides.length} slide PNG dalam 1 ZIP` : `Kualitas tajam (${preset.aspectLabel})`}</div>
          </button>
          <button type="button" class="option-card" data-action="export-jpg" ${state.exportBusy === 'jpg' ? 'disabled' : ''}>
            <div class="option-title">${isCarousel ? 'Download Semua JPG' : 'Download JPG'}</div>
            <div class="option-desc">${isCarousel ? `${state.carousel.slides.length} slide JPG dalam 1 ZIP` : 'Ukuran ringan siap unggah WA / Web / FB'}</div>
          </button>
          <button type="button" class="option-card" data-action="export-txt">
            <div class="option-title">Download Caption (.TXT)</div>
            <div class="option-desc">Caption IG, FB, ringkasan, &amp; hashtag siap salin</div>
          </button>
          <button type="button" class="option-card" data-action="export-mp4" ${state.exportBusy === 'mp4' ? 'disabled' : ''}>
            <div class="option-title">${state.exportBusy === 'mp4' ? 'Rendering Video...' : 'Download Video Reels'}</div>
            <div class="option-desc">${state.reelsBlob ? `Siap unduh (${state.reelsExt.toUpperCase()})` : 'Render & unduh video 9:16'}</div>
          </button>
        </div>
      </div>

      <div class="card stack-sm">
        <div class="card-header">
          <div>
            <span class="eyebrow">Salin Cepat</span>
            <h2 class="card-title">Caption &amp; Hashtag Siap Posting</h2>
          </div>
        </div>
        <div class="grid-2">
          <div class="sub-box stack-sm">
            <div class="row-between">
              <strong style="font-size:12px">Caption Instagram</strong>
              <button type="button" class="btn btn-outline btn-sm" data-action="copy-raw" data-key="exp-ig">${state.copiedKey === 'exp-ig' ? '✓ Disalin' : 'Salin'}</button>
            </div>
            <pre id="copy-exp-ig" style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12px">${escapeHtml(igText)}</pre>
          </div>
          <div class="sub-box stack-sm">
            <div class="row-between">
              <strong style="font-size:12px">Caption Facebook</strong>
              <button type="button" class="btn btn-outline btn-sm" data-action="copy-raw" data-key="exp-fb">${state.copiedKey === 'exp-fb' ? '✓ Disalin' : 'Salin'}</button>
            </div>
            <pre id="copy-exp-fb" style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12px">${escapeHtml(fbText)}</pre>
          </div>
        </div>
        <div class="sub-box row-between">
          <span id="copy-exp-tags" style="font-size:12px;color:var(--blue);font-weight:600">${escapeHtml(tagsText)}</span>
          <button type="button" class="btn btn-outline btn-sm" data-action="copy-raw" data-key="exp-tags">${state.copiedKey === 'exp-tags' ? '✓ Disalin' : 'Salin Hashtag'}</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.authChecking) {
    root.innerHTML = `<div class="login-page" style="color:#fff;font-weight:700">Memeriksa sesi login...</div>`;
    return;
  }

  if (!state.authUser) {
    root.innerHTML = renderLoginView();
    bindLoginEvents();
    return;
  }

  const navSteps = [
    { id: 'source', label: '1. Sumber & AI Writer' },
    { id: 'design', label: '2. Design Konten' },
    { id: 'export', label: '3. Download & Post' },
  ];

  root.innerHTML = `
    <header class="studio-header">
      <div class="header-inner">
        <div class="brand-row">
          <div class="brand-badge">★</div>
          <div>
            <h1 class="brand-title">Studio Konten Desa Tobadak</h1>
            <p class="brand-sub">Kec. Tobadak • ${escapeHtml(state.authUser.name)} (${escapeHtml(state.authUser.email)})</p>
          </div>
        </div>
        <div class="header-actions">
          <div class="session-pill">⏱ Sesi: <span id="session-mins">${state.minutesLeft}</span> mnt</div>
          <button type="button" class="btn btn-dark" data-action="open-modal" data-modal="brand">Brand Kit</button>
          <button type="button" class="btn btn-dark" data-action="open-modal" data-modal="settings">Pengaturan</button>
          <button type="button" class="btn btn-danger" data-action="clear-session">Hapus Sesi</button>
          <button type="button" class="btn btn-dark" data-action="logout">Keluar</button>
        </div>
      </div>
      <div class="stepper-bar">
        <div class="stepper-inner">
          ${navSteps
            .map(
              (s) =>
                `<button type="button" class="step-btn ${state.step === s.id ? 'active' : ''}" data-action="go-step" data-step="${s.id}">${s.label}</button>`
            )
            .join('')}
        </div>
      </div>
    </header>

    <main class="main-wrap">
      ${state.step === 'source' ? renderStep1Source() : ''}
      ${state.step === 'design' ? renderStep2Design() : ''}
      ${state.step === 'export' ? renderStep3Export() : ''}
    </main>

    ${state.openModal === 'brand' ? renderBrandKitModal(state.brandKit, state.templates) : ''}
    ${state.openModal === 'settings' ? renderSettingsModal(state.settings) : ''}
  `;

  bindAppEvents();
  if (state.step === 'design' && state.designMode !== 'reels') {
    drawDesignCanvas();
  }
}

// ============================================================================
// EVENT BINDING
// ============================================================================
function bindLoginEvents() {
  document.querySelectorAll('[data-action="auth-mode"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.authMode = btn.dataset.mode;
      state.authError = '';
      render();
    });
  });

  const form = document.getElementById('auth-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const body = Object.fromEntries(fd.entries());
      state.authBusy = true;
      state.authError = '';
      render();
      try {
        const endpoint = state.authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const parsed = await safeParseJson(res);
        if (!res.ok || !parsed.ok || !parsed.data?.token) {
          throw new Error(parsed.data?.error || 'Login gagal. Periksa kredensial Anda.');
        }
        saveAuthToken(parsed.data.token);
        state.authUser = parsed.data.user;
        state.authBusy = false;
        render();
        loadPermanentConfig();
      } catch (err) {
        state.authBusy = false;
        state.authError = err.message || 'Gagal menghubungi server.';
        render();
      }
    });
  }
}

function bindAppEvents() {
  // Click actions
  document.querySelectorAll('[data-action]').forEach((el) => {
    el.addEventListener('click', () => handleAction(el));
  });

  // Step 1 inputs
  const bindVal = (id, setter) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', (e) => setter(e.target.value));
  };
  bindVal('src-title', (v) => (state.manualTitle = v));
  bindVal('src-date', (v) => (state.manualDate = v));
  bindVal('src-content', (v) => (state.manualContent = v));
  bindVal('src-leader', (v) => (state.leaderName = v));
  const toneEl = document.getElementById('src-tone');
  if (toneEl) toneEl.addEventListener('change', (e) => (state.tone = e.target.value));

  const srcPhoto = document.getElementById('src-photo');
  if (srcPhoto) {
    srcPhoto.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          state.manualPhoto = reader.result;
          render();
        }
      };
      reader.readAsDataURL(file);
    });
  }

  document.querySelectorAll('[data-ai-field]').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      if (state.aiContent) state.aiContent[ta.dataset.aiField] = e.target.value;
    });
  });

  // Step 2 live inputs (no full re-render -> zero focus loss!)
  document.querySelectorAll('[data-design-input]').forEach((inp) => {
    const key = inp.dataset.designInput;
    inp.addEventListener('input', (e) => {
      updateDesignContent({ [key]: e.target.value });
      drawDesignCanvas();
    });
  });

  document.querySelectorAll('[data-design-range]').forEach((inp) => {
    const key = inp.dataset.designRange;
    inp.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      updateDesignContent({ [key]: val });
      if (key === 'photoOffsetY') {
        const lbl = document.getElementById('lbl-off-y');
        if (lbl) lbl.textContent = `${val}%`;
      } else if (key === 'photoOffsetX') {
        const lbl = document.getElementById('lbl-off-x');
        if (lbl) lbl.textContent = `${val}%`;
      } else if (key === 'photoZoom') {
        const lbl = document.getElementById('lbl-zoom');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      } else if (key === 'overlayOpacity') {
        const lbl = document.getElementById('lbl-overlay');
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
      }
      drawDesignCanvas();
    });
  });

  document.querySelectorAll('[data-design-check]').forEach((chk) => {
    const key = chk.dataset.designCheck;
    chk.addEventListener('change', (e) => {
      updateDesignContent({ [key]: e.target.checked });
      drawDesignCanvas();
    });
  });

  const carShowNum = document.getElementById('car-show-num');
  if (carShowNum) {
    carShowNum.addEventListener('change', (e) => {
      state.carousel.showSlideNumber = e.target.checked;
      drawDesignCanvas();
    });
  }

  const designPhoto = document.getElementById('design-photo-upload');
  if (designPhoto) {
    designPhoto.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const url = reader.result;
        if (state.designMode === 'carousel' && getSafeSlideIdx() === 0) {
          state.carousel.slides.forEach((s, i) => {
            if (i === 0 || !s.photoUrl) {
              s.photoUrl = url;
              s.photoOffsetX = 0;
              s.photoOffsetY = 0;
              s.photoZoom = 1;
            }
          });
        } else {
          updateDesignContent({ photoUrl: url, photoOffsetX: 0, photoOffsetY: 0, photoZoom: 1 });
        }
        render();
      };
      reader.readAsDataURL(file);
    });
  }

  // Canvas drag-to-pan
  const canvas = document.getElementById('design-canvas');
  if (canvas) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let initX = 0;
    let initY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      const dp = getDisplayPoster();
      if (!dp.photoUrl) return;
      canvas.setPointerCapture(e.pointerId);
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      initX = dp.photoOffsetX ?? 0;
      initY = dp.photoOffsetY ?? 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nx = Math.max(-100, Math.min(100, Math.round(initX + (e.clientX - startX) * 0.6)));
      const ny = Math.max(-100, Math.min(100, Math.round(initY + (e.clientY - startY) * 0.6)));
      updateDesignContent({ photoOffsetX: nx, photoOffsetY: ny });
      const lx = document.getElementById('lbl-off-x');
      const ly = document.getElementById('lbl-off-y');
      if (lx) lx.textContent = `${nx}%`;
      if (ly) ly.textContent = `${ny}%`;
      drawDesignCanvas();
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  // Reels inputs
  const rIntroChk = document.getElementById('reels-show-intro');
  if (rIntroChk) rIntroChk.addEventListener('change', (e) => { state.reels.showIntro = e.target.checked; state.reelsBlob = null; render(); });
  const rOutroChk = document.getElementById('reels-show-outro');
  if (rOutroChk) rOutroChk.addEventListener('change', (e) => { state.reels.showOutro = e.target.checked; state.reelsBlob = null; render(); });
  bindVal('reels-intro-hook', (v) => { state.reels.introHook = v; state.reelsBlob = null; });
  bindVal('reels-outro-cta', (v) => { state.reels.outroCta = v; state.reelsBlob = null; });

  const rMulti = document.getElementById('reels-upload-multi');
  if (rMulti) {
    rMulti.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      files.forEach((f, i) => {
        state.reels.slides.push({
          id: `rslide-${Date.now()}-${i}`,
          mediaUrl: URL.createObjectURL(f),
          mediaType: f.type.startsWith('video/') ? 'video' : 'image',
          headline: 'Sorotan Kegiatan Desa',
          subtitle: f.name.replace(/\.[^.]+$/, ''),
          durationSec: 4,
        });
      });
      state.reelsBlob = null;
      render();
    });
  }

  document.querySelectorAll('[data-reels-replace]').forEach((inp) => {
    inp.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const slide = state.reels.slides.find((s) => s.id === inp.dataset.reelsReplace);
      if (slide) {
        slide.mediaUrl = URL.createObjectURL(f);
        slide.mediaType = f.type.startsWith('video/') ? 'video' : 'image';
        state.reelsBlob = null;
        render();
      }
    });
  });

  document.querySelectorAll('[data-reels-field]').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const slide = state.reels.slides.find((s) => s.id === inp.dataset.id);
      if (!slide) return;
      const field = inp.dataset.reelsField;
      slide[field] = field === 'durationSec' ? Math.max(2, Number(e.target.value) || 4) : e.target.value;
      state.reelsBlob = null;
    });
  });

  // Brand Kit Modal
  const bkForm = document.getElementById('brand-kit-form');
  if (bkForm) {
    const readLogo = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => { if (typeof r.result === 'string') state.pendingBrandLogos[key] = r.result; };
        r.readAsDataURL(f);
      });
    };
    readLogo('brand-regency-logo', 'regencyLogo');
    readLogo('brand-village-logo', 'villageLogo');

    bkForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(bkForm);
      const next = {
        ...state.brandKit,
        villageName: fd.get('villageName'),
        districtName: fd.get('districtName'),
        websiteUrl: fd.get('websiteUrl'),
        socialHandle: fd.get('socialHandle'),
        fontFamily: fd.get('fontFamily'),
        defaultTemplateId: fd.get('defaultTemplateId'),
        watermarkText: fd.get('watermarkText'),
        watermarkPosition: fd.get('watermarkPosition'),
        regencyLogo: state.pendingBrandLogos.regencyLogo || state.brandKit.regencyLogo,
        villageLogo: state.pendingBrandLogos.villageLogo || state.brandKit.villageLogo,
        colors: {
          ...state.brandKit.colors,
          primary: fd.get('primary'),
          secondary: fd.get('secondary'),
          accent: fd.get('accent'),
        },
      };
      const res = await authFetch('/api/permanent/brand-kit', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        const saved = await res.json();
        state.brandKit = saved;
        state.poster.fontFamily = saved.fontFamily;
        state.poster.primaryColor = saved.colors.primary;
        state.poster.accentColor = saved.colors.accent;
      }
      state.pendingBrandLogos = { regencyLogo: '', villageLogo: '' };
      state.openModal = null;
      render();
    });
  }

  // Settings Modal
  const stForm = document.getElementById('settings-form');
  if (stForm) {
    stForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(stForm);
      const next = {
        ...state.settings,
        operatorName: fd.get('operatorName'),
        operatorRole: fd.get('operatorRole'),
        aiProvider: fd.get('aiProvider'),
        defaultPlatform: fd.get('defaultPlatform'),
        geminiApiKey: fd.get('geminiApiKey'),
        openaiApiKey: fd.get('openaiApiKey'),
        sessionTtlMinutes: Number(fd.get('sessionTtlMinutes') || 60),
      };
      const res = await authFetch('/api/permanent/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        state.settings = await res.json();
        state.sessionExpiresAt = Date.now() + (state.settings.sessionTtlMinutes || 60) * 60 * 1000;
        state.minutesLeft = state.settings.sessionTtlMinutes || 60;
      }
      state.openModal = null;
      render();
    });
  }
}

async function handleAction(el) {
  const action = el.dataset.action;

  if (action === 'go-step') {
    state.step = el.dataset.step;
    if (state.step === 'export') await drawDesignCanvas(offscreenCanvas);
    render();
    return;
  }
  if (action === 'open-modal') {
    state.openModal = el.dataset.modal;
    render();
    return;
  }
  if (action === 'close-modal') {
    state.openModal = null;
    render();
    return;
  }
  if (action === 'clear-session') {
    clearSession(false);
    return;
  }
  if (action === 'logout') {
    authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthToken();
    state.authUser = null;
    render();
    return;
  }

  // Step 1 actions
  if (action === 'set-goal') {
    state.contentGoal = el.dataset.goal;
    if (state.contentGoal === 'carousel') state.designMode = 'carousel';
    else if (state.contentGoal === 'reels') state.designMode = 'reels';
    else if (state.contentGoal === 'poster') state.designMode = 'single';
    render();
    return;
  }
  if (action === 'source-tab') {
    state.sourceTab = el.dataset.tab;
    if (state.sourceTab === 'ucapan') state.tone = 'ucapan-hangat';
    render();
    return;
  }
  if (action === 'load-sample') {
    state.crawlMethod = 'Contoh Artikel Sesi';
    state.crawledArticles = SAMPLE_VILLAGE_ARTICLES;
    render();
    return;
  }
  if (action === 'run-radar') {
    const rawWebsite = state.brandKit.websiteUrl || 'www.tobadak.desa.id';
    const url = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;
    state.crawling = true;
    state.crawlError = '';
    render();
    try {
      const res = await authFetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, sessionId: state.sessionId }),
      });
      const parsed = await safeParseJson(res);
      if (!res.ok || !parsed.ok) throw new Error(parsed.data?.error || 'Gagal menjalankan radar berita.');
      state.crawlMethod = parsed.data.method || 'Radar Berita';
      state.crawledArticles = parsed.data.articles || [];
    } catch (err) {
      state.crawlError = err.message || 'Gagal mengambil artikel.';
    } finally {
      state.crawling = false;
      render();
    }
    return;
  }
  if (action === 'pick-article') {
    const art = state.crawledArticles.find((a) => a.id === el.dataset.id);
    if (art) {
      state.selectedArticle = art;
      state.manualTitle = art.title;
      state.manualDate = (art.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
      state.manualContent = art.content || art.excerpt || '';
      state.manualPhoto = art.imageUrl || '';
      render();
    }
    return;
  }
  if (action === 'pick-preset') {
    const preset = COMMEMORATIVE_PRESETS[Number(el.dataset.idx)];
    if (preset) {
      state.manualTitle = preset.title;
      state.manualContent = preset.message;
      render();
    }
    return;
  }
  if (action === 'generate-ai') {
    const isGreeting = state.sourceTab === 'ucapan';
    const title = state.manualTitle.trim() || state.selectedArticle?.title || '';
    const content = state.manualContent.trim() || state.selectedArticle?.content || '';
    if (!title && !content) {
      state.genError = 'Pilih artikel atau isi judul/materi terlebih dahulu.';
      render();
      return;
    }
    state.generating = true;
    state.genError = '';
    render();
    try {
      const res = await authFetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          content,
          date: state.manualDate,
          villageName: state.brandKit.villageName,
          regencyName: state.brandKit.regencyName,
          tone: state.tone,
          contentType: isGreeting ? 'ucapan-hari-besar' : state.contentGoal,
          leaderName: isGreeting ? state.leaderName.trim() : '',
        }),
      });
      const parsed = await safeParseJson(res);
      if (!res.ok || !parsed.ok) throw new Error(parsed.data?.error || 'Gagal generate AI.');
      const data = parsed.data;
      state.aiContent = data;

      const dateLabel = state.manualDate
        ? new Date(state.manualDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
        : todayFormatted();
      const photoUrl = state.manualPhoto || state.selectedArticle?.imageUrl || state.poster.photoUrl;

      state.poster.title = data.posterTitle || title;
      state.poster.subtitle = data.posterSubtitle || data.newsSummary || '';
      state.poster.dateLabel = dateLabel;
      state.poster.photoUrl = photoUrl;
      if (isGreeting) state.poster.badgeText = 'UCAPAN RESMI';

      if (data.carouselConcept?.slides?.length) {
        const tplId = state.poster.templateId || state.brandKit.defaultTemplateId || 'pemdes-editorial';
        state.carousel.activeIndex = 0;
        state.carousel.slides = data.carouselConcept.slides.map((s, idx) => ({
          id: `ai-car-${idx}-${Date.now()}`,
          templateId: tplId,
          badgeText: s.badgeText || (isGreeting ? 'UCAPAN RESMI' : `SLIDE ${idx + 1}`),
          title: s.title || state.poster.title,
          subtitle: s.subtitle || state.poster.subtitle,
          dateLabel,
          photoUrl,
          photoOffsetX: 0,
          photoOffsetY: 0,
          photoZoom: 1,
        }));
      }

      if (data.reelsConcept?.slides?.length) {
        state.reels.introHook = data.reelsConcept.hook || state.reels.introHook;
        state.reels.outroCta = data.reelsConcept.outroCta || state.reels.outroCta;
        state.reels.slides = data.reelsConcept.slides.map((s, idx) => ({
          id: `ai-reels-${idx}-${Date.now()}`,
          mediaUrl: photoUrl || '',
          mediaType: 'image',
          headline: s.headline,
          subtitle: s.subtitle,
          durationSec: s.durationSec || 4,
        }));
        state.reelsBlob = null;
      }
    } catch (err) {
      state.genError = err.message || 'Gagal menghubungi AI Writer.';
    } finally {
      state.generating = false;
      render();
    }
    return;
  }
  if (action === 'copy-ai') {
    const key = el.dataset.key;
    if (state.aiContent?.[key]) {
      navigator.clipboard.writeText(state.aiContent[key]);
      state.copiedKey = key;
      render();
      setTimeout(() => { state.copiedKey = null; render(); }, 1500);
    }
    return;
  }

  // Step 2 Design actions
  if (action === 'design-mode') {
    state.designMode = el.dataset.mode;
    stopReelsPlayer();
    state.reelsPlaying = false;
    render();
    return;
  }
  if (action === 'set-platform') {
    updateDesignContent({ platform: el.dataset.platform });
    render();
    return;
  }
  if (action === 'tpl-dir') {
    state.templateDir = el.dataset.dir;
    render();
    return;
  }
  if (action === 'set-template') {
    const tpl = state.templates.find((t) => t.id === el.dataset.id);
    if (!tpl) return;
    if (state.designMode === 'carousel' && tpl.layout === 'galeri-kegiatan') {
      state.poster.showHeader = tpl.showHeader;
      state.poster.showFooter = tpl.showFooter;
      state.poster.showWatermark = tpl.showWatermark;
      state.carousel.slides.forEach((s, i) => {
        s.templateId = tpl.id;
        if (i === 0 && tpl.badgeText) s.badgeText = tpl.badgeText;
      });
    } else {
      updateDesignContent({
        templateId: tpl.id,
        badgeText: tpl.badgeText || getDisplayPoster().badgeText,
        showHeader: tpl.showHeader,
        showFooter: tpl.showFooter,
        showWatermark: tpl.showWatermark,
      });
    }
    render();
    return;
  }
  if (action === 'save-master') {
    const cur = getCurrentTemplate();
    const dp = getDisplayPoster();
    const name = window.prompt('Nama template master baru:', `${cur?.name || 'Template'} Custom`);
    if (!name) return;
    const newTpl = {
      id: `tpl-${Date.now()}`,
      name: name.trim(),
      category: 'Custom',
      description: 'Template master tersimpan permanen dari Design Studio.',
      layout: cur?.layout || 'photo-top',
      showHeader: dp.showHeader,
      showFooter: dp.showFooter,
      showWatermark: dp.showWatermark,
      overlayStyle: cur?.overlayStyle || 'gradient-bottom',
      badgeText: dp.badgeText || 'INFO DESA',
    };
    const res = await authFetch('/api/permanent/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTpl),
    });
    if (res.ok) {
      const updated = await res.json();
      if (Array.isArray(updated)) {
        state.templates = updated;
        updateDesignContent({ templateId: newTpl.id });
        render();
      }
    }
    return;
  }
  if (action === 'reset-photo') {
    updateDesignContent({ photoOffsetX: 0, photoOffsetY: 0, photoZoom: 1 });
    render();
    return;
  }
  if (action === 'photo-preset') {
    updateDesignContent({ photoOffsetY: Number(el.dataset.y) });
    render();
    return;
  }

  // Carousel actions
  if (action === 'car-select') {
    state.carousel.activeIndex = Number(el.dataset.idx);
    render();
    return;
  }
  if (action === 'car-prev') {
    state.carousel.activeIndex = Math.max(0, getSafeSlideIdx() - 1);
    render();
    return;
  }
  if (action === 'car-next') {
    state.carousel.activeIndex = Math.min(state.carousel.slides.length - 1, getSafeSlideIdx() + 1);
    render();
    return;
  }
  if (action === 'car-add') {
    if (state.carousel.slides.length >= 10) return;
    const cur = state.carousel.slides[getSafeSlideIdx()];
    const num = state.carousel.slides.length + 1;
    state.carousel.slides.push({
      id: `slide-${Date.now()}`,
      templateId: cur?.templateId || state.poster.templateId,
      badgeText: `SLIDE ${num}`,
      title: `Poin Informasi ${num}`,
      subtitle: 'Tulis ringkasan atau detail informasi untuk slide ini.',
      dateLabel: state.poster.dateLabel,
      photoUrl: cur?.photoUrl || '',
      photoOffsetX: 0,
      photoOffsetY: 0,
      photoZoom: 1,
    });
    state.carousel.activeIndex = state.carousel.slides.length - 1;
    render();
    return;
  }
  if (action === 'car-dup') {
    if (state.carousel.slides.length >= 10) return;
    const idx = getSafeSlideIdx();
    const copy = structuredClone(state.carousel.slides[idx]);
    copy.id = `slide-${Date.now()}`;
    state.carousel.slides.splice(idx + 1, 0, copy);
    state.carousel.activeIndex = idx + 1;
    render();
    return;
  }
  if (action === 'car-del') {
    if (state.carousel.slides.length <= 1) return;
    const idx = getSafeSlideIdx();
    state.carousel.slides.splice(idx, 1);
    state.carousel.activeIndex = Math.max(0, Math.min(idx, state.carousel.slides.length - 1));
    render();
    return;
  }
  if (action === 'car-move') {
    const idx = getSafeSlideIdx();
    const target = idx + Number(el.dataset.dir);
    if (target < 0 || target >= state.carousel.slides.length) return;
    const [moved] = state.carousel.slides.splice(idx, 1);
    state.carousel.slides.splice(target, 0, moved);
    state.carousel.activeIndex = target;
    render();
    return;
  }
  if (action === 'car-sync-tpl') {
    const cur = state.carousel.slides[getSafeSlideIdx()];
    if (cur) state.carousel.slides.forEach((s) => (s.templateId = cur.templateId));
    render();
    return;
  }
  if (action === 'car-sync-photo') {
    const cur = state.carousel.slides[getSafeSlideIdx()];
    if (cur) {
      state.carousel.slides.forEach((s) => {
        s.photoUrl = cur.photoUrl;
        s.photoOffsetX = cur.photoOffsetX ?? 0;
        s.photoOffsetY = cur.photoOffsetY ?? 0;
        s.photoZoom = cur.photoZoom ?? 1;
      });
    }
    render();
    return;
  }

  // Quick downloads in Design tab
  if (action === 'dl-png' || action === 'dl-jpg') {
    const fmt = action === 'dl-png' ? 'png' : 'jpg';
    const canvas = document.getElementById('design-canvas') || offscreenCanvas;
    await drawDesignCanvas(canvas);
    const blob = await canvasToBlob(canvas, fmt);
    const dp = getDisplayPoster();
    const slug = (dp.title || 'konten-desa').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    const suf = state.designMode === 'carousel' ? `-slide-${String(getSafeSlideIdx() + 1).padStart(2, '0')}` : '';
    downloadBlob(blob, `${slug}${suf}-${dp.platform}.${fmt}`);
    return;
  }
  if (action === 'dl-car-zip') {
    state.exportBusy = 'car-zip';
    render();
    try {
      const slug = (state.carousel.slides[0]?.title || 'carousel-desa').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      await downloadCarouselZip({
        carousel: state.carousel,
        posterState: state.poster,
        brandKit: state.brandKit,
        templates: state.templates,
        baseFilename: slug,
        format: 'both',
      });
    } finally {
      state.exportBusy = null;
      render();
    }
    return;
  }

  // Reels actions
  if (action === 'reels-style') {
    state.reels.templateStyle = el.dataset.style;
    state.reelsBlob = null;
    render();
    return;
  }
  if (action === 'reels-add-slide') {
    state.reels.slides.push({
      id: `rslide-${Date.now()}`,
      mediaUrl: '',
      mediaType: 'image',
      headline: `Slide ${state.reels.slides.length + 1}`,
      subtitle: 'Tambahkan keterangan slide',
      durationSec: 4,
    });
    state.reelsBlob = null;
    render();
    return;
  }
  if (action === 'reels-select-slide') {
    state.reelsPreviewIdx = Number(el.dataset.idx);
    render();
    return;
  }
  if (action === 'reels-del-slide') {
    if (state.reels.slides.length <= 1) return;
    state.reels.slides = state.reels.slides.filter((s) => s.id !== el.dataset.id);
    state.reelsPreviewIdx = Math.min(state.reelsPreviewIdx, state.reels.slides.length - 1);
    state.reelsBlob = null;
    render();
    return;
  }
  if (action === 'reels-toggle-play') {
    state.reelsPlaying = !state.reelsPlaying;
    render();
    scheduleReelsTick();
    return;
  }
  if (action === 'reels-export') {
    state.reelsExporting = true;
    state.reelsProgress = 0;
    state.reelsStatus = 'Memulai render...';
    render();
    try {
      const res = await exportReelsToMp4(state.reels, state.brandKit, (pct, st) => {
        state.reelsProgress = pct;
        state.reelsStatus = st;
      });
      state.reelsBlob = res.blob;
      state.reelsExt = res.ext;
      downloadBlob(res.blob, `reels-desa-tobadak.${res.ext}`);
    } finally {
      state.reelsExporting = false;
      render();
    }
    return;
  }

  // Step 3 Export actions
  const baseSlug = (state.poster.title || 'konten-desa-tobadak').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  if (action === 'export-png' || action === 'export-jpg') {
    const fmt = action === 'export-png' ? 'png' : 'jpg';
    state.exportBusy = fmt;
    render();
    try {
      if (state.designMode === 'carousel' && state.carousel.slides.length > 0) {
        await downloadCarouselZip({
          carousel: state.carousel,
          posterState: state.poster,
          brandKit: state.brandKit,
          templates: state.templates,
          baseFilename: baseSlug,
          format: fmt,
        });
      } else {
        await drawDesignCanvas(offscreenCanvas);
        const blob = await canvasToBlob(offscreenCanvas, fmt);
        downloadBlob(blob, `${baseSlug}-${state.poster.platform}.${fmt}`);
      }
    } finally {
      state.exportBusy = null;
      render();
    }
    return;
  }
  if (action === 'export-txt') {
    const txt = buildCaptionTxt(state.aiContent, state.poster, state.brandKit, state.carousel, state.designMode);
    downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${baseSlug}-caption.txt`);
    return;
  }
  if (action === 'export-mp4') {
    if (state.reelsBlob) {
      downloadBlob(state.reelsBlob, `${baseSlug}-reels.${state.reelsExt}`);
      return;
    }
    state.exportBusy = 'mp4';
    render();
    try {
      const res = await exportReelsToMp4(state.reels, state.brandKit);
      state.reelsBlob = res.blob;
      state.reelsExt = res.ext;
      downloadBlob(res.blob, `${baseSlug}-reels.${res.ext}`);
    } finally {
      state.exportBusy = null;
      render();
    }
    return;
  }
  if (action === 'export-zip') {
    state.exportBusy = 'zip';
    render();
    try {
      await drawDesignCanvas(offscreenCanvas);
      let vBlob = state.reelsBlob;
      let ext = state.reelsExt;
      if (!vBlob && state.reels.slides.length > 0) {
        const res = await exportReelsToMp4(state.reels, state.brandKit);
        vBlob = res.blob;
        ext = res.ext;
        state.reelsBlob = vBlob;
        state.reelsExt = ext;
      }
      await downloadZipPackage({
        posterCanvas: offscreenCanvas,
        reelsBlob: vBlob,
        reelsExt: ext,
        aiContent: state.aiContent,
        posterState: state.poster,
        brandKit: state.brandKit,
        baseFilename: baseSlug,
        designMode: state.designMode,
        carousel: state.carousel,
        templates: state.templates,
      });
    } finally {
      state.exportBusy = null;
      render();
    }
    return;
  }
  if (action === 'copy-raw') {
    const key = el.dataset.key;
    const node = document.getElementById(`copy-${key}`);
    if (node) {
      navigator.clipboard.writeText(node.textContent || '');
      state.copiedKey = key;
      render();
      setTimeout(() => { state.copiedKey = null; render(); }, 1500);
    }
  }
}

// Session countdown timer
setInterval(() => {
  if (!state.authUser) return;
  const diff = Math.max(0, Math.ceil((state.sessionExpiresAt - Date.now()) / 60000));
  state.minutesLeft = diff;
  const el = document.getElementById('session-mins');
  if (el) el.textContent = String(diff);
  if (diff <= 0) clearSession(true);
}, 15000);

// Boot
render();
verifySessionUser()
  .then((user) => {
    if (!user) clearAuthToken();
    state.authUser = user;
  })
  .catch(() => {
    clearAuthToken();
    state.authUser = null;
  })
  .finally(() => {
    state.authChecking = false;
    render();
    if (state.authUser) loadPermanentConfig();
  });
