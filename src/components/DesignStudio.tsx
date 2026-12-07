import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  BookmarkPlus,
  LayoutTemplate,
  Type,
  Palette,
  Eye,
  Move,
  RotateCcw,
  Layers,
  Image as ImageIcon,
  Film,
  Plus,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  FileArchive,
  Loader2,
  FolderOpen,
  CalendarHeart,
} from 'lucide-react';
import {
  BrandKit,
  CarouselSlide,
  CarouselState,
  DesignMode,
  MasterTemplate,
  PLATFORM_PRESETS,
  PlatformId,
  PosterState,
  ReelsState,
} from '../types';
import { ReelsStudio } from './ReelsStudio';
import { renderPosterToCanvas } from '../utils/posterRenderer';
import {
  canvasToBlob,
  downloadBlob,
  downloadCarouselZip,
} from '../utils/downloadPackage';

interface Props {
  poster: PosterState;
  onChangePoster: (next: PosterState) => void;
  designMode: DesignMode;
  onChangeDesignMode: (mode: DesignMode) => void;
  carousel: CarouselState;
  onChangeCarousel: (next: CarouselState) => void;
  reels: ReelsState;
  onChangeReels: (next: ReelsState) => void;
  reelsBlob: Blob | null;
  reelsExt: 'mp4' | 'webm';
  onRenderedVideo: (blob: Blob, ext: 'mp4' | 'webm') => void;
  brandKit: BrandKit;
  templates: MasterTemplate[];
  onSaveMasterTemplate: (tpl: MasterTemplate) => void;
  canvasRef: React.RefObject<HTMLCanvasElement>;
}

const FONT_OPTIONS = [
  'Open Sans',
  'Plus Jakarta Sans',
  'Poppins',
  'Montserrat',
  'Inter',
  'Merriweather',
];

export const DesignStudio: React.FC<Props> = ({
  poster,
  onChangePoster,
  designMode,
  onChangeDesignMode,
  carousel,
  onChangeCarousel,
  reels,
  onChangeReels,
  reelsBlob,
  reelsExt,
  onRenderedVideo,
  brandKit,
  templates,
  onSaveMasterTemplate,
  canvasRef,
}) => {
  const localCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeCanvasRef = canvasRef || localCanvasRef;
  const [zipBusy, setZipBusy] = useState(false);
  const isHolidayTemplate = (tpl: MasterTemplate) =>
    tpl.category === 'Ucapan' ||
    tpl.layout === 'natal-elegan' ||
    tpl.layout === 'natal-hangat' ||
    tpl.layout === 'tahun-baru';

  const masterTemplates = templates.filter((t) => !isHolidayTemplate(t));
  const holidayTemplates = templates.filter(isHolidayTemplate);

  const [templateDir, setTemplateDir] = useState<'master' | 'ucapan'>(() => {
    const active = templates.find((t) => t.id === poster.templateId);
    return active && isHolidayTemplate(active) ? 'ucapan' : 'master';
  });
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    initOffsetX: number;
    initOffsetY: number;
  }>({ dragging: false, startX: 0, startY: 0, initOffsetX: 0, initOffsetY: 0 });

  const safeSlideIdx = Math.max(
    0,
    Math.min(carousel.activeIndex, Math.max(0, carousel.slides.length - 1))
  );
  const activeSlide: CarouselSlide | undefined =
    designMode === 'carousel' ? carousel.slides[safeSlideIdx] : undefined;

  const displayPoster: PosterState = activeSlide
    ? {
        ...poster,
        templateId: activeSlide.templateId || poster.templateId,
        badgeText: activeSlide.badgeText,
        title: activeSlide.title,
        subtitle: activeSlide.subtitle,
        dateLabel: activeSlide.dateLabel,
        photoUrl: activeSlide.photoUrl,
        photoOffsetX: activeSlide.photoOffsetX ?? 0,
        photoOffsetY: activeSlide.photoOffsetY ?? 0,
        photoZoom: activeSlide.photoZoom ?? 1,
      }
    : poster;

  const updateContent = (patch: Partial<PosterState>) => {
    if (designMode === 'carousel' && activeSlide) {
      const globalKeys: (keyof PosterState)[] = [
        'platform',
        'fontFamily',
        'primaryColor',
        'accentColor',
        'overlayOpacity',
        'showHeader',
        'showFooter',
        'showWatermark',
      ];
      const globalPatch: Partial<PosterState> = {};
      let hasGlobal = false;
      for (const k of globalKeys) {
        if (k in patch) {
          (globalPatch as Record<string, unknown>)[k] = patch[k];
          hasGlobal = true;
        }
      }
      if (hasGlobal) {
        onChangePoster({ ...poster, ...globalPatch });
      }

      const slidePatch: Partial<CarouselSlide> = {};
      if ('templateId' in patch) slidePatch.templateId = patch.templateId;
      if ('badgeText' in patch) slidePatch.badgeText = patch.badgeText;
      if ('title' in patch) slidePatch.title = patch.title;
      if ('subtitle' in patch) slidePatch.subtitle = patch.subtitle;
      if ('dateLabel' in patch) slidePatch.dateLabel = patch.dateLabel;
      if ('photoUrl' in patch) slidePatch.photoUrl = patch.photoUrl;
      if ('photoOffsetX' in patch) slidePatch.photoOffsetX = patch.photoOffsetX;
      if ('photoOffsetY' in patch) slidePatch.photoOffsetY = patch.photoOffsetY;
      if ('photoZoom' in patch) slidePatch.photoZoom = patch.photoZoom;

      if (Object.keys(slidePatch).length > 0) {
        const nextSlides = carousel.slides.map((s, idx) =>
          idx === safeSlideIdx ? { ...s, ...slidePatch } : s
        );
        onChangeCarousel({ ...carousel, slides: nextSlides });
      }
    } else {
      onChangePoster({ ...poster, ...patch });
    }
  };

  const photoOffsetX = displayPoster.photoOffsetX ?? 0;
  const photoOffsetY = displayPoster.photoOffsetY ?? 0;
  const photoZoom = displayPoster.photoZoom ?? 1;

  const currentTemplate =
    templates.find((t) => t.id === displayPoster.templateId) || templates[0];

  useEffect(() => {
    if (currentTemplate) {
      setTemplateDir(isHolidayTemplate(currentTemplate) ? 'ucapan' : 'master');
    }
  }, [currentTemplate?.id]);

  useEffect(() => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    renderPosterToCanvas(
      canvas,
      displayPoster,
      brandKit,
      currentTemplate,
      designMode === 'carousel'
        ? {
            current: safeSlideIdx + 1,
            total: carousel.slides.length,
            showSlideNumber: carousel.showSlideNumber,
          }
        : undefined
    );
  }, [
    displayPoster,
    brandKit,
    currentTemplate,
    activeCanvasRef,
    designMode,
    safeSlideIdx,
    carousel.slides.length,
    carousel.showSlideNumber,
  ]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const photoDataUrl = reader.result;
        if (designMode === 'carousel' && safeSlideIdx === 0) {
          onChangeCarousel({
            ...carousel,
            slides: carousel.slides.map((s, idx) =>
              idx === 0 || !s.photoUrl
                ? {
                    ...s,
                    photoUrl: photoDataUrl,
                    photoOffsetX: 0,
                    photoOffsetY: 0,
                    photoZoom: 1,
                  }
                : s
            ),
          });
        } else {
          updateContent({
            photoUrl: photoDataUrl,
            photoOffsetX: 0,
            photoOffsetY: 0,
            photoZoom: 1,
          });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!displayPoster.photoUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initOffsetX: photoOffsetX,
      initOffsetY: photoOffsetY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.dragging) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const nextX = Math.max(-100, Math.min(100, Math.round(dragStateRef.current.initOffsetX + dx * 0.6)));
    const nextY = Math.max(-100, Math.min(100, Math.round(dragStateRef.current.initOffsetY + dy * 0.6)));
    updateContent({
      photoOffsetX: nextX,
      photoOffsetY: nextY,
    });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleTemplateSelect = (tpl: MasterTemplate) => {
    if (designMode === 'carousel' && tpl.layout === 'galeri-kegiatan') {
      onChangePoster({
        ...poster,
        showHeader: tpl.showHeader,
        showFooter: tpl.showFooter,
        showWatermark: tpl.showWatermark,
      });
      onChangeCarousel({
        ...carousel,
        slides: carousel.slides.map((s, idx) => ({
          ...s,
          templateId: tpl.id,
          badgeText: idx === 0 ? tpl.badgeText || s.badgeText : s.badgeText,
        })),
      });
      return;
    }
    updateContent({
      templateId: tpl.id,
      badgeText: tpl.badgeText || displayPoster.badgeText,
      showHeader: tpl.showHeader,
      showFooter: tpl.showFooter,
      showWatermark: tpl.showWatermark,
    });
  };

  const handleQuickDownload = async (format: 'png' | 'jpg') => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    const blob = await canvasToBlob(canvas, format);
    const slug = (displayPoster.title || 'konten-desa-tobadak')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    const slideSuffix =
      designMode === 'carousel' ? `-slide-${String(safeSlideIdx + 1).padStart(2, '0')}` : '';
    downloadBlob(blob, `${slug}${slideSuffix}-${displayPoster.platform}.${format}`);
  };

  const handleDownloadAllCarousel = async () => {
    if (carousel.slides.length === 0) return;
    setZipBusy(true);
    try {
      const slug = (carousel.slides[0]?.title || 'carousel-desa-tobadak')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40);
      await downloadCarouselZip({
        carousel,
        posterState: poster,
        brandKit,
        templates,
        baseFilename: slug,
        format: 'both',
      });
    } finally {
      setZipBusy(false);
    }
  };

  const handleAddSlide = () => {
    if (carousel.slides.length >= 10) return;
    const num = carousel.slides.length + 1;
    const newSlide: CarouselSlide = {
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      templateId: activeSlide?.templateId || displayPoster.templateId,
      badgeText: `SLIDE ${num}`,
      title: `Poin Informasi ${num}`,
      subtitle: 'Tulis ringkasan atau detail informasi untuk slide ini.',
      dateLabel: displayPoster.dateLabel,
      photoUrl: activeSlide?.photoUrl || '',
      photoOffsetX: 0,
      photoOffsetY: 0,
      photoZoom: 1,
    };
    const nextSlides = [...carousel.slides, newSlide];
    onChangeCarousel({
      ...carousel,
      slides: nextSlides,
      activeIndex: nextSlides.length - 1,
    });
  };

  const handleDuplicateSlide = () => {
    if (!activeSlide || carousel.slides.length >= 10) return;
    const copy: CarouselSlide = {
      ...activeSlide,
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const nextSlides = [...carousel.slides];
    nextSlides.splice(safeSlideIdx + 1, 0, copy);
    onChangeCarousel({
      ...carousel,
      slides: nextSlides,
      activeIndex: safeSlideIdx + 1,
    });
  };

  const handleDeleteSlide = () => {
    if (carousel.slides.length <= 1) return;
    const nextSlides = carousel.slides.filter((_, idx) => idx !== safeSlideIdx);
    onChangeCarousel({
      ...carousel,
      slides: nextSlides,
      activeIndex: Math.max(0, Math.min(safeSlideIdx, nextSlides.length - 1)),
    });
  };

  const handleMoveSlide = (dir: -1 | 1) => {
    const target = safeSlideIdx + dir;
    if (target < 0 || target >= carousel.slides.length) return;
    const nextSlides = [...carousel.slides];
    const [moved] = nextSlides.splice(safeSlideIdx, 1);
    nextSlides.splice(target, 0, moved);
    onChangeCarousel({
      ...carousel,
      slides: nextSlides,
      activeIndex: target,
    });
  };

  const handleApplyPhotoToAll = () => {
    if (!activeSlide) return;
    onChangeCarousel({
      ...carousel,
      slides: carousel.slides.map((s) => ({
        ...s,
        photoUrl: activeSlide.photoUrl,
        photoOffsetX: activeSlide.photoOffsetX ?? 0,
        photoOffsetY: activeSlide.photoOffsetY ?? 0,
        photoZoom: activeSlide.photoZoom ?? 1,
      })),
    });
  };

  const handleApplyTemplateToAll = () => {
    if (!activeSlide) return;
    onChangeCarousel({
      ...carousel,
      slides: carousel.slides.map((s) => ({
        ...s,
        templateId: activeSlide.templateId,
      })),
    });
  };

  const handleSaveAsMaster = () => {
    const name = window.prompt('Nama template master baru:', `${currentTemplate?.name || 'Template'} Custom`);
    if (!name) return;
    onSaveMasterTemplate({
      id: `tpl-${Date.now()}`,
      name: name.trim(),
      category: 'Custom',
      description: 'Template master tersimpan permanen dari Design Studio.',
      layout: currentTemplate?.layout || 'photo-top',
      showHeader: displayPoster.showHeader,
      showFooter: displayPoster.showFooter,
      showWatermark: displayPoster.showWatermark,
      overlayStyle: currentTemplate?.overlayStyle || 'gradient-bottom',
      badgeText: displayPoster.badgeText || 'INFO DESA',
    });
  };

  const preset = PLATFORM_PRESETS[displayPoster.platform];

  const modeOptions: {
    id: DesignMode;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'single',
      title: 'Single Konten',
      subtitle: '1 gambar feed / story',
      icon: <ImageIcon className="h-4 w-4 shrink-0 text-emerald-400" />,
    },
    {
      id: 'carousel',
      title: 'Konten Carousel',
      subtitle: `Multi-slide (${carousel.slides.length} slide)`,
      icon: <Layers className="h-4 w-4 shrink-0 text-emerald-400" />,
    },
    {
      id: 'reels',
      title: 'Video Reels',
      subtitle: `Video MP4 (${reels.slides.length} slide)`,
      icon: <Film className="h-4 w-4 shrink-0 text-emerald-400" />,
    },
  ];

  const renderModeSwitcher = (columnsClass = 'grid-cols-1 sm:grid-cols-3') => (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-slate-300">
        Mode Desain Konten
      </label>
      <div className={`grid gap-2 ${columnsClass}`}>
        {modeOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChangeDesignMode(opt.id)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
              designMode === opt.id
                ? 'border-emerald-500 bg-emerald-500/15 text-white'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
            }`}
          >
            {opt.icon}
            <div className="min-w-0">
              <div className="truncate font-semibold">{opt.title}</div>
              <div className="truncate text-[11px] opacity-75">{opt.subtitle}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  if (designMode === 'reels') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          {renderModeSwitcher('grid-cols-1 sm:grid-cols-3')}
        </div>
        <ReelsStudio
          reels={reels}
          onChangeReels={onChangeReels}
          brandKit={brandKit}
          renderedBlob={reelsBlob}
          renderedExt={reelsExt}
          onRenderedVideo={onRenderedVideo}
        />
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      {/* Left Controls */}
      <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Design Konten
            </span>
            <h2 className="text-lg font-bold text-white">Editor Konten</h2>
          </div>
          <button
            type="button"
            onClick={handleSaveAsMaster}
            title="Simpan konfigurasi template ke penyimpanan permanen"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-500"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-emerald-400" />
            Simpan Master
          </button>
        </div>

        {/* Mode Konten Switcher */}
        {renderModeSwitcher('grid-cols-1 sm:grid-cols-3')}

        {/* Carousel Slide Navigator */}
        {designMode === 'carousel' && (
          <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-slate-950/90 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Layers className="h-3.5 w-3.5 text-emerald-400" />
                Slide Carousel ({safeSlideIdx + 1} / {carousel.slides.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleMoveSlide(-1)}
                  disabled={safeSlideIdx === 0}
                  title="Geser slide ke kiri"
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-emerald-500 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveSlide(1)}
                  disabled={safeSlideIdx >= carousel.slides.length - 1}
                  title="Geser slide ke kanan"
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-emerald-500 disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSlide}
                  disabled={carousel.slides.length >= 10}
                  title="Duplikat slide ini"
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-emerald-500 disabled:opacity-40"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSlide}
                  disabled={carousel.slides.length <= 1}
                  title="Hapus slide ini"
                  className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-rose-400 hover:border-rose-500 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleAddSlide}
                  disabled={carousel.slides.length >= 10}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  Tambah
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {carousel.slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    onChangeCarousel({ ...carousel, activeIndex: idx })
                  }
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                    idx === safeSlideIdx
                      ? 'border-emerald-500 bg-emerald-500/20 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Slide {idx + 1}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5 text-[11px]">
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={carousel.showSlideNumber}
                  onChange={(e) =>
                    onChangeCarousel({
                      ...carousel,
                      showSlideNumber: e.target.checked,
                    })
                  }
                  className="accent-emerald-500"
                />
                Tampilkan Nomor Slide (1/{carousel.slides.length})
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApplyTemplateToAll}
                  className="font-semibold text-emerald-400 hover:underline"
                >
                  Samakan Template
                </button>
                {displayPoster.photoUrl && (
                  <button
                    type="button"
                    onClick={handleApplyPhotoToAll}
                    className="font-semibold text-sky-400 hover:underline"
                  >
                    Samakan Foto
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Platform / Resolution */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            Resolusi Platform Tujuan
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(PLATFORM_PRESETS) as PlatformId[]).map((pid) => {
              const p = PLATFORM_PRESETS[pid];
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => updateContent({ platform: pid })}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    displayPoster.platform === pid
                      ? 'border-emerald-500 bg-emerald-500/15 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold">{p.label}</div>
                  <div className="text-[11px] opacity-75">{p.aspectLabel}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Template Directory Selector: Template Master vs Ucapan Hari Raya */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <LayoutTemplate className="h-3.5 w-3.5 text-emerald-400" />
              Direktori Template Desain
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setTemplateDir('master')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                templateDir === 'master'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Template Master</span>
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">
                {masterTemplates.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTemplateDir('ucapan')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                templateDir === 'ucapan'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <CalendarHeart className="h-3.5 w-3.5" />
              <span>Ucapan Hari Raya</span>
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">
                {holidayTemplates.length}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(templateDir === 'ucapan' ? holidayTemplates : masterTemplates).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleTemplateSelect(tpl)}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  displayPoster.templateId === tpl.id
                    ? 'border-emerald-500 bg-emerald-500/15 text-white'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">{tpl.name}</div>
                <div className="text-[11px] opacity-75">{tpl.category}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Text & Photo */}
        <div className="space-y-3 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Type className="h-3.5 w-3.5 text-emerald-400" />
              {designMode === 'carousel'
                ? `Konten Slide ${safeSlideIdx + 1} (${safeSlideIdx === 0 ? 'Cover' : 'Isi'})`
                : 'Teks & Foto'}
            </div>
            {designMode === 'carousel' && (
              <span className="text-[10px] text-emerald-400">
                {currentTemplate?.layout === 'galeri-kegiatan' && safeSlideIdx > 0
                  ? 'Slide 2+ hanya menampilkan foto'
                  : 'Isi teks berbeda tiap slide'}
              </span>
            )}
          </div>

          {designMode === 'carousel' &&
            currentTemplate?.layout === 'galeri-kegiatan' &&
            safeSlideIdx > 0 && (
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-300">
                Template <strong>Galeri Kegiatan</strong> hanya menampilkan keterangan teks di{' '}
                <strong>Slide 1</strong>. Slide {safeSlideIdx + 1} otomatis menampilkan{' '}
                <strong>foto kegiatan saja</strong> (dengan header &amp; footer Pemdes).
              </div>
            )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Badge Kategori
              </label>
              <input
                type="text"
                value={displayPoster.badgeText}
                onChange={(e) =>
                  updateContent({ badgeText: e.target.value })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Label Tanggal
              </label>
              <input
                type="text"
                value={displayPoster.dateLabel}
                onChange={(e) =>
                  updateContent({ dateLabel: e.target.value })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">
              {designMode === 'carousel'
                ? `Judul Slide ${safeSlideIdx + 1}`
                : 'Judul Konten'}
            </label>
            <textarea
              rows={2}
              value={displayPoster.title}
              onChange={(e) =>
                updateContent({ title: e.target.value })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">
              {designMode === 'carousel'
                ? `Isi Teks / Konten Slide ${safeSlideIdx + 1}`
                : 'Subjudul / Ringkasan'}
            </label>
            <textarea
              rows={designMode === 'carousel' ? 4 : 2}
              value={displayPoster.subtitle}
              onChange={(e) =>
                updateContent({ subtitle: e.target.value })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950 px-3 py-2.5 text-xs font-medium text-slate-200 hover:border-emerald-500">
            <Upload className="h-4 w-4 text-emerald-400" />
            {designMode === 'carousel'
              ? `Ganti Foto Slide ${safeSlideIdx + 1} (Sementara)`
              : 'Ganti Foto Konten (Sementara)'}
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </label>

          {/* Adjust Photo Position & Zoom */}
          {displayPoster.photoUrl && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Move className="h-3.5 w-3.5 text-emerald-400" />
                  Atur Posisi & Zoom Foto
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateContent({
                      photoOffsetX: 0,
                      photoOffsetY: 0,
                      photoZoom: 1,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {/* Quick Framing Presets */}
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Atas (Wajah)', y: 100 },
                  { label: 'Tengah', y: 0 },
                  { label: 'Bawah', y: -100 },
                ].map((pos) => (
                  <button
                    key={pos.label}
                    type="button"
                    onClick={() =>
                      updateContent({ photoOffsetY: pos.y })
                    }
                    className={`rounded-lg border py-1 text-[11px] font-semibold transition ${
                      photoOffsetY === pos.y
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Geser Atas / Bawah</span>
                  <span>{photoOffsetY > 0 ? `+${photoOffsetY}%` : `${photoOffsetY}%`}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={2}
                  value={photoOffsetY}
                  onChange={(e) =>
                    updateContent({
                      photoOffsetY: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Geser Kiri / Kanan</span>
                  <span>{photoOffsetX > 0 ? `+${photoOffsetX}%` : `${photoOffsetX}%`}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={2}
                  value={photoOffsetX}
                  onChange={(e) =>
                    updateContent({
                      photoOffsetX: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Zoom Foto</span>
                  <span>{Math.round(photoZoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.5}
                  step={0.05}
                  value={photoZoom}
                  onChange={(e) =>
                    updateContent({
                      photoZoom: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Font, Colors & Elements */}
        <div className="space-y-3 border-t border-slate-800 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Palette className="h-3.5 w-3.5 text-emerald-400" />
            Font, Warna & Elemen
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-1">
              <label className="mb-1 block text-[11px] text-slate-400">
                Warna Utama
              </label>
              <input
                type="color"
                value={displayPoster.primaryColor}
                onChange={(e) =>
                  updateContent({ primaryColor: e.target.value })
                }
                className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
              />
            </div>
            <div className="col-span-1">
              <label className="mb-1 block text-[11px] text-slate-400">
                Warna Aksen
              </label>
              <input
                type="color"
                value={displayPoster.accentColor}
                onChange={(e) =>
                  updateContent({ accentColor: e.target.value })
                }
                className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-1"
              />
            </div>
            <div className="col-span-1">
              <label className="mb-1 block text-[11px] text-slate-400">Font</label>
              <select
                value={displayPoster.fontFamily}
                onChange={(e) =>
                  updateContent({ fontFamily: e.target.value })
                }
                className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>Gelap Overlay Foto</span>
              <span>{Math.round(displayPoster.overlayOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.95}
              step={0.05}
              value={displayPoster.overlayOpacity}
              onChange={(e) =>
                updateContent({
                  overlayOpacity: parseFloat(e.target.value),
                })
              }
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={displayPoster.showHeader}
                onChange={(e) =>
                  updateContent({ showHeader: e.target.checked })
                }
                className="accent-emerald-500"
              />
              Header Logo
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={displayPoster.showFooter}
                onChange={(e) =>
                  updateContent({ showFooter: e.target.checked })
                }
                className="accent-emerald-500"
              />
              Footer Desa
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={displayPoster.showWatermark}
                onChange={(e) =>
                  updateContent({ showWatermark: e.target.checked })
                }
                className="accent-emerald-500"
              />
              Watermark
            </label>
          </div>
        </div>
      </div>

      {/* Right Preview */}
      <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:sticky lg:top-28 lg:col-span-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Redaksi Pemdes Tobadak • Live Preview
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <Eye className="h-4 w-4 text-slate-400" />
              <span className="text-sm font-bold text-white">
                {preset.label} ({preset.aspectLabel})
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {designMode === 'carousel' && (
              <button
                type="button"
                disabled={zipBusy}
                onClick={handleDownloadAllCarousel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {zipBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileArchive className="h-3.5 w-3.5" />
                )}
                Unduh Semua Slide (.ZIP)
              </button>
            )}
            <button
              type="button"
              onClick={() => handleQuickDownload('png')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              {designMode === 'carousel' ? 'Slide PNG' : 'Unduh PNG'}
            </button>
            <button
              type="button"
              onClick={() => handleQuickDownload('jpg')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              <Download className="h-3.5 w-3.5" />
              {designMode === 'carousel' ? 'Slide JPG' : 'Unduh JPG'}
            </button>
          </div>
        </div>

        {designMode === 'carousel' && (
          <div className="mb-3 flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
            <button
              type="button"
              disabled={safeSlideIdx === 0}
              onClick={() =>
                onChangeCarousel({
                  ...carousel,
                  activeIndex: Math.max(0, safeSlideIdx - 1),
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-emerald-500 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>

            <div className="flex items-center gap-1.5">
              {carousel.slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    onChangeCarousel({ ...carousel, activeIndex: idx })
                  }
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-2.5 rounded-full transition-all ${
                    idx === safeSlideIdx
                      ? 'w-6 bg-emerald-400'
                      : 'w-2.5 bg-slate-600 hover:bg-slate-400'
                  }`}
                />
              ))}
              <span className="ml-2 text-xs font-bold text-slate-300">
                Slide {safeSlideIdx + 1} / {carousel.slides.length}
              </span>
            </div>

            <button
              type="button"
              disabled={safeSlideIdx >= carousel.slides.length - 1}
              onClick={() =>
                onChangeCarousel({
                  ...carousel,
                  activeIndex: Math.min(
                    carousel.slides.length - 1,
                    safeSlideIdx + 1
                  ),
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-emerald-500 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-col items-center">
          <canvas
            ref={activeCanvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`block h-auto w-full rounded-xl shadow-lg ${
              displayPoster.platform === 'ig_story' ? 'max-w-[400px]' : ''
            } ${
              displayPoster.photoUrl ? 'cursor-grab touch-none active:cursor-grabbing' : ''
            }`}
          />
          {displayPoster.photoUrl && (
            <p className="mt-2.5 text-center text-[11px] text-slate-500">
              Tips: Klik &amp; geser langsung pada preview foto atau pakai panel{' '}
              <strong className="text-slate-700">Atur Posisi &amp; Zoom Foto</strong> di kiri.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
