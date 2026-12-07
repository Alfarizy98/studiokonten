import { FONT_OPTIONS, PLATFORM_PRESETS } from './constants.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderBrandKitModal(brandKit, templates) {
  return `
    <div class="modal-backdrop" data-modal="brand">
      <div class="modal-box">
        <div class="card-header">
          <div>
            <span class="eyebrow">Penyimpanan Permanen</span>
            <h2 class="card-title">Brand Kit Pemerintah Desa</h2>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-action="close-modal">Tutup</button>
        </div>

        <form id="brand-kit-form" class="stack-sm">
          <div class="grid-2">
            <div class="field">
              <label>Nama Desa / Instansi</label>
              <input class="input" name="villageName" value="${escapeHtml(brandKit.villageName)}" required />
            </div>
            <div class="field">
              <label>Kecamatan</label>
              <input class="input" name="districtName" value="${escapeHtml(brandKit.districtName)}" />
            </div>
            <div class="field">
              <label>Website Desa (untuk Radar Berita & Footer)</label>
              <input class="input" name="websiteUrl" value="${escapeHtml(brandKit.websiteUrl || '')}" />
            </div>
            <div class="field">
              <label>Akun Media Sosial</label>
              <input class="input" name="socialHandle" value="${escapeHtml(brandKit.socialHandle || '')}" />
            </div>
          </div>

          <div class="grid-3">
            <div class="field">
              <label>Warna Utama</label>
              <input type="color" class="color-input" name="primary" value="${escapeHtml(brandKit.colors.primary)}" />
            </div>
            <div class="field">
              <label>Warna Sekunder</label>
              <input type="color" class="color-input" name="secondary" value="${escapeHtml(brandKit.colors.secondary)}" />
            </div>
            <div class="field">
              <label>Warna Aksen</label>
              <input type="color" class="color-input" name="accent" value="${escapeHtml(brandKit.colors.accent)}" />
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Font Default</label>
              <select class="select" name="fontFamily">
                ${FONT_OPTIONS.map(
                  (f) =>
                    `<option value="${escapeHtml(f)}" ${brandKit.fontFamily === f ? 'selected' : ''}>${escapeHtml(f)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="field">
              <label>Template Default</label>
              <select class="select" name="defaultTemplateId">
                ${templates
                  .map(
                    (t) =>
                      `<option value="${escapeHtml(t.id)}" ${brandKit.defaultTemplateId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Teks Watermark</label>
              <input class="input" name="watermarkText" value="${escapeHtml(brandKit.watermarkText || '')}" />
            </div>
            <div class="field">
              <label>Posisi Watermark</label>
              <select class="select" name="watermarkPosition">
                ${['bottom-right', 'bottom-left', 'top-right', 'center']
                  .map(
                    (pos) =>
                      `<option value="${pos}" ${brandKit.watermarkPosition === pos ? 'selected' : ''}>${pos}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid-2">
            <label class="upload-box">
              Upload Logo Kabupaten
              <input type="file" accept="image/*" id="brand-regency-logo" class="hidden" />
            </label>
            <label class="upload-box">
              Upload Logo Desa / Kemendes
              <input type="file" accept="image/*" id="brand-village-logo" class="hidden" />
            </label>
          </div>

          <div class="row-between" style="margin-top:8px">
            <span style="font-size:11px;color:var(--muted)">Disimpan permanen ke storage/permanent/brand-kit.json</span>
            <button type="submit" class="btn btn-primary">Simpan Brand Kit</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderSettingsModal(settings) {
  return `
    <div class="modal-backdrop" data-modal="settings">
      <div class="modal-box">
        <div class="card-header">
          <div>
            <span class="eyebrow">Pengaturan Studio</span>
            <h2 class="card-title">Akun Operator & AI Provider</h2>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-action="close-modal">Tutup</button>
        </div>

        <form id="settings-form" class="stack-sm">
          <div class="grid-2">
            <div class="field">
              <label>Nama Operator</label>
              <input class="input" name="operatorName" value="${escapeHtml(settings.operatorName)}" />
            </div>
            <div class="field">
              <label>Jabatan / Peran</label>
              <input class="input" name="operatorRole" value="${escapeHtml(settings.operatorRole)}" />
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>AI Provider</label>
              <select class="select" name="aiProvider">
                <option value="auto" ${settings.aiProvider === 'auto' ? 'selected' : ''}>Auto (Gemini → OpenAI → Offline)</option>
                <option value="gemini" ${settings.aiProvider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
                <option value="openai" ${settings.aiProvider === 'openai' ? 'selected' : ''}>OpenAI</option>
              </select>
            </div>
            <div class="field">
              <label>Platform Default</label>
              <select class="select" name="defaultPlatform">
                ${Object.values(PLATFORM_PRESETS)
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${settings.defaultPlatform === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Gemini API Key (Opsional)</label>
              <input type="password" class="input" name="geminiApiKey" value="${escapeHtml(settings.geminiApiKey || '')}" placeholder="AIza..." />
            </div>
            <div class="field">
              <label>OpenAI API Key (Opsional)</label>
              <input type="password" class="input" name="openaiApiKey" value="${escapeHtml(settings.openaiApiKey || '')}" placeholder="sk-..." />
            </div>
          </div>

          <div class="field">
            <label>Batas Waktu Sesi Sementara (Menit)</label>
            <input type="number" min="10" max="240" class="input" name="sessionTtlMinutes" value="${Number(settings.sessionTtlMinutes || 60)}" />
          </div>

          <div class="row-between" style="margin-top:8px">
            <span style="font-size:11px;color:var(--muted)">Disimpan permanen ke storage/permanent/settings.json</span>
            <button type="submit" class="btn btn-primary">Simpan Pengaturan</button>
          </div>
        </form>
      </div>
    </div>
  `;
}
