/**
 * DOM to Markdown Converter
 *
 * Converts DOM content to LLM-friendly formats (Markdown or JSON).
 * Cleans out scripts, styles, and irrelevant elements while preserving structure.
 */

import TurndownService from "turndown";

export interface DOMSnapshot {
  url: string;
  title: string;
  markdown: string;
  timestamp: number;
  wordCount: number;
}

export interface DOMStructure {
  url: string;
  title: string;
  elements: ElementNode[];
  timestamp: number;
}

export interface ElementNode {
  tag: string;
  id?: string;
  classes?: string[];
  text?: string;
  attributes?: Record<string, string>;
  children?: ElementNode[];
}

class DOMConverterService {
  private turndownService: TurndownService;
  private readonly IGNORE_TAGS = [
    "script",
    "style",
    "noscript",
    "iframe",
    "svg",
    "canvas",
    "object",
    "embed",
  ];
  private readonly MAX_TEXT_LENGTH = 50000; // Limit for LLM context

  constructor() {
    // Initialize Turndown with custom rules
    this.turndownService = new TurndownService({
      headingStyle: "atx",
      codeBlockStyle: "fenced",
      emDelimiter: "*",
      strongDelimiter: "**",
    });

    // Add custom rules
    this.setupTurndownRules();
  }

  /**
   * Setup custom Turndown rules for better markdown conversion
   */
  private setupTurndownRules(): void {
    // Remove elements that should be ignored
    this.turndownService.addRule("removeIgnored", {
      filter: (node) => {
        if (node.nodeName) {
          const tagName = node.nodeName.toLowerCase();
          return this.IGNORE_TAGS.includes(tagName);
        }
        return false;
      },
      replacement: () => "",
    });

    // Handle images with alt text
    this.turndownService.addRule("images", {
      filter: "img",
      replacement: (_content, node) => {
        const element = node as HTMLImageElement;
        const alt = element.getAttribute("alt") || "image";
        const src = element.getAttribute("src") || "";
        return `![${alt}](${src})`;
      },
    });

    // Handle links
    this.turndownService.addRule("links", {
      filter: "a",
      replacement: (content, node) => {
        const element = node as HTMLAnchorElement;
        const href = element.getAttribute("href") || "";
        return href ? `[${content}](${href})` : content;
      },
    });
  }

  /**
   * Convert current DOM to clean Markdown
   * @param targetElement - Root element to convert (defaults to document.body)
   * @returns DOMSnapshot with markdown content
   */
  toMarkdown(targetElement?: HTMLElement): DOMSnapshot {
    const element = targetElement || document.body;
    const clonedElement = element.cloneNode(true) as HTMLElement;

    // Clean the cloned element
    this.cleanElement(clonedElement);

    // Convert to markdown
    let markdown = this.turndownService.turndown(clonedElement);

    // Limit length
    if (markdown.length > this.MAX_TEXT_LENGTH) {
      markdown = markdown.substring(0, this.MAX_TEXT_LENGTH) + "\n\n[Content truncated...]";
    }

    return {
      url: window.location.href,
      title: document.title,
      markdown,
      timestamp: Date.now(),
      wordCount: this.countWords(markdown),
    };
  }

  /**
   * Convert DOM to structured JSON tree
   * @param targetElement - Root element to convert
   * @returns DOMStructure with hierarchical element data
   */
  toJSON(targetElement?: HTMLElement): DOMStructure {
    const element = targetElement || document.body;
    const clonedElement = element.cloneNode(true) as HTMLElement;

    // Clean the cloned element
    this.cleanElement(clonedElement);

    return {
      url: window.location.href,
      title: document.title,
      elements: this.parseElement(clonedElement),
      timestamp: Date.now(),
    };
  }

  /**
   * Parse an HTML element into structured data
   */
  private parseElement(element: HTMLElement, depth = 0): ElementNode[] {
    const nodes: ElementNode[] = [];
    const MAX_DEPTH = 10; // Prevent infinite recursion

    if (depth > MAX_DEPTH) {
      return nodes;
    }

    Array.from(element.children).forEach((child) => {
      const htmlChild = child as HTMLElement;
      const tagName = htmlChild.tagName.toLowerCase();

      // Skip ignored tags
      if (this.IGNORE_TAGS.includes(tagName)) {
        return;
      }

      const node: ElementNode = {
        tag: tagName,
      };

      // Add ID if present
      if (htmlChild.id) {
        node.id = htmlChild.id;
      }

      // Add classes
      if (htmlChild.className && typeof htmlChild.className === "string") {
        const classes = htmlChild.className.split(" ").filter((c) => c.trim());
        if (classes.length > 0) {
          node.classes = classes;
        }
      }

      // Add relevant attributes
      const relevantAttrs = ["href", "src", "alt", "title", "data-id"];
      const attributes: Record<string, string> = {};
      relevantAttrs.forEach((attr) => {
        const value = htmlChild.getAttribute(attr);
        if (value) {
          attributes[attr] = value;
        }
      });
      if (Object.keys(attributes).length > 0) {
        node.attributes = attributes;
      }

      // Add text content (only direct text, not from children)
      const directText = this.getDirectTextContent(htmlChild);
      if (directText.trim()) {
        node.text = directText.substring(0, 500); // Limit text length
      }

      // Recursively parse children
      if (htmlChild.children.length > 0) {
        node.children = this.parseElement(htmlChild, depth + 1);
      }

      nodes.push(node);
    });

    return nodes;
  }

  /**
   * Get only direct text content of an element (not from children)
   */
  private getDirectTextContent(element: HTMLElement): string {
    let text = "";
    Array.from(element.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || "";
      }
    });
    return text.trim();
  }

  /**
   * Clean an element by removing scripts, styles, and hidden elements
   */
  private cleanElement(element: HTMLElement): void {
    // Remove ignored tags
    this.IGNORE_TAGS.forEach((tag) => {
      const elements = element.querySelectorAll(tag);
      elements.forEach((el) => el.remove());
    });

    // Remove hidden elements
    const hiddenElements = element.querySelectorAll('[style*="display: none"]');
    hiddenElements.forEach((el) => el.remove());

    // Remove aria-hidden elements
    const ariaHidden = element.querySelectorAll('[aria-hidden="true"]');
    ariaHidden.forEach((el) => el.remove());

    // Remove empty elements that don't contribute content
    const emptyElements = element.querySelectorAll(
      "div:empty, span:empty, p:empty, section:empty"
    );
    emptyElements.forEach((el) => {
      if (!el.querySelector("img, input, button")) {
        el.remove();
      }
    });
  }

  /**
   * Count words in text
   */
  private countWords(text: string): number {
    return text.split(/\s+/).filter((word) => word.length > 0).length;
  }

  /**
   * Extract main content from page (remove nav, footer, sidebar)
   */
  extractMainContent(): DOMSnapshot {
    // Try to find main content area
    const mainSelectors = [
      "main",
      '[role="main"]',
      "article",
      ".content",
      "#content",
      ".main",
      "#main",
    ];

    for (const selector of mainSelectors) {
      const element = document.querySelector(selector) as HTMLElement;
      if (element) {
        return this.toMarkdown(element);
      }
    }

    // Fallback to body
    return this.toMarkdown();
  }

  /**
   * Get a summary of the current page (title + first few paragraphs)
   */
  getPageSummary(maxLength = 1000): string {
    const title = document.title;
    const paragraphs = Array.from(document.querySelectorAll("p"))
      .map((p) => p.textContent?.trim())
      .filter((text) => text && text.length > 50)
      .slice(0, 3)
      .join("\n\n");

    const summary = `# ${title}\n\n${paragraphs}`;
    return summary.length > maxLength
      ? summary.substring(0, maxLength) + "..."
      : summary;
  }
}

// Export singleton instance
export const domConverter = new DOMConverterService();
