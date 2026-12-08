import { FONT_OPTIONS, PLATFORM_PRESETS } from './constants.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const inputCls =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#1d2649] shadow-inner focus:border-[#0088cc] focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20';
const labelCls = 'mb-1 block text-[11px] font-bold text-slate-600';

export function renderBrandKitModal(brandKit, templates) {
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-[#052240]/60 p-4 backdrop-blur-sm" data-modal="brand">
      <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#dadff1] border-t-4 border-t-[#ffc91b] bg-white p-6 shadow-2xl">
        <div class="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <span class="text-[11px] font-bold uppercase tracking-wider text-[#0088cc]">Penyimpanan Permanen</span>
            <h2 class="text-lg font-extrabold text-[#093b6e]">Brand Kit Pemerintah Desa</h2>
          </div>
          <button type="button" class="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#0088cc] hover:text-[#093b6e]" data-action="close-modal">Tutup</button>
        </div>

        <form id="brand-kit-form" class="space-y-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">Nama Desa / Instansi</label>
              <input class="${inputCls}" name="villageName" value="${escapeHtml(brandKit.villageName)}" required />
            </div>
            <div>
              <label class="${labelCls}">Kecamatan</label>
              <input class="${inputCls}" name="districtName" value="${escapeHtml(brandKit.districtName)}" />
            </div>
            <div>
              <label class="${labelCls}">Website Desa (Radar Berita &amp; Footer)</label>
              <input class="${inputCls}" name="websiteUrl" value="${escapeHtml(brandKit.websiteUrl || '')}" />
            </div>
            <div>
              <label class="${labelCls}">Akun Media Sosial</label>
              <input class="${inputCls}" name="socialHandle" value="${escapeHtml(brandKit.socialHandle || '')}" />
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="${labelCls}">Warna Utama</label>
              <input type="color" class="h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white p-1" name="primary" value="${escapeHtml(brandKit.colors.primary)}" />
            </div>
            <div>
              <label class="${labelCls}">Warna Sekunder</label>
              <input type="color" class="h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white p-1" name="secondary" value="${escapeHtml(brandKit.colors.secondary)}" />
            </div>
            <div>
              <label class="${labelCls}">Warna Aksen</label>
              <input type="color" class="h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white p-1" name="accent" value="${escapeHtml(brandKit.colors.accent)}" />
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">Font Default</label>
              <select class="${inputCls}" name="fontFamily">
                ${FONT_OPTIONS.map(
                  (f) =>
                    `<option value="${escapeHtml(f)}" ${brandKit.fontFamily === f ? 'selected' : ''}>${escapeHtml(f)}</option>`
                ).join('')}
              </select>
            </div>
            <div>
              <label class="${labelCls}">Template Default</label>
              <select class="${inputCls}" name="defaultTemplateId">
                ${templates
                  .map(
                    (t) =>
                      `<option value="${escapeHtml(t.id)}" ${brandKit.defaultTemplateId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">Teks Watermark</label>
              <input class="${inputCls}" name="watermarkText" value="${escapeHtml(brandKit.watermarkText || '')}" />
            </div>
            <div>
              <label class="${labelCls}">Posisi Watermark</label>
              <select class="${inputCls}" name="watermarkPosition">
                ${['bottom-right', 'bottom-left', 'top-right', 'center']
                  .map(
                    (pos) =>
                      `<option value="${pos}" ${brandKit.watermarkPosition === pos ? 'selected' : ''}>${pos}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-[#093b6e] transition hover:border-[#0088cc]">
              Upload Logo Kabupaten
              <input type="file" accept="image/*" id="brand-regency-logo" class="hidden" />
            </label>
            <label class="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-[#093b6e] transition hover:border-[#0088cc]">
              Upload Logo Desa / Kemendes
              <input type="file" accept="image/*" id="brand-village-logo" class="hidden" />
            </label>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <span class="text-[11px] text-slate-500">Disimpan permanen ke storage/permanent/brand-kit.json</span>
            <button type="submit" class="rounded-xl bg-[#0088cc] px-5 py-2 text-xs font-bold text-white shadow transition hover:bg-[#0099e6]">Simpan Brand Kit</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderSettingsModal(settings) {
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-[#052240]/60 p-4 backdrop-blur-sm" data-modal="settings">
      <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#dadff1] border-t-4 border-t-[#ffc91b] bg-white p-6 shadow-2xl">
        <div class="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <span class="text-[11px] font-bold uppercase tracking-wider text-[#0088cc]">Pengaturan Studio</span>
            <h2 class="text-lg font-extrabold text-[#093b6e]">Akun Operator &amp; AI Provider</h2>
          </div>
          <button type="button" class="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#0088cc] hover:text-[#093b6e]" data-action="close-modal">Tutup</button>
        </div>

        <form id="settings-form" class="space-y-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">Nama Operator</label>
              <input class="${inputCls}" name="operatorName" value="${escapeHtml(settings.operatorName)}" />
            </div>
            <div>
              <label class="${labelCls}">Jabatan / Peran</label>
              <input class="${inputCls}" name="operatorRole" value="${escapeHtml(settings.operatorRole)}" />
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">AI Provider</label>
              <select class="${inputCls}" name="aiProvider">
                <option value="auto" ${settings.aiProvider === 'auto' ? 'selected' : ''}>Auto (Gemini → OpenAI → Offline)</option>
                <option value="gemini" ${settings.aiProvider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
                <option value="openai" ${settings.aiProvider === 'openai' ? 'selected' : ''}>OpenAI</option>
              </select>
            </div>
            <div>
              <label class="${labelCls}">Platform Default</label>
              <select class="${inputCls}" name="defaultPlatform">
                ${Object.values(PLATFORM_PRESETS)
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${settings.defaultPlatform === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="${labelCls}">Gemini API Key (Opsional)</label>
              <input type="password" class="${inputCls}" name="geminiApiKey" value="${escapeHtml(settings.geminiApiKey || '')}" placeholder="AIza..." />
            </div>
            <div>
              <label class="${labelCls}">OpenAI API Key (Opsional)</label>
              <input type="password" class="${inputCls}" name="openaiApiKey" value="${escapeHtml(settings.openaiApiKey || '')}" placeholder="sk-..." />
            </div>
          </div>

          <div>
            <label class="${labelCls}">Batas Waktu Sesi Sementara (Menit)</label>
            <input type="number" min="10" max="240" class="${inputCls}" name="sessionTtlMinutes" value="${Number(settings.sessionTtlMinutes || 60)}" />
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <span class="text-[11px] text-slate-500">Disimpan permanen ke storage/permanent/settings.json</span>
            <button type="submit" class="rounded-xl bg-[#0088cc] px-5 py-2 text-xs font-bold text-white shadow transition hover:bg-[#0099e6]">Simpan Pengaturan</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
