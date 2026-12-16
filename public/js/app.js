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
  setAuthToken,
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

const cls = {
  card: 'rounded-2xl border border-[#dadff1] border-t-4 border-t-[#0088cc] bg-white p-5 shadow-sm',
  cardHeader: 'mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3',
  eyebrow: 'block text-[11px] font-bold uppercase tracking-wider text-[#0088cc]',
  title: 'text-lg font-extrabold text-[#093b6e]',
  label: 'mb-1 block text-[11px] font-bold text-slate-600',
  input: 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#1d2649] shadow-inner focus:border-[#0088cc] focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20',
  btnPrimary: 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0088cc] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0099e6]',
  btnGold: 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#ffc91b] px-3.5 py-2 text-xs font-extrabold text-[#093b6e] shadow-sm transition hover:brightness-105',
  btnOutline: 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-[#f8fafd] px-3 py-1.5 text-xs font-semibold text-[#1d2649] transition hover:border-[#0088cc] hover:text-[#093b6e]',
  btnDanger: 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-500',
  subBox: 'rounded-xl border border-[#dadff1] bg-[#f8fafd] p-3.5',
};

function optionCardCls(active) {
  return `w-full rounded-xl border p-3 text-left transition ${active
      ? 'border-[#0088cc] bg-[#edeff8] ring-1 ring-[#0088cc]/30'
      : 'border-[#dadff1] bg-[#f8fafd] hover:border-[#919fd4]'
    }`;
}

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
    umkmTag: 'PRODUK UNGGULAN DESA',
    umkmLocation: 'Desa Tobadak • 08.00–17.00 WITA',
    umkmCta: 'Pesan / Info Lengkap di Kantor Desa',
    agendaTime: '08.00 WITA – Selesai',
    agendaLocation: 'Balai Desa Tobadak',
    agendaInvite: 'Terbuka untuk Seluruh Warga Desa',
    greetingMoment: '',
    greetingSign: 'Kepala Desa & Perangkat Desa Tobadak',
    greetingHope: '',
  };
}

function buildActivitySlideInfo(slideIndex) {
  const shortVillage = (state.brandKit?.villageName || 'Desa Tobadak').replace(/^Pemerintah\s+/i, '');
  const slide0 = state.carousel?.slides?.[0];
  const topic = (
    state.manualTitle?.trim() ||
    (slide0 && !/^Informasi & Layanan Terbaru/i.test(slide0.title || '') ? slide0.title : '') ||
    state.poster?.title ||
    `Kegiatan ${shortVillage}`
  ).trim();
  const rawDesc = (
    state.manualContent?.trim() ||
    state.aiContent?.newsSummary ||
    (slide0 && !/^Geser untuk melihat poin-poin/i.test(slide0.subtitle || '') ? slide0.subtitle : '') ||
    state.poster?.subtitle ||
    ''
  ).replace(/\s+/g, ' ').trim();
  const loc = (state.poster?.agendaLocation || `Kantor ${shortVillage}`).trim();
  const dateLabel = state.poster?.dateLabel || todayFormatted();
  const sentences = rawDesc
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 16);

  const aiSlide = state.aiContent?.carouselConcept?.slides?.[slideIndex];
  if (slideIndex >= 1 && aiSlide && (aiSlide.title || aiSlide.subtitle)) {
    return {
      badgeText: aiSlide.badgeText || `KEGIATAN • 0${slideIndex + 1}`,
      title: aiSlide.title || `Detail ${topic}`,
      subtitle: aiSlide.subtitle || rawDesc,
    };
  }

  const presets = [
    {
      badgeText: 'DETAIL KEGIATAN',
      title: 'Pelaksanaan & Fokus Kegiatan',
      subtitle: sentences[0] || `Dokumentasi pelaksanaan ${topic} di ${loc} (${dateLabel}) sebagai wujud pelayanan aktif jajaran ${shortVillage}.`,
    },
    {
      badgeText: 'POIN PENTING',
      title: 'Sinergi & Koordinasi Tim',
      subtitle: sentences[1] || `Perangkat ${shortVillage} memperkuat koordinasi, evaluasi program kerja, serta kesiapan layanan publik bagi warga.`,
    },
    {
      badgeText: 'MANFAAT WARGA',
      title: 'Tindak Lanjut & Harapan',
      subtitle: sentences[2] || `Hasil kegiatan ${shortVillage} ini ditindaklanjuti untuk mempercepat administrasi, pembangunan, dan kesejahteraan masyarakat.`,
    },
    {
      badgeText: 'DOKUMENTASI',
      title: 'Komitmen Pelayanan Desa',
      subtitle: sentences[3] || `Dokumentasi kegiatan kantor ${shortVillage} terus dibagikan secara transparan agar warga mengetahui perkembangan program desa.`,
    },
    {
      badgeText: 'KOLABORASI',
      title: 'Dukungan & Partisipasi Warga',
      subtitle: sentences[4] || `Mari bersama mendukung setiap langkah pembangunan ${shortVillage}. Simpan dan bagikan informasi kegiatan ini ke warga sekitar.`,
    },
  ];
  const pick = presets[(Math.max(1, slideIndex) - 1) % presets.length];
  return {
    badgeText: pick.badgeText,
    title: pick.title,
    subtitle: pick.subtitle.slice(0, 195),
  };
}

function isPlaceholderCarouselText(slide) {
  if (!slide) return true;
  const t = (slide.title || '').trim();
  const s = (slide.subtitle || '').trim();
  return (
    !t ||
    !s ||
    /^Informasi & Layanan Terbaru/i.test(t) ||
    /^Ringkasan Informasi untuk Warga$/i.test(t) ||
    /^Bagikan & Ikuti Info Resmi Desa$/i.test(t) ||
    /^Poin Informasi \d+$/i.test(t) ||
    /^Tulis ringkasan atau detail informasi/i.test(s) ||
    /^Isi poin informasi penting/i.test(s)
  );
}

function syncCarouselActivityInfo(force = false) {
  if (!state.carousel?.slides?.length) return;
  const dateLabel = state.poster?.dateLabel || todayFormatted();
  const topic = (state.manualTitle?.trim() || state.poster?.title || '').trim();
  const lead = (state.manualContent?.trim() || state.poster?.subtitle || '').trim();
  state.carousel.slides.forEach((slide, idx) => {
    slide.dateLabel = slide.dateLabel || dateLabel;
    if (idx === 0) {
      if ((force || isPlaceholderCarouselText(slide)) && topic && !/^Informasi & Layanan Terbaru/i.test(topic)) {
        slide.title = topic;
        if (lead) slide.subtitle = lead.slice(0, 150);
      }
      return;
    }
    if (force || isPlaceholderCarouselText(slide)) {
      const info = buildActivitySlideInfo(idx);
      slide.badgeText = info.badgeText;
      slide.title = info.title;
      slide.subtitle = info.subtitle;
    }
  });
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
        badgeText: 'KEGIATAN DESA',
        title: 'Informasi & Layanan Terbaru Desa Tobadak',
        subtitle: 'Geser untuk melihat dokumentasi & informasi tambahan kegiatan kantor desa →',
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      },
      {
        id: 'carousel-init-2',
        templateId: tplId,
        badgeText: 'DETAIL KEGIATAN',
        title: 'Pelaksanaan & Fokus Kegiatan',
        subtitle: 'Dokumentasi pelaksanaan kegiatan kantor Desa Tobadak sebagai wujud pelayanan aktif dan tata kelola pemerintahan yang transparan.',
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      },
      {
        id: 'carousel-init-3',
        templateId: tplId,
        badgeText: 'TINDAK LANJUT',
        title: 'Sinergi & Manfaat untuk Warga',
        subtitle: 'Setiap agenda kegiatan diarahkan untuk memperkuat koordinasi perangkat desa dan meningkatkan kualitas layanan masyarakat.',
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
    tpl.category === 'Ucapan / Hari Besar' ||
    tpl.layout === 'ucapan-nasional' ||
    tpl.layout === 'idul-fitri' ||
    tpl.layout === 'natal-elegan' ||
    tpl.layout === 'natal-hangat' ||
    tpl.layout === 'tahun-baru' ||
    tpl.layout === 'hari-guru' ||
    tpl.layout === 'hari-nyepi' ||
    tpl.layout === 'hut-ri' ||
    tpl.layout === 'sumpah-pemuda' ||
    tpl.layout === 'hari-ibu');

const state = {
  authChecking: true,
  authUser: null,
  authMode: 'login',
  authError: '',
  authBusy: false,

  sessionId: getOrCreateSessionId(),
  step: 'goal',
  contentGoal: 'paket',
  designMode: 'single',
  templateDir: 'master',

  brandKit: structuredClone(INITIAL_BRAND_KIT),
  settings: structuredClone(INITIAL_SETTINGS),
  templates: structuredClone(DEFAULT_TEMPLATES_FALLBACK),
  openModal: null,
  pendingBrandLogos: { regencyLogo: '', villageLogo: '' },

  sourceTab: 'crawl',
  crawling: false,
  crawlMethod: '',
  crawlError: '',
  crawledArticles: [],
  selectedArticle: null,
  manualTitle: '',
  manualDate: new Date().toISOString().slice(0, 10),
  manualContent: '',
  manualPhoto: '',
  manualPhotos: [],
  leaderName: 'Kepala Desa Tobadak',
  tone: 'informatif-ramah',
  generating: false,
  genError: '',
  aiContent: null,
  copiedKey: null,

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
        umkmTag: slide.umkmTag ?? state.poster.umkmTag,
        umkmLocation: slide.umkmLocation ?? state.poster.umkmLocation,
        umkmCta: slide.umkmCta ?? state.poster.umkmCta,
        agendaTime: slide.agendaTime ?? state.poster.agendaTime,
        agendaLocation: slide.agendaLocation ?? state.poster.agendaLocation,
        agendaInvite: slide.agendaInvite ?? state.poster.agendaInvite,
        greetingMoment: slide.greetingMoment ?? state.poster.greetingMoment,
        greetingSign: slide.greetingSign ?? state.poster.greetingSign,
        greetingHope: slide.greetingHope ?? state.poster.greetingHope,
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
    const globalKeys = ['platform', 'fontFamily', 'primaryColor', 'accentColor', 'overlayOpacity', 'showHeader', 'showFooter', 'showWatermark'];
    for (const k of globalKeys) {
      if (k in patch) state.poster[k] = patch[k];
    }
    const slide = state.carousel.slides[getSafeSlideIdx()];
    if (slide) {
      const slideKeys = ['templateId', 'badgeText', 'title', 'subtitle', 'dateLabel', 'photoUrl', 'photoOffsetX', 'photoOffsetY', 'photoZoom', 'umkmTag', 'umkmLocation', 'umkmCta', 'agendaTime', 'agendaLocation', 'agendaInvite', 'greetingMoment', 'greetingSign', 'greetingHope'];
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
      ? { current: getSafeSlideIdx() + 1, total: state.carousel.slides.length, showSlideNumber: state.carousel.showSlideNumber }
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
  authFetch(`/api/session/${encodeURIComponent(state.sessionId)}`, { method: 'DELETE' }).catch(() => { });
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
  state.manualPhotos = [];
  state.poster = createInitialPoster(state.brandKit, state.settings);
  state.designMode = 'single';
  state.carousel = createInitialCarousel(state.brandKit);
  state.reels = createInitialReels();
  state.reelsBlob = null;
  state.reelsPlaying = false;
  state.sessionExpiresAt = Date.now() + (state.settings.sessionTtlMinutes || 60) * 60 * 1000;
  state.minutesLeft = state.settings.sessionTtlMinutes || 60;
  state.step = 'goal';
  render();
  if (auto) {
    alert('Batas waktu sesi sementara berakhir. Semua data sementara telah dibersihkan.');
  }
}

// ============================================================================
// VIEW TEMPLATES (Tailwind CSS)
// ============================================================================
function renderLoginView() {
  return `
    <div class="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#093b6e] to-[#052240] p-5">
      <div class="w-full max-w-md rounded-2xl border-t-4 border-t-[#ffc91b] bg-white p-7 shadow-2xl">
        <div class="mb-5 flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ffc91b] text-lg font-extrabold text-[#093b6e] shadow">★</div>
          <div>
            <h1 class="text-lg font-extrabold text-[#093b6e]">Studio Konten Desa Tobadak</h1>
            <p class="text-xs text-slate-500">Masuk untuk mulai produksi konten media sosial desa</p>
          </div>
        </div>

        <div class="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button type="button" class="rounded-lg py-2 text-xs font-bold transition ${state.authMode === 'login' ? 'bg-[#0088cc] text-white shadow' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="auth-mode" data-mode="login">Masuk</button>
          <button type="button" class="rounded-lg py-2 text-xs font-bold transition ${state.authMode === 'register' ? 'bg-[#0088cc] text-white shadow' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="auth-mode" data-mode="register">Daftar Operator</button>
        </div>

        ${state.authError ? `<div class="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">${escapeHtml(state.authError)}</div>` : ''}

        <form id="auth-form" class="space-y-3">
          ${state.authMode === 'register'
      ? `
            <div>
              <label class="${cls.label}">Nama Lengkap</label>
              <input class="${cls.input}" name="name" placeholder="Nama operator desa" required />
            </div>
            <div>
              <label class="${cls.label}">Username</label>
              <input class="${cls.input}" name="username" placeholder="operator_tobadak" required />
            </div>
            <div>
              <label class="${cls.label}">Email</label>
              <input class="${cls.input}" type="email" name="email" placeholder="admin@tobadak.desa.id" required />
            </div>
          `
      : `
            <div>
              <label class="${cls.label}">Username atau Email</label>
              <input class="${cls.input}" name="identifier" placeholder="admin atau email" required />
            </div>
          `
    }
          <div>
            <label class="${cls.label}">Password</label>
            <input class="${cls.input}" type="password" name="password" placeholder="••••••••" required />
          </div>
          <button type="submit" class="w-full rounded-xl bg-[#0088cc] py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#0099e6]" ${state.authBusy ? 'disabled' : ''}>
            ${state.authBusy ? 'Memproses...' : state.authMode === 'login' ? 'Masuk ke Studio' : 'Daftar &amp; Masuk'}
          </button>
        </form>
      </div>
    </div>
  `;
}

const CONTENT_GOALS = [
  { id: 'poster', title: 'Single Konten / Feed', desc: '1 desain PNG/JPG + Caption IG & FB' },
  { id: 'carousel', title: 'Konten Carousel', desc: 'Multi-slide (2–10 gambar) untuk IG & FB' },
  { id: 'reels', title: 'Video Reels', desc: 'Slideshow MP4 vertikal + Intro/Outro' },
  { id: 'paket', title: 'Paket Lengkap', desc: 'Konten + Reels + Caption dalam 1 ZIP' },
];

const MAX_CAROUSEL_PHOTOS = 10;

// Terapkan foto dari form sumber ke desain (single, carousel, reels) tanpa perlu Generate AI ulang.
// prevPhotos = daftar foto sebelumnya, untuk mengenali slide yang masih memakai foto lama dari form.
function applySourcePhotos(prevPhotos = []) {
  const photos = state.manualPhotos;
  const main = photos[0] || state.selectedArticle?.imageUrl || '';
  state.manualPhoto = main;
  const wasFromForm = (url) => !url || prevPhotos.includes(url);
  const resetPhoto = (obj, url) => {
    if (obj.photoUrl === url) return;
    obj.photoUrl = url;
    obj.photoOffsetX = 0;
    obj.photoOffsetY = 0;
    obj.photoZoom = 1;
  };

  if (wasFromForm(state.poster.photoUrl)) resetPhoto(state.poster, main);

  const slides = state.carousel.slides;
  if (state.contentGoal === 'carousel' && photos.length) {
    const baseTplId = slides[0]?.templateId || state.poster.templateId || 'pemdes-editorial';
    const dateLabel = state.poster.dateLabel || todayFormatted();
    while (slides.length < Math.min(photos.length, MAX_CAROUSEL_PHOTOS)) {
      const idx = slides.length;
      const info = buildActivitySlideInfo(idx);
      slides.push({
        id: `slide-${Date.now()}-${idx}`,
        templateId: baseTplId,
        badgeText: info.badgeText,
        title: info.title,
        subtitle: info.subtitle,
        dateLabel,
        photoUrl: '',
        photoOffsetX: 0,
        photoOffsetY: 0,
        photoZoom: 1,
      });
    }
  }
  slides.forEach((s, idx) => {
    if (idx < photos.length && state.contentGoal === 'carousel') resetPhoto(s, photos[idx]);
    else if (wasFromForm(s.photoUrl)) resetPhoto(s, main);
  });

  state.reels.slides.forEach((s, idx) => {
    if (s.mediaType && s.mediaType !== 'image') return;
    if (!s.mediaUrl || prevPhotos.includes(s.mediaUrl)) s.mediaUrl = photos[idx] || main;
  });
  state.reelsBlob = null;
}

function renderSourcePhotoPreview() {
  const multi = state.contentGoal === 'carousel';
  const all = state.manualPhotos.length ? state.manualPhotos : state.manualPhoto ? [state.manualPhoto] : [];
  const photos = multi ? all : all.slice(0, 1);
  if (!photos.length) return '';
  const fromArticle = !state.manualPhotos.length;
  return `
    <div class="${cls.subBox}">
      <div class="mb-2 text-[11px] font-semibold text-slate-500">
        ${multi && !fromArticle ? `Foto Slide Carousel (${photos.length}) • urutan foto = urutan slide` : fromArticle ? 'Foto dari artikel' : 'Foto Utama'}
      </div>
      <div class="flex flex-wrap gap-2">
        ${photos
      .map(
        (url, i) => `
          <div class="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <img src="${escapeHtml(url)}" alt="Foto ${i + 1}" class="h-full w-full object-cover" />
            ${multi && !fromArticle ? `<span class="absolute left-1 top-1 rounded bg-[#093b6e]/80 px-1.5 text-[10px] font-bold text-white">${i + 1}</span>` : ''}
            ${fromArticle ? '' : `<button type="button" title="Hapus foto" class="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[11px] font-bold text-white shadow" data-action="remove-src-photo" data-idx="${i}">×</button>`}
          </div>
        `
      )
      .join('')}
      </div>
    </div>
  `;
}

function renderStep0Goal() {
  return `
    <div class="${cls.card}">
      <div class="${cls.cardHeader}">
        <div>
          <span class="${cls.eyebrow}">Langkah 1</span>
          <h2 class="${cls.title}">Pilih Jenis Konten</h2>
        </div>
        <span class="rounded-full border border-[#dadff1] bg-[#f8fafd] px-3 py-1 text-[11px] font-semibold text-slate-600">Sesi Sementara • Tidak Disimpan ke DB</span>
      </div>
      <p class="mb-4 text-xs text-slate-500">Tentukan dulu konten apa yang ingin dibuat. Setelah memilih, Anda akan diarahkan ke pemilihan sumber konten.</p>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        ${CONTENT_GOALS.map(
    (g) => `
          <button type="button" class="${optionCardCls(state.contentGoal === g.id)}" data-action="set-goal" data-goal="${g.id}">
            <div class="text-sm font-bold text-[#093b6e]">${g.title}</div>
            <div class="mt-1 text-xs text-slate-500">${g.desc}</div>
          </button>
        `
  ).join('')}
      </div>
    </div>
  `;
}

function renderStep1Source() {
  const rawWebsite = state.brandKit.websiteUrl || 'www.tobadak.desa.id';
  const targetCrawlUrl = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;
  const activeGoal = CONTENT_GOALS.find((g) => g.id === state.contentGoal) || CONTENT_GOALS[0];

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
    <div class="space-y-6">
      <div class="${cls.card} flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="text-[11px] font-semibold text-slate-500">Jenis Konten Dipilih</div>
          <div class="text-sm font-extrabold text-[#093b6e]">${activeGoal.title}</div>
          <div class="text-xs text-slate-500">${activeGoal.desc}</div>
        </div>
        <button type="button" class="${cls.btnOutline}" data-action="go-step" data-step="goal">← Ganti Jenis Konten</button>
      </div>

      <div class="grid gap-6 lg:grid-cols-12">
        <div class="${cls.card} space-y-4 lg:col-span-6">
          <div class="${cls.cardHeader}">
            <div>
              <span class="${cls.eyebrow}">Langkah 2</span>
              <h2 class="${cls.title}">Sumber Konten</h2>
            </div>
            <div class="inline-flex rounded-xl border border-[#dadff1] bg-[#f8fafd] p-1">
              <button type="button" class="rounded-lg px-3 py-1.5 text-xs font-bold transition ${state.sourceTab === 'crawl' ? 'bg-[#0088cc] text-white shadow-sm' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="source-tab" data-tab="crawl">Radar Berita</button>
              <button type="button" class="rounded-lg px-3 py-1.5 text-xs font-bold transition ${state.sourceTab === 'manual' ? 'bg-[#0088cc] text-white shadow-sm' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="source-tab" data-tab="manual">Input Manual</button>
              <button type="button" class="rounded-lg px-3 py-1.5 text-xs font-bold transition ${state.sourceTab === 'ucapan' ? 'bg-[#0088cc] text-white shadow-sm' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="source-tab" data-tab="ucapan">Ucapan / Hari Besar</button>
            </div>
          </div>

          ${state.sourceTab === 'crawl'
      ? `
            <div class="${cls.subBox} flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="text-[11px] font-semibold text-slate-500">Sumber Website Desa Otomatis</div>
                <div class="text-sm font-extrabold text-[#093b6e]">${escapeHtml(targetCrawlUrl.replace(/^https?:\/\//, ''))}</div>
              </div>
              <button type="button" class="${cls.btnPrimary}" data-action="run-radar" ${state.crawling ? 'disabled' : ''}>
                ${state.crawling
          ? `<span class="inline-flex items-center gap-2">
                      <svg class="h-3.5 w-3.5 animate-spin text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                      </svg>
                      <span>Menjalankan Radar...</span>
                    </span>`
          : 'Jalankan Radar'}
              </button>
            </div>

            ${state.crawling
          ? `
              <div class="rounded-xl border border-[#0088cc]/25 bg-sky-50/70 p-3.5">
                <div class="flex items-center gap-3">
                  <div class="relative flex h-8 w-8 shrink-0 items-center justify-center">
                    <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#0088cc]/40"></span>
                    <span class="relative inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0088cc]">
                      <span class="h-1.5 w-1.5 rounded-full bg-white"></span>
                    </span>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-bold text-[#093b6e]">Radar sedang memindai artikel terbaru...</div>
                    <div class="truncate text-[11px] text-slate-500">Mengambil berita dari ${escapeHtml(targetCrawlUrl.replace(/^https?:\/\//, ''))}</div>
                  </div>
                </div>
                <div class="mt-3 space-y-2 animate-pulse">
                  <div class="rounded-lg border border-sky-200/70 bg-white/80 p-2.5">
                    <div class="h-3 w-3/4 rounded bg-slate-200"></div>
                    <div class="mt-1.5 h-2.5 w-1/2 rounded bg-slate-100"></div>
                  </div>
                  <div class="rounded-lg border border-sky-200/70 bg-white/80 p-2.5">
                    <div class="h-3 w-2/3 rounded bg-slate-200"></div>
                    <div class="mt-1.5 h-2.5 w-5/12 rounded bg-slate-100"></div>
                  </div>
                </div>
              </div>
            `
          : ''
        }

            ${state.crawlError ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">${escapeHtml(state.crawlError)}</div>` : ''}
            ${!state.crawling && state.crawlMethod ? `<div class="text-xs font-bold text-emerald-700">Sumber: ${escapeHtml(state.crawlMethod)} (${state.crawledArticles.length} artikel)</div>` : ''}

            ${!state.crawling
          ? `<div class="max-h-64 space-y-2 overflow-y-auto pr-1">
              ${state.crawledArticles
            .map(
              (art) => `
                <button type="button" class="${optionCardCls(state.selectedArticle?.id === art.id)}" data-action="pick-article" data-id="${escapeHtml(art.id)}">
                  <div class="text-xs font-bold text-[#093b6e]">${escapeHtml(art.title)}</div>
                  <div class="mt-1 text-[11px] text-slate-500">${escapeHtml(art.date || '')} • ${escapeHtml((art.excerpt || '').slice(0, 110))}</div>
                </button>
              `
            )
            .join('')}
            </div>`
          : ''}
          `
      : ''
    }

          ${state.sourceTab === 'ucapan'
      ? `
            <div class="space-y-3">
              <div class="flex flex-wrap gap-1.5">
                ${COMMEMORATIVE_PRESETS.map(
        (p, i) => `
                  <button type="button" class="${cls.btnOutline}" data-action="pick-preset" data-idx="${i}">${escapeHtml(p.label)}</button>
                `
      ).join('')}
              </div>
              <div>
                <label class="${cls.label}">Nama Tokoh / Pengucap</label>
                <input class="${cls.input}" id="src-leader" value="${escapeHtml(state.leaderName)}" />
              </div>
            </div>
          `
      : ''
    }

          <div>
            <label class="${cls.label}">${state.sourceTab === 'ucapan' ? 'Nama Peringatan / Hari Besar' : 'Judul Materi / Berita'}</label>
            <input class="${cls.input}" id="src-title" value="${escapeHtml(state.manualTitle)}" placeholder="Tulis judul berita atau ucapan..." />
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${cls.label}">Tanggal</label>
              <input type="date" class="${cls.input}" id="src-date" value="${escapeHtml(state.manualDate)}" />
            </div>
            <div>
              <label class="${cls.label}">Gaya Bahasa AI</label>
              <select class="${cls.input}" id="src-tone">
                <option value="informatif-ramah" ${state.tone === 'informatif-ramah' ? 'selected' : ''}>Informatif &amp; Ramah</option>
                <option value="resmi-formal" ${state.tone === 'resmi-formal' ? 'selected' : ''}>Resmi Pemerintah</option>
                <option value="ucapan-hangat" ${state.tone === 'ucapan-hangat' ? 'selected' : ''}>Ucapan &amp; Apresiasi</option>
                <option value="antusias-promosi" ${state.tone === 'antusias-promosi' ? 'selected' : ''}>Promosi UMKM / Wisata</option>
              </select>
            </div>
          </div>

          <div>
            <label class="${cls.label}">${state.sourceTab === 'ucapan' ? 'Pesan / Doa Ucapan' : 'Isi Materi / Ringkasan'}</label>
            <textarea class="${cls.input}" rows="4" id="src-content" placeholder="Tulis materi kegiatan atau pilih dari Radar Berita...">${escapeHtml(state.manualContent)}</textarea>
          </div>

          ${renderSourcePhotoPreview()}

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            ${(() => {
      const multi = state.contentGoal === 'carousel';
      const full = multi && state.manualPhotos.length >= MAX_CAROUSEL_PHOTOS;
      const label = multi
        ? (state.manualPhotos.length ? `+ Tambah Foto Slide (${state.manualPhotos.length}/${MAX_CAROUSEL_PHOTOS})` : `Upload Foto Slide (maks. ${MAX_CAROUSEL_PHOTOS})`)
        : (state.manualPhoto ? 'Ganti Foto Utama' : 'Upload Foto (Sementara)');
      return `
            <label class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-[#f8fafd] px-3.5 py-2 text-xs font-semibold text-[#093b6e] transition ${full ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-[#0088cc]'}">
              ${label}
              <input type="file" accept="image/*" id="src-photo" class="hidden" ${multi ? 'multiple' : ''} ${full ? 'disabled' : ''} />
            </label>`;
    })()}
            <button type="button" class="${cls.btnPrimary} px-5 py-2.5 text-sm" data-action="generate-ai" ${state.generating ? 'disabled' : ''}>
              ${state.generating ? 'Menghasilkan...' : '✨ Generate AI'}
            </button>
          </div>

          ${state.genError ? `<div class="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">${escapeHtml(state.genError)}</div>` : ''}
        </div>

        <div class="${cls.card} flex flex-col lg:col-span-6">
          <div class="${cls.cardHeader}">
            <div>
              <span class="${cls.eyebrow}">AI Content Writer</span>
              <h2 class="${cls.title}">Hasil Generate Naskah &amp; Caption</h2>
            </div>
            ${state.aiContent?.provider ? `<span class="rounded-full bg-[#e0f2fe] px-3 py-1 text-xs font-bold text-[#0369a1]">${escapeHtml(state.aiContent.provider)}</span>` : ''}
          </div>

          ${!state.aiContent
      ? `
            <div class="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#f8fafd] p-8 text-center">
              <div class="text-sm font-bold text-[#093b6e]">Belum ada konten yang di-generate</div>
              <div class="mt-1 max-w-sm text-xs text-slate-500">Pilih artikel dari Radar Berita atau isi materi manual di sebelah kiri, lalu klik <strong>Generate AI</strong>.</div>
            </div>
          `
      : `
            <div class="space-y-3">
              ${aiFields
        .map(
          (f) => `
                <div>
                  <div class="mb-1 flex items-center justify-between">
                    <label class="text-xs font-bold text-slate-600">${f.label}</label>
                    <button type="button" class="text-xs font-bold text-[#0088cc] hover:underline" data-action="copy-ai" data-key="${f.key}">
                      ${state.copiedKey === f.key ? '✓ Disalin' : 'Salin'}
                    </button>
                  </div>
                  <textarea class="${cls.input}" rows="${f.rows}" data-ai-field="${f.key}">${escapeHtml(state.aiContent[f.key] || '')}</textarea>
                </div>
              `
        )
        .join('')}
              <div class="flex justify-end pt-2">
                <button type="button" class="${cls.btnPrimary} px-5 py-2.5 text-sm" data-action="go-step" data-step="design">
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
    <div>
      <label class="${cls.label}">Mode Desain Konten</label>
      <div class="grid gap-2 sm:grid-cols-3">
        ${modes
      .map(
        (m) => `
          <button type="button" class="${optionCardCls(state.designMode === m.id)}" data-action="design-mode" data-mode="${m.id}">
            <div class="text-xs font-bold text-[#093b6e]">${m.title}</div>
            <div class="text-[11px] text-slate-500">${m.desc}</div>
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
    <div class="space-y-6">
      <div class="${cls.card}">${renderModeSwitcher()}</div>
      <div class="grid items-start gap-6 lg:grid-cols-12">
        <div class="${cls.card} space-y-4 lg:col-span-6">
          <div class="${cls.cardHeader}">
            <div>
              <span class="${cls.eyebrow}">Reels Generator</span>
              <h2 class="${cls.title}">Editor Video Vertikal (9:16)</h2>
            </div>
            <button type="button" class="${cls.btnPrimary}" data-action="reels-add-slide">+ Slide</button>
          </div>

          <div>
            <label class="${cls.label}">Gaya Template Reels</label>
            <div class="grid grid-cols-3 gap-2">
              ${[
      { id: 'berita-cepat', label: 'Berita Cepat' },
      { id: 'sorotan-kegiatan', label: 'Sorotan Kegiatan' },
      { id: 'pengumuman-singkat', label: 'Pengumuman' },
    ]
      .map(
        (t) => `
                <button type="button" class="${optionCardCls(state.reels.templateStyle === t.id)}" data-action="reels-style" data-style="${t.id}">
                  <div class="text-xs font-bold text-[#093b6e]">${t.label}</div>
                </button>
              `
      )
      .join('')}
            </div>
          </div>

          <div class="flex flex-wrap gap-5 text-xs font-semibold text-[#1d2649]">
            <label class="flex items-center gap-2"><input type="checkbox" class="accent-[#0088cc]" id="reels-show-intro" ${state.reels.showIntro ? 'checked' : ''} /> Tampilkan Intro</label>
            <label class="flex items-center gap-2"><input type="checkbox" class="accent-[#0088cc]" id="reels-show-outro" ${state.reels.showOutro ? 'checked' : ''} /> Tampilkan Outro</label>
          </div>

          ${state.reels.showIntro
      ? `<div><label class="${cls.label}">Teks Intro Hook</label><input class="${cls.input}" id="reels-intro-hook" value="${escapeHtml(state.reels.introHook)}" /></div>`
      : ''
    }
          ${state.reels.showOutro
      ? `<div><label class="${cls.label}">Teks Outro CTA</label><input class="${cls.input}" id="reels-outro-cta" value="${escapeHtml(state.reels.outroCta)}" /></div>`
      : ''
    }

          <label class="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#f8fafd] px-3 py-3 text-xs font-bold text-[#093b6e] transition hover:border-[#0088cc]">
            + Upload Foto / Video ke Slide Reels
            <input type="file" accept="image/*,video/*" multiple id="reels-upload-multi" class="hidden" />
          </label>

          <div class="space-y-3">
            ${state.reels.slides
      .map(
        (s, i) => `
              <div class="${cls.subBox} space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" class="${i === state.reelsPreviewIdx ? cls.btnPrimary : cls.btnOutline}" data-action="reels-select-slide" data-idx="${i}">
                    Slide ${i + 1} (${s.durationSec}d)
                  </button>
                  <div class="flex gap-1.5">
                    <label class="${cls.btnOutline} cursor-pointer">
                      Ganti Media
                      <input type="file" accept="image/*,video/*" data-reels-replace="${escapeHtml(s.id)}" class="hidden" />
                    </label>
                    <button type="button" class="${cls.btnDanger}" data-action="reels-del-slide" data-id="${escapeHtml(s.id)}" ${state.reels.slides.length <= 1 ? 'disabled' : ''}>Hapus</button>
                  </div>
                </div>
                <input class="${cls.input}" data-reels-field="headline" data-id="${escapeHtml(s.id)}" value="${escapeHtml(s.headline)}" placeholder="Judul slide" />
                <div class="grid grid-cols-3 gap-2">
                  <input class="${cls.input} col-span-2" data-reels-field="subtitle" data-id="${escapeHtml(s.id)}" value="${escapeHtml(s.subtitle)}" placeholder="Subjudul slide" />
                  <input type="number" min="2" max="10" class="${cls.input}" data-reels-field="durationSec" data-id="${escapeHtml(s.id)}" value="${Number(s.durationSec || 4)}" />
                </div>
              </div>
            `
      )
      .join('')}
          </div>
        </div>

        <div class="${cls.card} space-y-4 lg:sticky lg:top-28 lg:col-span-6">
          <div class="${cls.cardHeader}">
            <div>
              <span class="${cls.eyebrow}">Live Preview 9:16</span>
              <h2 class="${cls.title}">Preview Video Reels</h2>
            </div>
            <div class="flex gap-2">
              <button type="button" class="${cls.btnOutline}" data-action="reels-toggle-play">
                ${state.reelsPlaying ? '⏸ Jeda' : '▶ Putar Preview'}
              </button>
              <button type="button" class="${cls.btnPrimary}" data-action="reels-export" ${state.reelsExporting ? 'disabled' : ''}>
                ${state.reelsExporting ? `Render ${state.reelsProgress}%` : 'Export MP4'}
              </button>
            </div>
          </div>

          <div class="relative mx-auto flex aspect-[9/16] w-full max-w-[300px] flex-col justify-between overflow-hidden rounded-3xl border-4 border-slate-800 bg-slate-950 shadow-2xl" style="background:linear-gradient(160deg, ${escapeHtml(state.brandKit.colors.primary)}, ${escapeHtml(state.brandKit.colors.secondary)});font-family:'${escapeHtml(state.brandKit.fontFamily || 'Open Sans')}',sans-serif">
            ${activeSlide?.mediaUrl
      ? activeSlide.mediaType === 'video'
        ? `<video src="${escapeHtml(activeSlide.mediaUrl)}" autoplay loop muted playsinline class="absolute inset-0 h-full w-full object-cover"></video>`
        : `<img src="${escapeHtml(resolveCorsSafeImageUrl(activeSlide.mediaUrl))}" alt="" class="absolute inset-0 h-full w-full object-cover" />`
      : ''
    }
            <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>
            <div class="relative z-10 m-2.5 flex items-center justify-between gap-2">
              <div class="flex items-center gap-1">
                ${state.brandKit.regencyLogo ? `<img src="${escapeHtml(state.brandKit.regencyLogo)}" alt="" class="h-5 w-5 object-contain drop-shadow" />` : ''}
                ${state.brandKit.villageLogo ? `<img src="${escapeHtml(state.brandKit.villageLogo)}" alt="" class="h-5 w-5 object-contain drop-shadow" />` : ''}
              </div>
              <div class="flex items-center gap-1.5">
                <svg viewBox="0 0 6 44" class="h-[22px] w-[3px] shrink-0 overflow-visible" style="filter:drop-shadow(0 0 4px ${escapeHtml(state.brandKit.colors.accent)})">
                  <path d="M0,3 A3,3 0 0 1 6,3 L6,17 L0,21.5 Z" fill="#ffffff" />
                  <path d="M0,26.5 L6,22 L6,41 A3,3 0 0 1 0,41 Z" fill="${escapeHtml(state.brandKit.colors.accent)}" />
                </svg>
                <div>
                  <div class="text-[9px] font-extrabold uppercase leading-none text-white">PEMERINTAH</div>
                  <div class="mt-0.5 text-[8px] font-semibold uppercase leading-none text-slate-100">${escapeHtml(state.brandKit.villageName.replace(/^Pemerintah\s+/i, ''))}</div>
                </div>
              </div>
            </div>
            <div class="relative z-10 p-4">
              <div class="border-l-4 pl-3" style="border-color:${escapeHtml(state.brandKit.colors.accent)}">
                <div class="text-base font-extrabold leading-tight text-white">${escapeHtml(activeSlide?.headline || 'Judul Slide Reels')}</div>
                <div class="mt-1 text-xs text-slate-200">${escapeHtml(activeSlide?.subtitle || 'Subtitle informasi desa')}</div>
              </div>
              <div class="mt-3 flex gap-1">
                ${state.reels.slides
      .map(
        (_, i) =>
          `<div class="h-1 flex-1 rounded-full ${i === state.reelsPreviewIdx ? 'bg-emerald-400' : 'bg-white/30'}"></div>`
      )
      .join('')}
              </div>
            </div>
          </div>

          ${state.reelsExporting
      ? `<div class="text-center text-xs font-semibold text-[#093b6e]">${escapeHtml(state.reelsStatus)} (${state.reelsProgress}%)</div>`
      : state.reelsBlob
        ? `<div class="text-center text-xs font-bold text-emerald-700">Video siap (${(state.reelsBlob.size / 1024 / 1024).toFixed(2)} MB • ${state.reelsExt.toUpperCase()})</div>`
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
  const masterTemplates = state.templates.filter((t) => !isHolidayTemplate(t) || t.inMasterDir);
  const holidayTemplates = state.templates.filter(isHolidayTemplate);
  const visibleTemplates = state.templateDir === 'ucapan' ? holidayTemplates : masterTemplates;

  return `
    <div class="grid items-start gap-6 lg:grid-cols-12">
      <div class="${cls.card} space-y-5 lg:col-span-5">
        <div class="${cls.cardHeader}">
          <div>
            <span class="${cls.eyebrow}">Design Konten</span>
            <h2 class="${cls.title}">Editor Konten</h2>
          </div>
          <button type="button" class="${cls.btnOutline}" data-action="save-master">Simpan Master</button>
        </div>

        ${renderModeSwitcher()}

        ${state.designMode === 'carousel'
      ? `
          <div class="${cls.subBox} space-y-3 border-[#0088cc]/30">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong class="text-xs text-[#093b6e]">Slide Carousel (${safeIdx + 1} / ${state.carousel.slides.length})</strong>
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" class="${cls.btnOutline} px-2 py-1" data-action="car-move" data-dir="-1" ${safeIdx === 0 ? 'disabled' : ''}>◀</button>
                <button type="button" class="${cls.btnOutline} px-2 py-1" data-action="car-move" data-dir="1" ${safeIdx >= state.carousel.slides.length - 1 ? 'disabled' : ''}>▶</button>
                <button type="button" class="${cls.btnOutline} px-2.5 py-1" data-action="car-dup" ${state.carousel.slides.length >= 10 ? 'disabled' : ''}>Duplikat</button>
                <button type="button" class="${cls.btnDanger} px-2.5 py-1" data-action="car-del" ${state.carousel.slides.length <= 1 ? 'disabled' : ''}>Hapus</button>
                <button type="button" class="${cls.btnPrimary} px-2.5 py-1" data-action="car-add" ${state.carousel.slides.length >= 10 ? 'disabled' : ''}>+ Tambah</button>
              </div>
            </div>

            <div class="flex flex-wrap gap-1.5">
              ${state.carousel.slides
        .map(
          (s, i) => `
                <button type="button" class="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${i === safeIdx ? 'border-[#0088cc] bg-[#0088cc] text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-[#0088cc]'}" data-action="car-select" data-idx="${i}">Slide ${i + 1}</button>
              `
        )
        .join('')}
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px]">
              <label class="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
                <input type="checkbox" class="accent-[#0088cc]" id="car-show-num" ${state.carousel.showSlideNumber ? 'checked' : ''} />
                Tampilkan Nomor Slide (01/${String(state.carousel.slides.length).padStart(2, '0')})
              </label>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="font-bold text-[#0088cc] hover:underline" data-action="car-auto-info">Auto Info Slide 2+</button>                ${dp.photoUrl ? `<button type="button" class="font-bold text-emerald-700 hover:underline" data-action="car-sync-photo">Samakan Foto</button>` : ''}
              </div>
            </div>

            <label class="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#0088cc]/50 bg-white px-3 py-2 text-[11px] font-bold text-[#093b6e] transition hover:bg-sky-50">
              <span>📷 Upload Banyak Foto Kegiatan Sekaligus (Otomatis Isi Slide 1, 2, 3...)</span>
              <input type="file" accept="image/*" multiple id="carousel-multi-photo" class="hidden" />
            </label>
          </div>
        `
      : ''
    }

        <div>
          <label class="${cls.label}">Resolusi Platform Tujuan</label>
          <div class="grid grid-cols-2 gap-2">
            ${Object.values(PLATFORM_PRESETS)
      .map(
        (p) => `
              <button type="button" class="${optionCardCls(dp.platform === p.id)}" data-action="set-platform" data-platform="${p.id}">
                <div class="text-xs font-bold text-[#093b6e]">${p.label}</div>
                <div class="text-[11px] text-slate-500">${p.aspectLabel}</div>
              </button>
            `
      )
      .join('')}
          </div>
        </div>

        <div class="space-y-2.5">
          <label class="${cls.label}">Direktori Template Desain</label>
          <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dadff1] bg-[#f8fafd] p-1">
            <button type="button" class="rounded-lg py-2 text-xs font-bold transition ${state.templateDir === 'master' ? 'bg-[#0088cc] text-white shadow-sm' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="tpl-dir" data-dir="master">Template Master (${masterTemplates.length})</button>
            <button type="button" class="rounded-lg py-2 text-xs font-bold transition ${state.templateDir === 'ucapan' ? 'bg-[#0088cc] text-white shadow-sm' : 'text-slate-600 hover:text-[#093b6e]'}" data-action="tpl-dir" data-dir="ucapan">Ucapan / Hari Besar (${holidayTemplates.length})</button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            ${visibleTemplates
      .map(
        (t) => `
              <button type="button" class="${optionCardCls(dp.templateId === t.id)}" data-action="set-template" data-id="${escapeHtml(t.id)}">
                <div class="text-xs font-bold text-[#093b6e]">${escapeHtml(t.name)}</div>
                <div class="text-[11px] text-slate-500">${escapeHtml(t.category)}</div>
              </button>
            `
      )
      .join('')}
          </div>
        </div>

        <div class="space-y-3 border-t border-slate-200 pt-4">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-[#093b6e]">
              ${state.designMode === 'carousel' ? `Konten Slide ${safeIdx + 1} (${safeIdx === 0 ? 'Cover' : 'Isi'})` : 'Teks & Foto'}
            </span>
            ${state.designMode === 'carousel'
      ? `<span class="text-[11px] font-semibold text-[#0088cc]">${tpl?.layout === 'galeri-kegiatan' && safeIdx > 0 ? 'Slide 2+ hanya menampilkan foto' : 'Isi teks berbeda tiap slide'}</span>`
      : ''
    }
          </div>

          ${state.designMode === 'carousel' && tpl?.layout === 'galeri-kegiatan' && safeIdx > 0
      ? `<div class="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">Template <strong>Galeri Kegiatan</strong> hanya menampilkan keterangan teks di <strong>Slide 1</strong>. Slide ${safeIdx + 1} otomatis menampilkan <strong>foto kegiatan saja</strong> (dengan header &amp; footer Pemdes).</div>`
      : ''
    }

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="${cls.label}">Badge Kategori</label>
              <input class="${cls.input}" data-design-input="badgeText" value="${escapeHtml(dp.badgeText)}" />
            </div>
            <div>
              <label class="${cls.label}">Label Tanggal</label>
              <input class="${cls.input}" data-design-input="dateLabel" value="${escapeHtml(dp.dateLabel)}" />
            </div>
          </div>

          <div>
            <label class="${cls.label}">${state.designMode === 'carousel' ? `Judul Slide ${safeIdx + 1}` : 'Judul Konten'}</label>
            <textarea class="${cls.input}" rows="2" data-design-input="title">${escapeHtml(dp.title)}</textarea>
          </div>

          <div>
            <label class="${cls.label}">${state.designMode === 'carousel' ? `Isi Teks / Konten Slide ${safeIdx + 1}` : 'Subjudul / Ringkasan'}</label>
            <textarea class="${cls.input}" rows="${state.designMode === 'carousel' ? 4 : 2}" data-design-input="subtitle">${escapeHtml(dp.subtitle)}</textarea>
          </div>

          ${tpl?.layout === 'split-frame'
      ? `
            <div class="${cls.subBox} space-y-2.5 border-[#ffc91b]/60">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-extrabold text-[#093b6e]">Info Potensi &amp; UMKM (Interaktif)</span>
                <span class="text-[10px] font-semibold text-[#0088cc]">Preset Cepat</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="umkm-preset" data-kind="kuliner">Kuliner Desa</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="umkm-preset" data-kind="wisata">Wisata Lokal</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="umkm-preset" data-kind="bumdes">Produk BUMDes</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="umkm-preset" data-kind="kerajinan">Kerajinan</button>
              </div>
              <div>
                <label class="${cls.label}">Tag Sorotan / Harga (di Pojok Foto)</label>
                <input class="${cls.input}" data-design-input="umkmTag" value="${escapeHtml(dp.umkmTag || '')}" placeholder="Misal: MULAI RP 15.000 / PRODUK UNGGULAN" />
              </div>
              <div>
                <label class="${cls.label}">Info Lokasi / Jam Buka</label>
                <input class="${cls.input}" data-design-input="umkmLocation" value="${escapeHtml(dp.umkmLocation || '')}" placeholder="Misal: Dusun Tobadak • 08.00–17.00 WITA" />
              </div>
              <div>
                <label class="${cls.label}">Tombol Aksi / Kontak Pemesanan (CTA)</label>
                <input class="${cls.input}" data-design-input="umkmCta" value="${escapeHtml(dp.umkmCta || '')}" placeholder="Misal: Pesan via WA 08xx-xxxx-xxxx" />
              </div>
            </div>
          `
      : ''
    }

          ${tpl?.layout === 'full-bleed'
      ? `
            <div class="${cls.subBox} space-y-2.5 border-[#0088cc]/40">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-extrabold text-[#093b6e]">Detail Agenda &amp; Kegiatan (Warga)</span>
                <span class="text-[10px] font-semibold text-[#0088cc]">Preset Cepat</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="agenda-preset" data-kind="bakti">Kerja Bakti</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="agenda-preset" data-kind="musdes">Musyawarah Desa</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="agenda-preset" data-kind="posyandu">Posyandu</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="agenda-preset" data-kind="lomba">Lomba / Acara</button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="${cls.label}">Waktu Pelaksanaan</label>
                  <input class="${cls.input}" data-design-input="agendaTime" value="${escapeHtml(dp.agendaTime || '')}" placeholder="08.00 WITA – Selesai" />
                </div>
                <div>
                  <label class="${cls.label}">Lokasi Kegiatan</label>
                  <input class="${cls.input}" data-design-input="agendaLocation" value="${escapeHtml(dp.agendaLocation || '')}" placeholder="Balai Desa Tobadak" />
                </div>
              </div>
              <div>
                <label class="${cls.label}">Ajakan / Sasaran Warga</label>
                <input class="${cls.input}" data-design-input="agendaInvite" value="${escapeHtml(dp.agendaInvite || '')}" placeholder="Terbuka untuk Seluruh Warga Desa" />
              </div>
            </div>
          `
      : ''
    }

          ${isHolidayTemplate(tpl)
      ? `
            <div class="${cls.subBox} space-y-2.5 border-[#ffc91b]/60">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-extrabold text-[#093b6e]">Detail Ucapan &amp; Hari Besar (Interaktif)</span>
                <span class="text-[10px] font-semibold text-[#0088cc]">Preset Cepat</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="nasional">Hari Besar Nasional</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="idulfitri">Idul Fitri</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="natal">Hari Natal</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="tahunbaru">Tahun Baru</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="hutri">HUT RI</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="hariguru">Hari Guru</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="nyepi">Nyepi</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="pemuda">Sumpah Pemuda</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="ucapan-preset" data-kind="hariibu">Hari Ibu</button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="${cls.label}">Label Momen / Tanggal Singkat</label>
                  <input class="${cls.input}" data-design-input="greetingMoment" value="${escapeHtml(dp.greetingMoment || '')}" placeholder="Misal: 25 DES • NATAL" />
                </div>
                <div>
                  <label class="${cls.label}">Atas Nama / Pengirim</label>
                  <input class="${cls.input}" data-design-input="greetingSign" value="${escapeHtml(dp.greetingSign || '')}" placeholder="Kepala Desa & Perangkat Desa" />
                </div>
              </div>
              <div>
                <label class="${cls.label}">Doa / Harapan Masyarakat (Pita Bawah)</label>
                <input class="${cls.input}" data-design-input="greetingHope" value="${escapeHtml(dp.greetingHope || '')}" placeholder="Misal: Semoga damai, sehat, & sejahtera selalu menyertai kita semua" />
              </div>
            </div>
          `
      : ''
    }

          <label class="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#f8fafd] px-3 py-2.5 text-xs font-bold text-[#093b6e] transition hover:border-[#0088cc]">
            ${state.designMode === 'carousel' ? `Ganti Foto Slide ${safeIdx + 1} (Sementara)` : 'Ganti Foto Konten (Sementara)'}
            <input type="file" accept="image/*" id="design-photo-upload" class="hidden" />
          </label>

          ${dp.photoUrl
      ? `
            <div class="${cls.subBox} space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-[#093b6e]">Atur Posisi &amp; Zoom Foto</span>
                <button type="button" class="text-[11px] font-bold text-[#0088cc] hover:underline" data-action="reset-photo">Reset</button>
              </div>
              <div class="grid grid-cols-3 gap-1.5">
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="photo-preset" data-y="100">Atas (Wajah)</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="photo-preset" data-y="0">Tengah</button>
                <button type="button" class="${cls.btnOutline} py-1 text-[11px]" data-action="photo-preset" data-y="-100">Bawah</button>
              </div>
              <div>
                <div class="mb-0.5 flex justify-between text-[11px] text-slate-600"><span>Geser Atas / Bawah</span><span id="lbl-off-y">${dp.photoOffsetY ?? 0}%</span></div>
                <input type="range" min="-100" max="100" step="2" class="w-full accent-[#0088cc]" data-design-range="photoOffsetY" value="${dp.photoOffsetY ?? 0}" />
              </div>
              <div>
                <div class="mb-0.5 flex justify-between text-[11px] text-slate-600"><span>Geser Kiri / Kanan</span><span id="lbl-off-x">${dp.photoOffsetX ?? 0}%</span></div>
                <input type="range" min="-100" max="100" step="2" class="w-full accent-[#0088cc]" data-design-range="photoOffsetX" value="${dp.photoOffsetX ?? 0}" />
              </div>
              <div>
                <div class="mb-0.5 flex justify-between text-[11px] text-slate-600"><span>Zoom Foto</span><span id="lbl-zoom">${Math.round((dp.photoZoom ?? 1) * 100)}%</span></div>
                <input type="range" min="0.6" max="2.5" step="0.05" class="w-full accent-[#0088cc]" data-design-range="photoZoom" value="${dp.photoZoom ?? 1}" />
              </div>
            </div>
          `
      : ''
    }
        </div>

        <div class="space-y-3 border-t border-slate-200 pt-4">
          <div class="text-xs font-extrabold text-[#093b6e]">Font, Warna &amp; Elemen</div>
          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="${cls.label}">Warna Utama</label>
              <input type="color" class="h-9 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1" data-design-input="primaryColor" value="${escapeHtml(dp.primaryColor)}" />
            </div>
            <div>
              <label class="${cls.label}">Warna Aksen</label>
              <input type="color" class="h-9 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1" data-design-input="accentColor" value="${escapeHtml(dp.accentColor)}" />
            </div>
            <div>
              <label class="${cls.label}">Font</label>
              <select class="${cls.input} h-9 py-1" data-design-input="fontFamily">
                ${FONT_OPTIONS.map((f) => `<option value="${escapeHtml(f)}" ${dp.fontFamily === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div>
            <div class="mb-0.5 flex justify-between text-[11px] text-slate-600"><span>Gelap Overlay Foto</span><span id="lbl-overlay">${Math.round(dp.overlayOpacity * 100)}%</span></div>
            <input type="range" min="0.2" max="0.95" step="0.05" class="w-full accent-[#0088cc]" data-design-range="overlayOpacity" value="${dp.overlayOpacity}" />
          </div>

          <div class="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
            <label class="flex items-center gap-1.5"><input type="checkbox" class="accent-[#0088cc]" data-design-check="showHeader" ${dp.showHeader ? 'checked' : ''} /> Header Logo</label>
            <label class="flex items-center gap-1.5"><input type="checkbox" class="accent-[#0088cc]" data-design-check="showFooter" ${dp.showFooter ? 'checked' : ''} /> Footer Desa</label>
            <label class="flex items-center gap-1.5"><input type="checkbox" class="accent-[#0088cc]" data-design-check="showWatermark" ${dp.showWatermark ? 'checked' : ''} /> Watermark</label>
          </div>
        </div>
      </div>

      <div class="${cls.card} space-y-4 lg:sticky lg:top-28 lg:col-span-7">
        <div class="${cls.cardHeader}">
          <div>
            <span class="${cls.eyebrow}">Redaksi Pemdes Tobadak • Live Preview</span>
            <h2 class="${cls.title}">${escapeHtml(preset.label)} (${escapeHtml(preset.aspectLabel)})</h2>
          </div>
          <div class="flex flex-wrap gap-2">
            ${state.designMode === 'carousel'
      ? `<button type="button" class="${cls.btnGold}" data-action="dl-car-zip" ${state.exportBusy === 'car-zip' ? 'disabled' : ''}>${state.exportBusy === 'car-zip' ? 'Memproses...' : 'Unduh Semua Slide (.ZIP)'}</button>`
      : ''
    }
            <button type="button" class="${cls.btnPrimary}" data-action="dl-png">${state.designMode === 'carousel' ? 'Slide PNG' : 'Unduh PNG'}</button>
            <button type="button" class="${cls.btnOutline}" data-action="dl-jpg">${state.designMode === 'carousel' ? 'Slide JPG' : 'Unduh JPG'}</button>
          </div>
        </div>

        ${state.designMode === 'carousel'
      ? `
          <div class="${cls.subBox} flex items-center justify-between py-2">
            <button type="button" class="${cls.btnOutline}" data-action="car-prev" ${safeIdx === 0 ? 'disabled' : ''}>◀ Prev</button>
            <div class="flex items-center gap-1.5">
              ${state.carousel.slides
        .map(
          (_, i) => `<button type="button" class="h-2.5 rounded-full transition-all ${i === safeIdx ? 'w-6 bg-[#0088cc]' : 'w-2.5 bg-slate-300 hover:bg-slate-400'}" data-action="car-select" data-idx="${i}" aria-label="Slide ${i + 1}"></button>`
        )
        .join('')}
              <span class="ml-2 text-xs font-bold text-[#093b6e]">Slide ${safeIdx + 1} / ${state.carousel.slides.length}</span>
            </div>
            <button type="button" class="${cls.btnOutline}" data-action="car-next" ${safeIdx >= state.carousel.slides.length - 1 ? 'disabled' : ''}>Next ▶</button>
          </div>
        `
      : ''
    }

        <canvas
          id="design-canvas"
          class="block h-auto w-full rounded-xl shadow-lg ${dp.platform === 'ig_story' ? 'mx-auto max-w-[400px]' : ''} ${dp.photoUrl ? 'cursor-grab touch-none active:cursor-grabbing' : ''}"
        ></canvas>
        ${dp.photoUrl
      ? `<p class="text-center text-[11px] text-slate-500">Tips: Klik &amp; geser langsung pada preview foto atau gunakan panel <strong>Atur Posisi &amp; Zoom Foto</strong> di kiri.</p>`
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
    <div class="space-y-6">
      <div class="${cls.card}">
        <div class="${cls.cardHeader}">
          <div>
            <span class="${cls.eyebrow}">Tahap Akhir • Download &amp; Post Manual</span>
            <h2 class="text-xl font-extrabold text-[#093b6e]">Unduh Hasil Produksi Konten</h2>
            <p class="mt-1 text-xs text-slate-500">
              ${isCarousel ? `Carousel ${state.carousel.slides.length} Slide: ${preset.label} (${preset.aspectLabel})` : `Resolusi Konten: ${preset.label} (${preset.aspectLabel})`} • Video Reels: 1080 × 1920 px (9:16)
            </p>
          </div>
          <button type="button" class="${cls.btnPrimary} px-5 py-3 text-sm" data-action="export-zip" ${state.exportBusy === 'zip' ? 'disabled' : ''}>
            ${state.exportBusy === 'zip' ? 'Membuat ZIP...' : '📦 Unduh Paket Lengkap (.ZIP)'}
          </button>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button type="button" class="${optionCardCls(false)} p-4" data-action="export-png" ${state.exportBusy === 'png' ? 'disabled' : ''}>
            <div class="text-sm font-extrabold text-[#093b6e]">${isCarousel ? 'Download Semua PNG' : 'Download PNG'}</div>
            <div class="mt-1 text-xs text-slate-500">${isCarousel ? `${state.carousel.slides.length} slide PNG dalam 1 ZIP` : `Kualitas tajam (${preset.aspectLabel})`}</div>
          </button>
          <button type="button" class="${optionCardCls(false)} p-4" data-action="export-jpg" ${state.exportBusy === 'jpg' ? 'disabled' : ''}>
            <div class="text-sm font-extrabold text-[#093b6e]">${isCarousel ? 'Download Semua JPG' : 'Download JPG'}</div>
            <div class="mt-1 text-xs text-slate-500">${isCarousel ? `${state.carousel.slides.length} slide JPG dalam 1 ZIP` : 'Ukuran ringan siap unggah WA / Web / FB'}</div>
          </button>
          <button type="button" class="${optionCardCls(false)} p-4" data-action="export-txt">
            <div class="text-sm font-extrabold text-[#093b6e]">Download Caption (.TXT)</div>
            <div class="mt-1 text-xs text-slate-500">Caption IG, FB, ringkasan, &amp; hashtag siap salin</div>
          </button>
          <button type="button" class="${optionCardCls(false)} p-4" data-action="export-mp4" ${state.exportBusy === 'mp4' ? 'disabled' : ''}>
            <div class="text-sm font-extrabold text-[#093b6e]">${state.exportBusy === 'mp4' ? 'Rendering Video...' : 'Download Video Reels'}</div>
            <div class="mt-1 text-xs text-slate-500">${state.reelsBlob ? `Siap unduh (${state.reelsExt.toUpperCase()})` : 'Render &amp; unduh video 9:16'}</div>
          </button>
        </div>
      </div>

      <div class="${cls.card} space-y-4">
        <div class="${cls.cardHeader}">
          <div>
            <span class="${cls.eyebrow}">Salin Cepat</span>
            <h2 class="${cls.title}">Caption &amp; Hashtag Siap Posting</h2>
          </div>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="${cls.subBox} space-y-2">
            <div class="flex items-center justify-between">
              <strong class="text-xs text-[#093b6e]">Caption Instagram</strong>
              <button type="button" class="text-xs font-bold text-[#0088cc] hover:underline" data-action="copy-raw" data-key="exp-ig">${state.copiedKey === 'exp-ig' ? '✓ Disalin' : 'Salin'}</button>
            </div>
            <pre id="copy-exp-ig" class="whitespace-pre-wrap font-sans text-xs text-[#1d2649]">${escapeHtml(igText)}</pre>
          </div>
          <div class="${cls.subBox} space-y-2">
            <div class="flex items-center justify-between">
              <strong class="text-xs text-[#093b6e]">Caption Facebook</strong>
              <button type="button" class="text-xs font-bold text-[#0088cc] hover:underline" data-action="copy-raw" data-key="exp-fb">${state.copiedKey === 'exp-fb' ? '✓ Disalin' : 'Salin'}</button>
            </div>
            <pre id="copy-exp-fb" class="whitespace-pre-wrap font-sans text-xs text-[#1d2649]">${escapeHtml(fbText)}</pre>
          </div>
        </div>
        <div class="${cls.subBox} flex flex-wrap items-center justify-between gap-2">
          <span id="copy-exp-tags" class="text-xs font-bold text-[#0088cc]">${escapeHtml(tagsText)}</span>
          <button type="button" class="${cls.btnOutline}" data-action="copy-raw" data-key="exp-tags">${state.copiedKey === 'exp-tags' ? '✓ Disalin' : 'Salin Hashtag'}</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.authChecking) {
    root.innerHTML = `<div class="flex min-h-screen items-center justify-center bg-[#093b6e] text-sm font-bold text-white">Memeriksa sesi login...</div>`;
    return;
  }

  if (!state.authUser) {
    root.innerHTML = renderLoginView();
    bindLoginEvents();
    return;
  }

  const navSteps = [
    { id: 'goal', label: '1. Jenis Konten' },
    { id: 'source', label: '2. Sumber & AI Writer' },
    { id: 'design', label: '3. Design Konten' },
    { id: 'export', label: '4. Download & Post' },
  ];

  root.innerHTML = `
    <header class="sticky top-0 z-30 border-b-4 border-[#ffc91b] bg-[#093b6e] text-white shadow-md">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ffc91b] text-lg font-extrabold text-[#093b6e] shadow-md">★</div>
          <div>
            <h1 class="text-base font-extrabold uppercase tracking-wide text-white">Studio Konten Desa Tobadak</h1>
            <p class="text-xs text-[#dadff1]">Kec. Tobadak • ${escapeHtml(state.authUser.name)} (${escapeHtml(state.authUser.email)})</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="hidden items-center gap-1.5 rounded-md border border-white/20 bg-[#052240] px-3 py-1.5 text-xs text-white sm:flex">
            ⏱ Sesi: <span id="session-mins">${state.minutesLeft}</span> mnt
          </div>
          <button type="button" class="rounded-md border border-white/25 bg-[#212c5f] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0088cc]" data-action="open-modal" data-modal="brand">Brand Kit</button>
          <button type="button" class="rounded-md border border-white/25 bg-[#212c5f] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0088cc]" data-action="open-modal" data-modal="settings">Pengaturan</button>
          <button type="button" class="rounded-md border border-rose-300/40 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500" data-action="clear-session">Hapus Sesi</button>
          <button type="button" class="rounded-md border border-white/25 bg-[#052240] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800" data-action="logout">Keluar</button>
        </div>
      </div>
      <div class="bg-[#052240]/90">
        <div class="mx-auto flex max-w-7xl gap-1.5 overflow-x-auto px-4 py-2">
          ${navSteps
      .map(
        (s) =>
          `<button type="button" class="shrink-0 rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wide transition ${state.step === s.id ? 'bg-[#ffc91b] text-[#093b6e] shadow-sm' : 'text-[#dadff1] hover:bg-[#0088cc] hover:text-white'}" data-action="go-step" data-step="${s.id}">${s.label}</button>`
      )
      .join('')}
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-7xl px-4 py-6">
      ${state.step === 'goal' ? renderStep0Goal() : ''}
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
        setAuthToken(parsed.data.token);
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
  document.querySelectorAll('[data-action]').forEach((el) => {
    el.addEventListener('click', () => handleAction(el));
  });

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
    srcPhoto.addEventListener('change', async (e) => {
      const multi = state.contentGoal === 'carousel';
      const room = multi ? MAX_CAROUSEL_PHOTOS - state.manualPhotos.length : 1;
      const files = Array.from(e.target.files || [])
        .filter((f) => f.type.startsWith('image/'))
        .slice(0, Math.max(0, room));
      e.target.value = '';
      if (!files.length) return;
      const readAsDataUrl = (f) =>
        new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsDataURL(f);
        });
      const urls = (await Promise.all(files.map(readAsDataUrl))).filter(Boolean);
      if (!urls.length) return;
      const prev = [...state.manualPhotos, state.manualPhoto].filter(Boolean);
      state.manualPhotos = multi ? [...state.manualPhotos, ...urls] : [urls[0]];
      applySourcePhotos(prev);
      render();
    });
  }

  document.querySelectorAll('[data-ai-field]').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      if (state.aiContent) state.aiContent[ta.dataset.aiField] = e.target.value;
    });
  });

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
          syncCarouselActivityInfo(false);
        } else {
          const curIdx = getSafeSlideIdx();
          const curSlide = state.carousel.slides[curIdx];
          if (state.designMode === 'carousel' && curIdx > 0 && isPlaceholderCarouselText(curSlide)) {
            const info = buildActivitySlideInfo(curIdx);
            updateDesignContent({ photoUrl: url, photoOffsetX: 0, photoOffsetY: 0, photoZoom: 1, ...info });
          } else {
            updateDesignContent({ photoUrl: url, photoOffsetX: 0, photoOffsetY: 0, photoZoom: 1 });
          }
        }
        render();
      };
      reader.readAsDataURL(file);
    });
  }

  const carMultiPhoto = document.getElementById('carousel-multi-photo');
  if (carMultiPhoto) {
    carMultiPhoto.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 10);
      if (!files.length) return;
      const readAsDataUrl = (f) =>
        new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsDataURL(f);
        });
      const urls = (await Promise.all(files.map(readAsDataUrl))).filter(Boolean);
      if (!urls.length) return;

      const curSlide = state.carousel.slides[getSafeSlideIdx()];
      const baseTplId = curSlide?.templateId || state.poster.templateId || 'pemdes-editorial';
      const dateLabel = state.poster.dateLabel || todayFormatted();

      urls.forEach((url, idx) => {
        if (idx < state.carousel.slides.length) {
          state.carousel.slides[idx].photoUrl = url;
          state.carousel.slides[idx].photoOffsetX = 0;
          state.carousel.slides[idx].photoOffsetY = 0;
          state.carousel.slides[idx].photoZoom = 1;
        } else {
          const info = buildActivitySlideInfo(idx);
          state.carousel.slides.push({
            id: `slide-${Date.now()}-${idx}`,
            templateId: baseTplId,
            badgeText: info.badgeText,
            title: info.title,
            subtitle: info.subtitle,
            dateLabel,
            photoUrl: url,
            photoOffsetX: 0,
            photoOffsetY: 0,
            photoZoom: 1,
          });
        }
      });
      syncCarouselActivityInfo(false);
      state.carousel.activeIndex = Math.min(state.carousel.slides.length - 1, urls.length > 1 ? 1 : 0);
      render();
    });
  }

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
      } else {
        const err = await res.json().catch(() => ({}));
        window.alert(err.error || 'Gagal menyimpan Brand Kit.');
        return;
      }
      state.pendingBrandLogos = { regencyLogo: '', villageLogo: '' };
      state.openModal = null;
      render();
    });
  }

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
      } else {
        const err = await res.json().catch(() => ({}));
        window.alert(err.error || 'Gagal menyimpan pengaturan.');
        return;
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
    if (state.step === 'design' && state.designMode === 'carousel') {
      syncCarouselActivityInfo(false);
    }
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
    authFetch('/api/auth/logout', { method: 'POST' }).catch(() => { });
    clearAuthToken();
    state.authUser = null;
    render();
    return;
  }

  if (action === 'set-goal') {
    state.contentGoal = el.dataset.goal;
    if (state.contentGoal === 'carousel') {
      state.designMode = 'carousel';
      syncCarouselActivityInfo(false);
    }
    else if (state.contentGoal === 'reels') state.designMode = 'reels';
    else if (state.contentGoal === 'poster') state.designMode = 'single';
    state.step = 'source';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      if (!state.manualPhotos.length) state.manualPhoto = art.imageUrl || '';
      render();
    }
    return;
  }
  if (action === 'remove-src-photo') {
    const idx = Number(el.dataset.idx);
    const prev = [...state.manualPhotos, state.manualPhoto].filter(Boolean);
    state.manualPhotos = state.manualPhotos.filter((_, i) => i !== idx);
    applySourcePhotos(prev);
    render();
    return;
  }
  if (action === 'pick-preset') {
    const preset = COMMEMORATIVE_PRESETS[Number(el.dataset.idx)];
    if (preset) {
      state.manualTitle = preset.title;
      state.manualContent = preset.message;
      if (preset.templateId) {
        state.templateDir = 'ucapan';
        updateDesignContent({
          templateId: preset.templateId,
          badgeText: preset.badgeText || 'UCAPAN RESMI',
          title: preset.title,
          subtitle: preset.message,
          greetingMoment: preset.moment || '',
          greetingHope: preset.hope || '',
        });
      }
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
        const tplId = state.carousel.slides[0]?.templateId || state.poster.templateId || state.brandKit.defaultTemplateId || 'pemdes-editorial';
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

      // Foto dari form: carousel memakai foto ke-N untuk slide ke-N, reels juga ikut urutan foto.
      if (state.manualPhotos.length) applySourcePhotos([photoUrl]);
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

  if (action === 'design-mode') {
    state.designMode = el.dataset.mode;
    if (state.designMode === 'carousel') {
      syncCarouselActivityInfo(false);
    }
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
    if (state.designMode === 'carousel') {
      // Carousel: template yang dipilih langsung diterapkan ke semua slide.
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
  if (action === 'umkm-preset') {
    const presets = {
      kuliner: {
        badgeText: 'KULINER DESA',
        umkmTag: 'MULAI RP 15.000',
        umkmLocation: 'Pasar Rakyat Tobadak • 07.00–17.00',
        umkmCta: 'Pesan Sekarang via WA UMKM Desa',
      },
      wisata: {
        badgeText: 'WISATA DESA',
        umkmTag: 'DESTINASI UNGGULAN',
        umkmLocation: 'Kec. Tobadak • Buka Setiap Hari',
        umkmCta: 'Kunjungi & Dukung Wisata Lokal',
      },
      bumdes: {
        badgeText: 'BUMDES TOBADAK',
        umkmTag: 'KUALITAS TERJAMIN',
        umkmLocation: 'Gerai BUMDes Tobadak • 08.00–16.00',
        umkmCta: 'Hubungi Pengurus BUMDes Tobadak',
      },
      kerajinan: {
        badgeText: 'KARYA WARGA',
        umkmTag: 'HANDMADE ASLI DESA',
        umkmLocation: 'Sentra UMKM Tobadak',
        umkmCta: 'Info Pemesanan & Katalog Produk',
      },
    };
    const p = presets[el.dataset.kind];
    if (p) {
      updateDesignContent(p);
      render();
    }
    return;
  }
  if (action === 'agenda-preset') {
    const presets = {
      bakti: {
        badgeText: 'KERJA BAKTI',
        agendaTime: 'Minggu, 07.00 WITA – Selesai',
        agendaLocation: 'Lingkungan Dusun Desa Tobadak',
        agendaInvite: 'Mari Bergotong Royong Menjaga Kebersihan Desa!',
      },
      musdes: {
        badgeText: 'MUSYAWARAH DESA',
        agendaTime: '09.00 WITA – Selesai',
        agendaLocation: 'Aula Kantor Desa Tobadak',
        agendaInvite: 'Kehadiran Tokoh & Perwakilan Warga Sangat Diharapkan',
      },
      posyandu: {
        badgeText: 'POSYANDU DESA',
        agendaTime: '08.00 – 12.00 WITA',
        agendaLocation: 'Poskesdes / Balai Posyandu Tobadak',
        agendaInvite: 'Gratis untuk Balita, Ibu Hamil, & Lansia • Bawa Buku KIA',
      },
      lomba: {
        badgeText: 'ACARA WARGA',
        agendaTime: '15.00 WITA – Selesai',
        agendaLocation: 'Lapangan Utama Desa Tobadak',
        agendaInvite: 'Gratis & Terbuka untuk Umum • Ajak Keluarga!',
      },
    };
    const p = presets[el.dataset.kind];
    if (p) {
      updateDesignContent(p);
      render();
    }
    return;
  }
  if (action === 'ucapan-preset') {
    const shortVillage = (state.brandKit.villageName || 'Desa Tobadak').replace(/^Pemerintah\s+/i, '');
    const presets = {
      nasional: {
        templateId: 'ucapan-hari-besar',
        badgeText: 'HARI BESAR NASIONAL',
        greetingMoment: 'PERINGATAN RESMI',
        greetingSign: `Kepala Desa & Perangkat ${shortVillage}`,
        greetingHope: 'Bersatu, Bergotong Royong, & Maju Bersama Masyarakat Desa',
      },
      idulfitri: {
        templateId: 'idul-fitri',
        badgeText: 'SELAMAT IDUL FITRI',
        title: 'Selamat Hari Raya Idul Fitri',
        subtitle: 'Taqabbalallahu minna wa minkum. Semoga kebersamaan, silaturahmi, dan keberkahan senantiasa menyertai seluruh warga.',
        greetingMoment: '1 SYAWAL • IDUL FITRI',
        greetingSign: `Pemerintah & Masyarakat ${shortVillage}`,
        greetingHope: 'Minal Aidin Wal Faizin, Mohon Maaf Lahir dan Batin',
      },
      natal: {
        templateId: 'natal-elegan',
        badgeText: 'SELAMAT NATAL',
        title: 'Selamat Hari Raya Natal',
        subtitle: 'Semoga kasih, kedamaian, dan sukacita Natal membawa berkat serta keharmonisan bagi seluruh warga desa.',
        greetingMoment: '25 DES • NATAL',
        greetingSign: `Kepala Desa & Perangkat ${shortVillage}`,
        greetingHope: 'Semoga Damai, Kasih, & Sukacita Natal Menyertai Warga Desa',
      },
      tahunbaru: {
        templateId: 'tahun-baru',
        badgeText: 'TAHUN BARU',
        title: 'Selamat Tahun Baru 2027',
        subtitle: 'Mari melangkah bersama dengan semangat baru untuk mewujudkan desa yang lebih maju, mandiri, dan sejahtera.',
        greetingMoment: '01 JAN • TAHUN BARU',
        greetingSign: `Pemerintah & BPD ${shortVillage}`,
        greetingHope: 'Langkah Baru Menuju Desa Semakin Maju, Mandiri & Sejahtera',
      },
      hutri: {
        templateId: 'hut-ri',
        badgeText: 'DIRGAHAYU RI',
        title: 'Dirgahayu Republik Indonesia',
        subtitle: 'Terus kobarkan semangat gotong royong dan persatuan untuk pembangunan desa dan Indonesia yang semakin maju.',
        greetingMoment: '17 AGUSTUS • HUT RI',
        greetingSign: `Kepala Desa & Warga ${shortVillage}`,
        greetingHope: 'Merdeka! Desa Bersatu, Warga Berdaya, Indonesia Maju',
      },
      hariguru: {
        templateId: 'hari-guru',
        badgeText: 'HARI GURU NASIONAL',
        title: 'Selamat Hari Guru Nasional',
        subtitle: 'Terima kasih atas dedikasi dan pengabdian para guru yang terus mencerdaskan generasi penerus bangsa di desa kita.',
        greetingMoment: '25 NOV • HARI GURU',
        greetingSign: `Kepala Desa & Masyarakat ${shortVillage}`,
        greetingHope: 'Guru Hebat, Generasi Cerdas, Desa Semakin Maju',
      },
      nyepi: {
        templateId: 'hari-nyepi',
        badgeText: 'SELAMAT HARI NYEPI',
        title: 'Hari Raya Nyepi Tahun Baru Saka',
        subtitle: 'Selamat melaksanakan Catur Brata Penyepian bagi umat Hindu. Semoga kedamaian dan ketenteraman senantiasa menyertai kita semua.',
        greetingMoment: 'TAHUN BARU SAKA',
        greetingSign: `Kepala Desa & Warga ${shortVillage}`,
        greetingHope: 'Kedamaian Hati, Harmoni Alam, & Ketenteraman Bersama',
      },
      pemuda: {
        templateId: 'sumpah-pemuda',
        badgeText: 'SUMPAH PEMUDA',
        title: 'Selamat Hari Sumpah Pemuda',
        subtitle: 'Bersatu, bangkit, dan berkarya! Pemuda desa adalah motor penggerak inovasi dan masa depan pembangunan desa.',
        greetingMoment: '28 OKT • SUMPAH PEMUDA',
        greetingSign: `Pemdes & Karang Taruna ${shortVillage}`,
        greetingHope: 'Pemuda Desa Bersatu, Bangkit, Kreatif, & Berdaya Saing',
      },
      hariibu: {
        templateId: 'hari-ibu',
        badgeText: 'SELAMAT HARI IBU',
        title: 'Selamat Hari Ibu',
        subtitle: 'Penghargaan setinggi-tingginya untuk seluruh ibu hebat yang menjadi tiang keluarga dan penggerak kehidupan bermasyarakat.',
        greetingMoment: '22 DES • HARI IBU',
        greetingSign: `Pemerintah & PKK ${shortVillage}`,
        greetingHope: 'Terima Kasih Ibu Hebat, Pilar Keluarga & Cahaya Desa',
      },
    };
    const p = presets[el.dataset.kind];
    if (p) {
      updateDesignContent(p);
      render();
    }
    return;
  }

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
    const nextIdx = state.carousel.slides.length;
    const info = buildActivitySlideInfo(nextIdx);
    state.carousel.slides.push({
      id: `slide-${Date.now()}`,
      templateId: cur?.templateId || state.poster.templateId,
      badgeText: info.badgeText,
      title: info.title,
      subtitle: info.subtitle,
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
  if (action === 'car-auto-info') {
    syncCarouselActivityInfo(true);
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
        format: 'png',
      });
    } finally {
      state.exportBusy = null;
      render();
    }
    return;
  }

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

setInterval(() => {
  if (!state.authUser) return;
  const diff = Math.max(0, Math.ceil((state.sessionExpiresAt - Date.now()) / 60000));
  state.minutesLeft = diff;
  const el = document.getElementById('session-mins');
  if (el) el.textContent = String(diff);
  if (diff <= 0) clearSession(true);
}, 15000);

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
