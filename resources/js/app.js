class PartialLoader {
  constructor(config) {
    this.config = config;
  }

  async loadAll() {
    const tasks = this.config.map(async ({ targetId, path }) => {
      const target = document.getElementById(targetId);
      if (!target) {
        return;
      }

      const response = await fetch(path);
      if (!response.ok) {
        throw new Error(`Gagal memuat partial: ${path}`);
      }

      target.innerHTML = await response.text();
    });

    await Promise.all(tasks);
  }
}

class CsvService {
  async load(path) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Gagal memuat file data: ${path}`);
    }

    const text = await response.text();
    return this.parse(text);
  }

  parse(csvText) {
    const normalizedText = csvText.replace(/^\uFEFF/, "").trim();
    if (!normalizedText) {
      return [];
    }

    const lines = normalizedText.split(/\r?\n/).filter(Boolean);
    const headers = this.parseLine(lines[0]);

    return lines.slice(1).map((line) => {
      const values = this.parseLine(line);
      return headers.reduce((record, header, index) => {
        record[header] = values[index] ?? "";
        return record;
      }, {});
    });
  }

  parseLine(line) {
    const result = [];
    let currentValue = "";
    let insideQuotes = false;

    for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      const nextCharacter = line[index + 1];

      if (character === '"') {
        if (insideQuotes && nextCharacter === '"') {
          currentValue += '"';
          index += 1;
        } else {
          insideQuotes = !insideQuotes;
        }
        continue;
      }

      if (character === ';' && !insideQuotes) {
        result.push(currentValue.trim());
        currentValue = "";
        continue;
      }

      currentValue += character;
    }

    result.push(currentValue.trim());
    return result;
  }
}

class DataSectionRenderer {
  constructor(csvService) {
    this.csvService = csvService;
    this.metaPath = './resources/excel/data-section-meta.csv';
    this.cardsPath = './resources/excel/data-cards.csv';
    this.pyramidPath = './resources/excel/data-pyramid.csv';
    this.pyramidSummaryPath = './resources/excel/data-pyramid-summary.csv';
    this.pyramidAnalysisPath = './resources/excel/data-pyramid-analysis.csv';
    this.sectionOrder = [
      'data-kualitas',
      'data-kuantitas',
      'data-mobilitas',
      'data-pembangunan',
      'data-pyramid',
      'data-administrasi',
      'data-potensi'
    ];
    this.cardLayouts = {
      'data-kualitas': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' }
      ],
      'data-kuantitas': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8' },
        { group: 'secondary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' }
      ],
      'data-mobilitas': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' }
      ],
      'data-pembangunan': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' },
        { group: 'secondary', className: 'grid md:grid-cols-2 lg:grid-cols-3 gap-6 mt-8' }
      ],
      'data-administrasi': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' }
      ],
      'data-potensi': [
        { group: 'primary', className: 'grid md:grid-cols-2 lg:grid-cols-4 gap-6' }
      ]
    };
  }

  async render() {
    const container = document.getElementById('data-sections-container');
    const title = document.getElementById('data-title');

    if (!container || !title) {
      return;
    }

    const [metaRows, cardRows, pyramidRows, pyramidSummaryRows, pyramidAnalysisRows] = await Promise.all([
      this.csvService.load(this.metaPath),
      this.csvService.load(this.cardsPath),
      this.csvService.load(this.pyramidPath),
      this.csvService.load(this.pyramidSummaryPath),
      this.csvService.load(this.pyramidAnalysisPath)
    ]);

    const metaMap = metaRows.reduce((result, item) => {
      result[item.key] = item;
      return result;
    }, {});

    title.textContent = metaMap.page?.title ?? 'Data Kelurahan';

    container.innerHTML = this.sectionOrder.map((sectionId) => {
      if (sectionId === 'data-pyramid') {
        return this.renderPyramidSection(metaMap[sectionId], metaMap.analysis, pyramidRows, pyramidSummaryRows, pyramidAnalysisRows);
      }

      return this.renderCardSection(metaMap[sectionId], cardRows.filter((item) => item.sectionId === sectionId));
    }).join('');
  }

  renderCardSection(meta, items) {
    if (!meta || items.length === 0) {
      return '';
    }

    const layouts = this.cardLayouts[items[0].sectionId] ?? [];
    const content = layouts.map((layout) => {
      const groupItems = items.filter((item) => item.group === layout.group);
      if (groupItems.length === 0) {
        return '';
      }

      return `
        <div class="${layout.className}">
          ${groupItems.map((item) => this.renderCard(item)).join('')}
        </div>
      `;
    }).join('');

    return `
      <div id="${this.escapeHtml(items[0].sectionId)}" class="mb-12">
        <h3 class="text-2xl font-bold text-blue-800 mb-6 text-center">${this.escapeHtml(meta.title)}</h3>
        ${content}
      </div>
    `;
  }

  renderCard(item) {
    return `
      <div class="data-card bg-white p-6 rounded-xl card-shadow text-center">
        <div class="w-16 h-16 ${this.escapeHtml(item.bgClass)} rounded-full flex items-center justify-center mx-auto mb-4">
          ${this.renderIcon(item.iconKey, item.textClass)}
        </div>
        <h4 class="text-2xl font-bold text-blue-800 mb-2">${this.escapeHtml(item.value)}</h4>
        <p class="text-gray-600">${this.escapeHtml(item.label)}</p>
      </div>
    `;
  }

  renderPyramidSection(meta, analysisMeta, rows, summaryRows, analysisRows) {
    if (!meta) {
      return '';
    }

    const maxValue = rows.reduce((max, item) => {
      return Math.max(max, this.parseNumeric(item.male), this.parseNumeric(item.female));
    }, 0);

    const chartRows = rows.map((item) => {
      const male = this.parseNumeric(item.male);
      const female = this.parseNumeric(item.female);
      const maleWidth = maxValue === 0 ? 0 : (male / maxValue) * 100;
      const femaleWidth = maxValue === 0 ? 0 : (female / maxValue) * 100;

      return `
        <div class="flex items-center justify-center">
          <div class="w-1/2 flex justify-end pr-2">
            <div class="bg-blue-500 h-6 flex items-center justify-end pr-2 text-white text-xs font-medium rounded-l" style="width: ${maleWidth.toFixed(1)}%;">
              ${this.escapeHtml(item.male)}
            </div>
          </div>
          <div class="w-16 text-center text-xs font-medium text-gray-700 bg-gray-100 py-1">
            ${this.escapeHtml(item.ageGroup)}
          </div>
          <div class="w-1/2 flex justify-start pl-2">
            <div class="bg-pink-500 h-6 flex items-center justify-start pl-2 text-white text-xs font-medium rounded-r" style="width: ${femaleWidth.toFixed(1)}%;">
              ${this.escapeHtml(item.female)}
            </div>
          </div>
        </div>
      `;
    }).join('');

    const summaries = summaryRows.map((item) => `
      <div class="text-center p-4 ${this.escapeHtml(item.bgClass)} rounded-lg">
        <div class="text-2xl font-bold ${this.escapeHtml(item.textClass)}">
          ${this.escapeHtml(item.value)}
        </div>
        <div class="text-sm text-gray-600">
          ${this.escapeHtml(item.label)}
        </div>
        <div class="text-xs text-gray-500 mt-1">
          ${this.escapeHtml(item.description)}
        </div>
      </div>
    `).join('');

    const halfAnalysis = analysisRows.filter((item) => item.layout === 'half').map((item) => this.renderAnalysisCard(item)).join('');
    const fullAnalysis = analysisRows.filter((item) => item.layout === 'full').map((item) => this.renderAnalysisFull(item)).join('');

    return `
      <div id="data-pyramid" class="mb-12">
        <h3 class="text-2xl font-bold text-blue-800 mb-6 text-center">${this.escapeHtml(meta.title)}</h3>
        <div class="bg-white p-8 rounded-xl card-shadow">
          <div class="mb-6 text-center">
            <p class="text-gray-600">${this.escapeHtml(meta.subtitle)}</p>
          </div>
          <div class="max-w-4xl mx-auto">
            <div class="flex justify-center mb-6 space-x-8">
              <div class="flex items-center">
                <div class="w-4 h-4 bg-blue-500 rounded mr-2"></div><span class="text-sm text-gray-600">Laki-laki</span>
              </div>
              <div class="flex items-center">
                <div class="w-4 h-4 bg-pink-500 rounded mr-2"></div><span class="text-sm text-gray-600">Perempuan</span>
              </div>
            </div>
            <div class="space-y-1">
              ${chartRows}
            </div>
            <div class="mt-8 grid md:grid-cols-3 gap-6">
              ${summaries}
            </div>
            <div class="mt-6 p-4 bg-gradient-to-r from-blue-50 to-pink-50 rounded-lg">
              <h4 class="font-semibold text-gray-800 mb-2">${this.escapeHtml(analysisMeta?.title ?? 'Analisis Kelompok Usia')}</h4>
              <div class="grid md:grid-cols-2 gap-4 text-sm text-gray-600">
                ${halfAnalysis}
              </div>
              ${fullAnalysis}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderAnalysisCard(item) {
    return `
      <div>
        <strong>${this.escapeHtml(item.title)}:</strong>
        <ul class="mt-1 space-y-1 list-disc list-inside">
          <li>${this.escapeHtml(item.item1)}</li>
          <li>${this.escapeHtml(item.item2)}</li>
        </ul>
      </div>
    `;
  }

  renderAnalysisFull(item) {
    return `
      <div class="mt-4 text-sm text-gray-600">
        <strong>${this.escapeHtml(item.title)}:</strong>
        <ul class="mt-1 space-y-1 list-disc list-inside">
          <li>${this.escapeHtml(item.item1)}</li>
          <li>${this.escapeHtml(item.item2)}</li>
        </ul>
      </div>
    `;
  }

  renderIcon(iconKey, textClass) {
    const paths = {
      'star': '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />',
      'document': '<path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z" />',
      'check-circle': '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />',
      'home': '<path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />',
      'people': '<path d="M16 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm4 18v-6h2.5l-2.54-7.63A2.996 2.996 0 0 0 17.06 7H16c-.8 0-1.54.37-2.01.99L12 10.5 10.01 7.99A2.996 2.996 0 0 0 8.01 7H6.94c-1.4 0-2.59.85-3.1 2.15L1.5 16H4v6h2v-6h2.5l2.5-7.5 2.5 7.5H16v6h4z" />',
      'user-card': '<path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z" />',
      'male': '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.5 2.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5S9 6.83 9 6s.67-1.5 1.5-1.5zm3 0c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5S12 6.83 12 6s.67-1.5 1.5-1.5zM12 20c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08C16.71 18.72 14.5 20 12 20z" />',
      'female': '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />',
      'mountain': '<path d="M14 6l-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22L14 6z" />',
      'vehicle': '<path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z" />',
      'location': '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />',
      'clock': '<path d="M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z" />',
      'money': '<path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z" />',
      'document-file': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" />'
    };

    const path = paths[iconKey] ?? paths.star;
    return `<svg class="w-8 h-8 ${this.escapeHtml(textClass)}" fill="currentColor" viewBox="0 0 24 24">${path}</svg>`;
  }

  parseNumeric(value) {
    return Number.parseFloat(String(value).replace(/,/g, '')) || 0;
  }

  escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

class NavigationController {
  init() {
    this.header = document.querySelector('header');
    this.menuToggle = document.getElementById('menu-toggle');
    this.mobileMenu = document.getElementById('mobile-menu');
    this.dataMenuToggle = document.getElementById('data-menu-toggle');
    this.dataDropdown = document.getElementById('data-dropdown');
    this.mobileDataToggle = document.getElementById('mobile-data-toggle');
    this.mobileDataSubmenu = document.getElementById('mobile-data-submenu');
    this.mobileDataArrow = document.getElementById('mobile-data-arrow');

    this.bindEvents();
  }

  bindEvents() {
    if (this.menuToggle && this.mobileMenu) {
      this.menuToggle.addEventListener('click', () => {
        this.mobileMenu.classList.toggle('hidden');
      });
    }

    if (this.dataMenuToggle && this.dataDropdown) {
      this.dataMenuToggle.addEventListener('click', (event) => {
        event.preventDefault();
        this.dataDropdown.classList.toggle('hidden');
      });

      document.addEventListener('click', (event) => {
        const clickedInsideToggle = this.dataMenuToggle.contains(event.target);
        const clickedInsideDropdown = this.dataDropdown.contains(event.target);

        if (!clickedInsideToggle && !clickedInsideDropdown) {
          this.dataDropdown.classList.add('hidden');
        }
      });
    }

    if (this.mobileDataToggle && this.mobileDataSubmenu) {
      this.mobileDataToggle.addEventListener('click', (event) => {
        event.preventDefault();
        this.mobileDataSubmenu.classList.toggle('hidden');
        this.mobileDataArrow?.classList.toggle('rotate-180');
      });
    }

    document.querySelectorAll('#mobile-menu a[href], #nav-menu a[href], #data-dropdown a[href]').forEach((link) => {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href');

        this.mobileMenu?.classList.add('hidden');
        this.dataDropdown?.classList.add('hidden');

        if (!href || !href.startsWith('#')) {
          return;
        }

        const targetElement = document.querySelector(href);
        if (!targetElement) {
          return;
        }

        event.preventDefault();
        this.scrollToSection(targetElement, href);
      });
    });
  }

  scrollToSection(targetElement, hash) {
    const startPosition = window.scrollY;
    const headerHeight = this.header?.offsetHeight ?? 0;
    const extraOffset = 16;
    const targetPosition = Math.max(
      targetElement.getBoundingClientRect().top + window.scrollY - headerHeight - extraOffset,
      0
    );
    const distance = targetPosition - startPosition;
    const duration = 850;
    let startTime = null;

    const step = (currentTime) => {
      if (startTime === null) {
        startTime = currentTime;
      }

      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = this.easeInOutCubic(progress);

      window.scrollTo(0, startPosition + distance * easedProgress);

      if (progress < 1) {
        window.requestAnimationFrame(step);
        return;
      }

      if (window.location.hash !== hash) {
        window.history.replaceState(null, '', hash);
      }
    };

    window.requestAnimationFrame(step);
  }

  easeInOutCubic(progress) {
    if (progress < 0.5) {
      return 4 * progress * progress * progress;
    }

    return 1 - Math.pow(-2 * progress + 2, 3) / 2;
  }
}

class App {
  constructor() {
    this.loader = new PartialLoader([
      { targetId: 'header-partial', path: './resources/partials/header.html' },
      { targetId: 'hero-partial', path: './resources/partials/hero.html' },
      { targetId: 'profile-partial', path: './resources/partials/profile.html' },
      { targetId: 'data-partial', path: './resources/partials/data.html' },
      { targetId: 'map-partial', path: './resources/partials/map.html' },
      { targetId: 'poktan-partial', path: './resources/partials/poktan.html' },
      { targetId: 'services-partial', path: './resources/partials/services.html' },
      { targetId: 'contact-partial', path: './resources/partials/contact.html' },
      { targetId: 'footer-partial', path: './resources/partials/footer.html' }
    ]);
    this.csvService = new CsvService();
    this.dataSectionRenderer = new DataSectionRenderer(this.csvService);
    this.navigationController = new NavigationController();
  }

  async boot() {
    try {
      await this.loader.loadAll();
      await this.dataSectionRenderer.render();
      this.navigationController.init();
    } catch (error) {
      console.error(error);
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const app = new App();
  await app.boot();
});
