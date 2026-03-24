import { LandingPageDataService } from "./services/LandingPageDataService.js";
import { LandingPageView } from "./views/LandingPageView.js";

class LandingPageApp {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.dataService = new LandingPageDataService();
  }

  async boot() {
    if (!this.container) {
      throw new Error("Container landing page tidak ditemukan.");
    }

    const pageData = await this.dataService.getPageData();
    const view = new LandingPageView(this.container, pageData);
    view.render();
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    const app = new LandingPageApp("app");
    await app.boot();
  } catch (error) {
    console.error(error);
  }
});
