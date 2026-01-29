/**
 * DOM Monitoring Service
 *
 * Uses MutationObserver to track DOM changes in real-time and provide
 * contextual awareness to the LLM. This enables the AI to understand
 * what the user is viewing and respond with relevant information.
 */

import { domConverter, DOMSnapshot } from "./dom-converter";

export interface DOMChange {
  type: "navigation" | "content" | "interaction";
  timestamp: number;
  url?: string;
  description?: string;
  snapshot?: DOMSnapshot;
}

export type DOMChangeCallback = (change: DOMChange) => void;

interface MonitorConfig {
  enabled: boolean;
  trackNavigation: boolean;
  trackContent: boolean;
  debounceMs: number;
  captureSnapshot: boolean;
}

class DOMMonitorService {
  private observer: MutationObserver | null = null;
  private isMonitoring = false;
  private changeCallback: DOMChangeCallback | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private lastUrl = "";
  private lastSnapshot: DOMSnapshot | null = null;

  private config: MonitorConfig = {
    enabled: true,
    trackNavigation: true,
    trackContent: true,
    debounceMs: 1000, // Wait 1s after changes before capturing
    captureSnapshot: true,
  };

  /**
   * Start monitoring DOM changes
   * @param callback - Function to call when significant changes occur
   * @param config - Optional configuration
   */
  startMonitoring(callback: DOMChangeCallback, config?: Partial<MonitorConfig>): void {
    if (this.isMonitoring) {
      console.log("DOM monitoring already active");
      return;
    }

    // Update config
    if (config) {
      this.config = { ...this.config, ...config };
    }

    this.changeCallback = callback;
    this.lastUrl = window.location.href;

    // Monitor navigation changes
    if (this.config.trackNavigation) {
      this.setupNavigationMonitoring();
    }

    // Monitor content changes
    if (this.config.trackContent) {
      this.setupContentMonitoring();
    }

    // Initial snapshot
    if (this.config.captureSnapshot) {
      this.captureAndNotify("Initial page load");
    }

    this.isMonitoring = true;
    console.log("DOM monitoring started");
  }

  /**
   * Stop monitoring DOM changes
   */
  stopMonitoring(): void {
    if (!this.isMonitoring) {
      return;
    }

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    this.isMonitoring = false;
    this.changeCallback = null;
    console.log("DOM monitoring stopped");
  }

  /**
   * Setup navigation change monitoring (URL changes, popstate, etc.)
   */
  private setupNavigationMonitoring(): void {
    // Monitor URL changes (for SPAs)
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = (...args) => {
      originalPushState.apply(history, args);
      this.handleNavigationChange();
    };

    history.replaceState = (...args) => {
      originalReplaceState.apply(history, args);
      this.handleNavigationChange();
    };

    // Monitor back/forward navigation
    window.addEventListener("popstate", () => this.handleNavigationChange());

    // Monitor hash changes
    window.addEventListener("hashchange", () => this.handleNavigationChange());
  }

  /**
   * Setup content change monitoring with MutationObserver
   */
  private setupContentMonitoring(): void {
    this.observer = new MutationObserver((mutations) => {
      const significantChange = this.isSignificantChange(mutations);

      if (significantChange) {
        // Debounce: wait for changes to settle before capturing
        if (this.debounceTimer) {
          clearTimeout(this.debounceTimer);
        }

        this.debounceTimer = setTimeout(() => {
          this.captureAndNotify("Content updated");
        }, this.config.debounceMs);
      }
    });

    // Start observing
    this.observer.observe(document.body, {
      childList: true, // Watch for added/removed nodes
      subtree: true, // Watch entire tree
      characterData: true, // Watch text changes
      attributes: false, // Don't watch attribute changes (too noisy)
    });
  }

  /**
   * Determine if mutations are significant enough to notify
   */
  private isSignificantChange(mutations: MutationRecord[]): boolean {
    // Filter out trivial changes
    const significantMutations = mutations.filter((mutation) => {
      // Ignore changes in script/style tags
      if (mutation.target.nodeName === "SCRIPT" || mutation.target.nodeName === "STYLE") {
        return false;
      }

      // Ignore changes in specific classes (e.g., loading spinners)
      if (mutation.target instanceof HTMLElement) {
        const ignoredClasses = ["loading", "spinner", "progress"];
        const hasIgnoredClass = ignoredClasses.some((cls) =>
          mutation.target.classList?.contains(cls)
        );
        if (hasIgnoredClass) {
          return false;
        }
      }

      // Count as significant if nodes were added/removed
      if (mutation.type === "childList") {
        return (
          (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0) &&
          this.hasVisibleContent(mutation.addedNodes)
        );
      }

      // Count as significant if text content changed substantially
      if (mutation.type === "characterData") {
        const newText = mutation.target.textContent || "";
        return newText.length > 20; // Ignore trivial text changes
      }

      return false;
    });

    return significantMutations.length > 0;
  }

  /**
   * Check if added nodes contain visible content
   */
  private hasVisibleContent(nodes: NodeList): boolean {
    return Array.from(nodes).some((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.textContent?.trim().length || 0) > 0;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as HTMLElement;
        // Check if element is visible
        return element.offsetParent !== null;
      }
      return false;
    });
  }

  /**
   * Handle navigation change events
   */
  private handleNavigationChange(): void {
    const currentUrl = window.location.href;

    if (currentUrl !== this.lastUrl) {
      this.lastUrl = currentUrl;

      // Notify immediately for navigation
      this.notifyChange({
        type: "navigation",
        timestamp: Date.now(),
        url: currentUrl,
        description: `Navigated to ${currentUrl}`,
        snapshot: this.config.captureSnapshot ? domConverter.toMarkdown() : undefined,
      });
    }
  }

  /**
   * Capture current DOM state and notify
   */
  private captureAndNotify(description: string): void {
    const snapshot = this.config.captureSnapshot ? domConverter.toMarkdown() : undefined;

    // Only notify if content actually changed
    if (this.hasContentChanged(snapshot)) {
      this.lastSnapshot = snapshot || null;

      this.notifyChange({
        type: "content",
        timestamp: Date.now(),
        url: window.location.href,
        description,
        snapshot,
      });
    }
  }

  /**
   * Check if content has meaningfully changed since last snapshot
   */
  private hasContentChanged(newSnapshot?: DOMSnapshot): boolean {
    if (!newSnapshot || !this.lastSnapshot) {
      return true;
    }

    // Compare word counts (significant if changed by >10%)
    const oldCount = this.lastSnapshot.wordCount;
    const newCount = newSnapshot.wordCount;
    const percentChange = Math.abs(newCount - oldCount) / oldCount;

    return percentChange > 0.1;
  }

  /**
   * Notify callback of change
   */
  private notifyChange(change: DOMChange): void {
    if (this.changeCallback) {
      this.changeCallback(change);
    }
  }

  /**
   * Get current DOM snapshot on demand
   */
  getCurrentSnapshot(): DOMSnapshot {
    return domConverter.toMarkdown();
  }

  /**
   * Get main content snapshot (without nav, footer, etc.)
   */
  getMainContentSnapshot(): DOMSnapshot {
    return domConverter.extractMainContent();
  }

  /**
   * Get page summary for quick context
   */
  getPageSummary(): string {
    return domConverter.getPageSummary();
  }

  /**
   * Check if monitoring is active
   */
  isActive(): boolean {
    return this.isMonitoring;
  }

  /**
   * Update monitoring configuration
   */
  updateConfig(config: Partial<MonitorConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

// Export singleton instance
export const domMonitor = new DOMMonitorService();
