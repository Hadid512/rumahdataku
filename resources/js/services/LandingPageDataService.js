import { landingDataFiles } from "../data/landingData.js";

export class LandingPageDataService {
  constructor(fileMap = landingDataFiles) {
    this.fileMap = fileMap;
  }

  async getPageData() {
    const [heroRows, heroHighlightRows, statRows, featureRows, catalogRows, testimonialRows, contactRows, footerRows] = await Promise.all([
      this.loadCsv(this.fileMap.hero),
      this.loadCsv(this.fileMap.heroHighlights),
      this.loadCsv(this.fileMap.stats),
      this.loadCsv(this.fileMap.features),
      this.loadCsv(this.fileMap.catalog),
      this.loadCsv(this.fileMap.testimonials),
      this.loadCsv(this.fileMap.contact),
      this.loadCsv(this.fileMap.footer)
    ]);

    const hero = heroRows[0] ?? {};
    const contact = contactRows[0] ?? {};
    const footer = footerRows[0] ?? {};

    return {
      hero: {
        badge: hero.badge ?? "",
        title: hero.title ?? "",
        description: hero.description ?? "",
        primaryAction: {
          label: hero.primaryLabel ?? "",
          href: hero.primaryHref ?? "#"
        },
        secondaryAction: {
          label: hero.secondaryLabel ?? "",
          href: hero.secondaryHref ?? "#"
        },
        highlights: heroHighlightRows.map((item) => ({
          title: item.title ?? "",
          description: item.description ?? "",
          tag: item.tag ?? ""
        }))
      },
      stats: statRows.map((item) => ({
        value: item.value ?? "",
        label: item.label ?? ""
      })),
      features: featureRows.map((item) => ({
        icon: item.icon ?? "",
        title: item.title ?? "",
        description: item.description ?? ""
      })),
      catalog: catalogRows.map((item) => ({
        category: item.category ?? "",
        title: item.title ?? "",
        price: item.price ?? "",
        description: item.description ?? "",
        meta: [item.meta1, item.meta2, item.meta3].filter(Boolean)
      })),
      testimonials: testimonialRows.map((item) => ({
        name: item.name ?? "",
        role: item.role ?? "",
        quote: item.quote ?? ""
      })),
      contact: {
        title: contact.title ?? "",
        description: contact.description ?? "",
        primaryAction: {
          label: contact.primaryLabel ?? "",
          href: contact.primaryHref ?? "#"
        },
        secondaryAction: {
          label: contact.secondaryLabel ?? "",
          href: contact.secondaryHref ?? "#"
        }
      },
      footer: footer.text ?? ""
    };
  }

  async loadCsv(path) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Gagal memuat data landing page dari file: ${path}`);
    }

    const csvText = await response.text();
    return this.parseCsv(csvText);
  }

  parseCsv(csvText) {
    const normalizedText = csvText.replace(/^\uFEFF/, "").trim();
    if (!normalizedText) {
      return [];
    }

    const lines = normalizedText.split(/\r?\n/).filter(Boolean);
    const headers = this.parseCsvLine(lines[0]);

    return lines.slice(1).map((line) => {
      const values = this.parseCsvLine(line);
      return headers.reduce((record, header, index) => {
        record[header] = values[index] ?? "";
        return record;
      }, {});
    });
  }

  parseCsvLine(line) {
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
