// ExamGo - Firebase Analytics Servisi (analytics-service.js)
// Native Capacitor FirebaseAnalytics varsa cihaz olaylarını bildirir; web/çevrimdışı ortamda sessizce geçer.

class ExamGoAnalyticsService {
  constructor() {
    this.enabled = true;
  }

  getPlugin() {
    return window.Capacitor?.Plugins?.FirebaseAnalytics || null;
  }

  isNative() {
    return typeof window.Capacitor !== 'undefined' &&
           typeof window.Capacitor.isNativePlatform === 'function' &&
           window.Capacitor.isNativePlatform();
  }

  async logEvent(name, params = {}) {
    if (!this.enabled || !name) return;
    try {
      const cleanParams = {};
      if (params && typeof params === 'object') {
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null) {
            cleanParams[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
          }
        });
      }

      const plugin = this.getPlugin();
      if (this.isNative() && plugin && typeof plugin.logEvent === 'function') {
        await plugin.logEvent({ name: String(name), params: cleanParams });
      }
    } catch (_) {
      // Analytics hatası ana akışı asla etkilemez
    }
  }

  async setUserProperty(name, value) {
    if (!this.enabled || !name) return;
    try {
      const plugin = this.getPlugin();
      if (this.isNative() && plugin && typeof plugin.setUserProperty === 'function') {
        await plugin.setUserProperty({
          key: String(name),
          value: value === undefined || value === null ? '' : String(value)
        });
      }
    } catch (_) {}
  }
}

window.examgoAnalytics = new ExamGoAnalyticsService();
