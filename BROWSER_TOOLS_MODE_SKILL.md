# Browser Tools Mode - Implementation Skill Guide

> A comprehensive implementation guide for building AI-powered browser automation using Gemini 2.5 Computer Use API.

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Core API Integration](#1-core-api-integration)
4. [System Prompt](#2-system-prompt)
5. [Agentic Loop](#3-agentic-loop-multi-turn-execution)
6. [Coordinate Scaling](#4-coordinate-scaling)
7. [Browser Action Mapping](#5-browser-action-mapping)
8. [Tool Execution via Chrome Messages](#6-tool-execution-via-chrome-messages)
9. [Background Script - Message Handling](#7-background-script---message-handling)
10. [Content Script - DOM Actions](#8-content-script---dom-actions)
11. [Page Context Extraction](#9-page-context-extraction)
12. [Safety Confirmation Dialog](#10-safety-confirmation-dialog)
13. [Type Definitions](#11-type-definitions)
14. [Quick Reference](#12-quick-reference)

---

## Overview

Browser Tools Mode uses **Gemini 2.5 Computer Use Preview** API to perform visual browser automation. The AI model receives screenshots of the current page and generates function calls to interact with DOM elements.

### Key Characteristics

- **Vision-based**: AI analyzes screenshots to understand page layout
- **Coordinate-based interaction**: Uses normalized 1000x1000 grid coordinates
- **Agentic execution**: Multi-turn loop with automatic action execution
- **No backend required**: All API calls made directly from extension/app

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         SIDEPANEL (React UI)                         │
│  sidepanel.tsx                                                       │
│  - User input handling                                               │
│  - Message state management                                          │
│  - streamWithGeminiComputerUse() - main orchestration loop          │
│  - executeTool() - sends messages to background                      │
│  - executeBrowserAction() - maps Gemini function calls to tools      │
│  - scaleCoordinates() - converts 1000x1000 → actual viewport        │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ chrome.runtime.sendMessage()
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    BACKGROUND (Service Worker)                       │
│  background.ts                                                       │
│  - Message routing                                                   │
│  - TAKE_SCREENSHOT → chrome.tabs.captureVisibleTab()                │
│  - EXECUTE_ACTION → forwards to content script                       │
│  - NAVIGATE → chrome.tabs.update()                                   │
│  - ensureContentScript() → injects content.js if missing            │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ chrome.tabs.sendMessage()
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      CONTENT (Content Script)                        │
│  content.ts - runs on every page                                     │
│  - executePageAction() - DOM manipulation                            │
│  - highlightElement() - visual feedback (blue pulse)                 │
│  - extractPageContext() - returns page metadata                      │
│  - Mouse events, keyboard events, scrolling                          │
└─────────────────────────────────────────────────────────────────────┘
```

### Data Flow

```
User Input
    ↓
Capture Screenshot (chrome.tabs.captureVisibleTab)
    ↓
Send to Gemini API with screenshot + conversation history
    ↓
Gemini returns functionCall (e.g., click_at, type_text_at)
    ↓
Scale coordinates from 1000x1000 → actual viewport
    ↓
Execute action via content script (DOM manipulation)
    ↓
Visual feedback (blue pulse animation)
    ↓
Wait for page load (2.5s navigation, 500ms other)
    ↓
Capture new screenshot
    ↓
Send function_response + new screenshot back to Gemini
    ↓
Repeat until no more functionCalls or max turns reached
```

---

## 1. Core API Integration

### Gemini Computer Use API Call

**Model:** `gemini-2.5-computer-use-preview-10-2025`

**Endpoint:** `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

```typescript
const computerUseModel = 'gemini-2.5-computer-use-preview-10-2025';

const requestBody = {
  // Conversation history with screenshots embedded
  contents: [
    {
      role: 'user',
      parts: [
        { text: 'Navigate to google.com and search for cats' },
        {
          inline_data: {
            mime_type: 'image/png',
            data: screenshotBase64  // Without data URI prefix
          }
        }
      ]
    }
  ],

  // Enable computer use tool
  tools: [{
    computer_use: {
      environment: 'ENVIRONMENT_BROWSER'
    }
  }],

  // System instructions
  systemInstruction: {
    parts: [{ text: systemPrompt }]
  },

  // Generation config
  generationConfig: {
    temperature: 1.0,
  },

  // Disable safety filters for automation tasks
  safetySettings: [
    { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' }
  ]
};

const response = await fetch(
  `https://generativelanguage.googleapis.com/v1beta/models/${computerUseModel}:generateContent?key=${apiKey}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  }
);
```

### Response Structure

```typescript
interface GeminiResponse {
  candidates: [{
    content: {
      parts: [
        { text: string } |
        { functionCall: { name: string; args: Record<string, any> } }
      ]
    },
    finishReason?: string,
    safetyResponse?: {
      requireConfirmation: boolean,
      message?: string
    }
  }],
  promptFeedback?: {
    blockReason?: string
  }
}
```

---

## 2. System Prompt

The system prompt defines available actions and guidelines for the AI model.

```typescript
const systemInstruction = `You are a browser automation assistant with ONLY browser control capabilities.

CRITICAL: You can ONLY use the computer_use tool functions for browser automation. DO NOT attempt to call any other functions like print, execute, or any programming functions.

AVAILABLE ACTIONS (computer_use tool only):
- click / click_at: Click at coordinates
- type_text_at: Type text (optionally with press_enter)
- scroll / scroll_down / scroll_up: Scroll the page
- navigate: Navigate to a URL
- wait / wait_5_seconds: Wait for page load

GUIDELINES:
1. NAVIGATION: Use 'navigate' function to go to websites
   Example: navigate({url: "https://www.reddit.com"})

2. INTERACTION: Use coordinates from the screenshot you see
   - Click at coordinates to interact with elements
   - Type text at coordinates to fill forms

3. NO HALLUCINATING: Only use the functions listed above. Do NOT invent or call functions like print(), execute(), or any code functions.

4. EFFICIENCY: Complete tasks in fewest steps possible.`;
```

---

## 3. Agentic Loop (Multi-Turn Execution)

The core orchestration loop that handles multi-step browser automation.

```typescript
const streamWithGeminiComputerUse = async (messages: Message[]) => {
  // 1. Capture initial screenshot
  let screenshot = await executeTool('screenshot', {});

  if (!screenshot?.screenshot) {
    throw new Error('Failed to capture screenshot');
  }

  // 2. Prepare conversation history
  const contents: any[] = [];

  // Add message history
  for (const msg of messages) {
    contents.push({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }]
    });
  }

  // Attach screenshot to last user message
  const lastUserContent = contents[contents.length - 1];
  if (lastUserContent?.role === 'user' && screenshot?.screenshot) {
    lastUserContent.parts.push({
      inline_data: {
        mime_type: 'image/png',
        data: screenshot.screenshot.split(',')[1]  // Remove data URI prefix
      }
    });
  }

  // 3. Agentic loop
  const maxTurns = 30;
  let responseText = '';

  for (let turn = 0; turn < maxTurns; turn++) {
    // Check for abort signal
    if (abortController?.signal.aborted) {
      return;
    }

    // Call Gemini API
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${computerUseModel}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          tools: [{ computer_use: { environment: 'ENVIRONMENT_BROWSER' } }],
          systemInstruction: { parts: [{ text: systemInstruction }] },
          generationConfig: { temperature: 1.0 },
          safetySettings: [/* ... */]
        }),
      }
    );

    const data = await response.json();
    const candidate = data.candidates?.[0];

    if (!candidate) break;

    // Add model response to conversation
    contents.push(candidate.content);

    // Check for function calls
    const parts = candidate.content?.parts || [];
    const hasFunctionCalls = parts.some((p: any) => 'functionCall' in p && p.functionCall);

    if (!hasFunctionCalls) {
      // No more actions - extract text and complete
      for (const part of parts) {
        if ('text' in part && typeof part.text === 'string') {
          responseText += part.text;
        }
      }
      break;
    }

    // Execute function calls
    const functionResponses: any[] = [];

    for (const part of parts) {
      if ('text' in part && typeof part.text === 'string') {
        responseText += part.text + '\n';
      } else if ('functionCall' in part && part.functionCall) {
        const funcName = part.functionCall.name;
        const funcArgs = part.functionCall.args || {};

        responseText += `\n[Executing: ${funcName}]\n`;

        // Execute the browser action
        const result = await executeBrowserAction(funcName, funcArgs);

        // Wait after action
        const isNavigationAction = ['navigate', 'click', 'click_at', 'go_back'].includes(funcName);
        await new Promise(resolve => setTimeout(resolve, isNavigationAction ? 2500 : 500));

        // Capture new screenshot
        screenshot = await executeTool('screenshot', {});

        // Get current page URL
        const pageInfo = await executeTool('getPageContext', {});

        // Build function response
        functionResponses.push({
          name: funcName,
          response: {
            ...result,
            url: pageInfo?.url || '',
            viewport_info: pageInfo?.viewport
              ? ` Viewport: ${pageInfo.viewport.width}x${pageInfo.viewport.height}`
              : '',
            success: result.success !== false
          }
        });
      }
    }

    // Add function responses + new screenshot back to conversation
    if (functionResponses.length > 0) {
      const userParts: any[] = functionResponses.map(fr => ({
        function_response: fr
      }));

      // Add new screenshot
      if (screenshot?.screenshot) {
        userParts.push({
          inline_data: {
            mime_type: 'image/png',
            data: screenshot.screenshot.split(',')[1]
          }
        });
      }

      contents.push({
        role: 'user',
        parts: userParts
      });
    }
  }

  return responseText;
};
```

---

## 4. Coordinate Scaling

Gemini uses **normalized 1000x1000 coordinates**. They must be scaled to actual viewport dimensions.

```typescript
const scaleCoordinates = async (x: number, y: number): Promise<{ x: number; y: number }> => {
  try {
    // Get actual viewport dimensions from page
    const pageInfo = await executeTool('getPageContext', {});
    const viewportWidth = pageInfo?.viewport?.width || 1440;
    const viewportHeight = pageInfo?.viewport?.height || 900;

    // Gemini uses 1000x1000 normalized coordinates
    const scaledX = Math.round((x / 1000) * viewportWidth);
    const scaledY = Math.round((y / 1000) * viewportHeight);

    return { x: scaledX, y: scaledY };
  } catch (error) {
    console.error('Failed to scale coordinates:', error);
    // Fallback to original coordinates if scaling fails
    return { x, y };
  }
};
```

### Example

```
Gemini returns: { x: 500, y: 250 }
Viewport: 1440 x 900

Scaled X = (500 / 1000) * 1440 = 720
Scaled Y = (250 / 1000) * 900 = 225

Final coordinates: { x: 720, y: 225 }
```

---

## 5. Browser Action Mapping

Maps Gemini function names to actual browser tool calls.

```typescript
const executeBrowserAction = async (functionName: string, args: any): Promise<any> => {
  switch (functionName) {
    // Click actions
    case 'click':
    case 'click_at':
    case 'mouse_click': {
      const coords = await scaleCoordinates(
        args.x || args.coordinate?.x || 0,
        args.y || args.coordinate?.y || 0
      );
      return await executeTool('click', coords);
    }

    // Type actions (without coordinates - uses focused element)
    case 'type':
    case 'type_text':
    case 'keyboard_input':
    case 'input_text': {
      return await executeTool('type', {
        selector: 'input:focus, textarea:focus, [contenteditable="true"]:focus',
        text: args.text || args.input || args.content
      });
    }

    // Type at coordinates (click first, then type)
    case 'type_text_at': {
      if (args.x !== undefined && args.y !== undefined) {
        const coords = await scaleCoordinates(args.x, args.y);
        await executeTool('click', coords);
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Clear existing text if requested
      if (args.clear_before_typing !== false) {
        const isMac = navigator.userAgent.toUpperCase().includes('MAC');
        await executeTool('keyCombo', { keys: isMac ? ['Meta', 'a'] : ['Control', 'a'] });
        await new Promise(resolve => setTimeout(resolve, 50));
        await executeTool('pressKey', { key: 'Delete' });
        await new Promise(resolve => setTimeout(resolve, 50));
      }

      // Type using keyboard simulation
      const result = await new Promise<any>((resolve) => {
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'keyboard_type',
          value: args.text || args.content
        }, resolve);
      });

      // Press Enter if requested
      if (args.press_enter) {
        await new Promise(resolve => setTimeout(resolve, 100));
        await executeTool('pressKey', { key: 'Enter' });
      }

      return result;
    }

    // Scroll actions
    case 'scroll':
    case 'scroll_down':
    case 'scroll_up':
    case 'mouse_scroll': {
      const direction = functionName === 'scroll_up' ? 'up' :
                       functionName === 'scroll_down' ? 'down' :
                       args.direction || 'down';
      return await executeTool('scroll', {
        direction,
        amount: args.amount || args.pixels || args.delta || 500
      });
    }

    // Navigation actions
    case 'navigate':
    case 'open_web_browser':
    case 'navigate_to':
    case 'go_to': {
      return await executeTool('navigate', {
        url: args.url || args.address || args.uri
      });
    }

    // Wait actions
    case 'wait':
    case 'sleep':
    case 'delay': {
      const waitTime = (args.seconds || args.milliseconds / 1000 || 1) * 1000;
      await new Promise(resolve => setTimeout(resolve, waitTime));
      return { success: true, message: `Waited ${waitTime}ms` };
    }

    case 'wait_5_seconds': {
      await new Promise(resolve => setTimeout(resolve, 5000));
      return { success: true, message: 'Waited 5 seconds' };
    }

    // Key actions
    case 'press_key':
    case 'key_press': {
      return await executeTool('pressKey', { key: args.key || args.keyCode });
    }

    case 'key_combination': {
      const keys = args.keys || [args.key] || ['Enter'];
      return await executeTool('keyCombo', { keys });
    }

    // Hover action
    case 'hover_at': {
      const coords = await scaleCoordinates(args.x || 0, args.y || 0);
      return await executeTool('hover', coords);
    }

    // Browser history navigation
    case 'go_back':
    case 'back': {
      return new Promise<any>((resolve) => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) {
            chrome.tabs.goBack(tabs[0].id);
            setTimeout(() => resolve({ success: true, message: 'Navigated back' }), 300);
          } else {
            resolve({ success: false, error: 'No active tab found' });
          }
        });
      });
    }

    case 'go_forward':
    case 'forward': {
      return new Promise<any>((resolve) => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) {
            chrome.tabs.goForward(tabs[0].id);
            setTimeout(() => resolve({ success: true, message: 'Navigated forward' }), 300);
          } else {
            resolve({ success: false, error: 'No active tab found' });
          }
        });
      });
    }

    // Drag and drop
    case 'drag_and_drop': {
      return await executeTool('dragDrop', {
        x: args.x,
        y: args.y,
        destination_x: args.destination_x,
        destination_y: args.destination_y
      });
    }

    // Screenshot
    case 'get_screenshot':
    case 'take_screenshot':
    case 'screenshot': {
      return await executeTool('screenshot', {});
    }

    // Page info
    case 'get_page_info':
    case 'get_url':
    case 'get_page_content': {
      return await executeTool('getPageContext', {});
    }

    default:
      console.warn('Unknown Gemini function:', functionName, args);
      return { success: false, error: `Unknown function: ${functionName}`, args };
  }
};
```

### Action Reference Table

| Gemini Function | Tool Call | Description |
|-----------------|-----------|-------------|
| `click`, `click_at`, `mouse_click` | `executeTool('click', coords)` | Click at scaled coordinates |
| `type`, `type_text` | `executeTool('type', {selector, text})` | Type into focused element |
| `type_text_at` | Click + `keyboard_type` | Click at coords, then type |
| `scroll`, `scroll_down`, `scroll_up` | `executeTool('scroll', {...})` | Scroll page |
| `navigate`, `go_to` | `executeTool('navigate', {url})` | Navigate to URL |
| `press_key` | `executeTool('pressKey', {key})` | Press keyboard key |
| `key_combination` | `executeTool('keyCombo', {keys})` | Press key combo (Ctrl+A) |
| `wait`, `wait_5_seconds` | `setTimeout` | Wait for page load |
| `go_back`, `go_forward` | `chrome.tabs.goBack/goForward` | Browser history |
| `hover_at` | `executeTool('hover', coords)` | Hover at coordinates |
| `drag_and_drop` | `executeTool('dragDrop', {...})` | Drag and drop |

---

## 6. Tool Execution via Chrome Messages

The sidepanel communicates with background script via Chrome message passing.

```typescript
const executeTool = async (toolName: string, parameters: any, retryCount = 0): Promise<any> => {
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 1500;

  return new Promise((resolve, reject) => {
    const handleResponse = (response: any) => {
      const errorMsg = response?.error || chrome.runtime.lastError?.message || '';
      const isConnectionError = errorMsg.includes('Receiving end does not exist') ||
                               errorMsg.includes('Could not establish connection');

      if (isConnectionError && retryCount < MAX_RETRIES) {
        setTimeout(async () => {
          try {
            const result = await executeTool(toolName, parameters, retryCount + 1);
            resolve(result);
          } catch (error) {
            reject(error);
          }
        }, RETRY_DELAY);
      } else {
        resolve(response);
      }
    };

    switch (toolName) {
      case 'screenshot':
        chrome.runtime.sendMessage({ type: 'TAKE_SCREENSHOT' }, handleResponse);
        break;

      case 'click':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'click',
          coordinates: { x: parameters.x, y: parameters.y }
        }, handleResponse);
        break;

      case 'type':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'fill',
          target: parameters.selector,
          value: parameters.text
        }, handleResponse);
        break;

      case 'scroll':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'scroll',
          direction: parameters.direction,
          amount: parameters.amount
        }, handleResponse);
        break;

      case 'navigate':
        chrome.runtime.sendMessage({
          type: 'NAVIGATE',
          url: parameters.url
        }, handleResponse);
        break;

      case 'getPageContext':
        chrome.runtime.sendMessage({ type: 'GET_PAGE_CONTEXT' }, handleResponse);
        break;

      case 'pressKey':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'press_key',
          key: parameters.key
        }, handleResponse);
        break;

      case 'keyCombo':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'key_combination',
          keys: parameters.keys
        }, handleResponse);
        break;

      case 'hover':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'hover',
          coordinates: { x: parameters.x, y: parameters.y }
        }, handleResponse);
        break;

      case 'dragDrop':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'drag_drop',
          coordinates: { x: parameters.x, y: parameters.y },
          destination: { x: parameters.destination_x, y: parameters.destination_y }
        }, handleResponse);
        break;

      case 'clearInput':
        chrome.runtime.sendMessage({
          type: 'EXECUTE_ACTION',
          action: 'clear_input'
        }, handleResponse);
        break;

      case 'getBrowserHistory':
        chrome.runtime.sendMessage({
          type: 'GET_HISTORY',
          query: parameters.query,
          maxResults: parameters.maxResults
        }, handleResponse);
        break;

      default:
        reject(new Error(`Unknown tool: ${toolName}`));
    }
  });
};
```

---

## 7. Background Script - Message Handling

The background service worker handles screenshot capture, navigation, and routes actions to content script.

```typescript
// Listen for messages from the sidebar and content scripts
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {

  // Screenshot capture
  if (request.type === 'TAKE_SCREENSHOT') {
    (async () => {
      try {
        // Get the currently focused window
        const currentWindow = await chrome.windows.getLastFocused({
          populate: true,
          windowTypes: ['normal']
        });

        if (!currentWindow?.tabs) {
          sendResponse({ success: false, error: 'No browser window found' });
          return;
        }

        // Get the active tab
        const activeTab = currentWindow.tabs.find(tab => tab.active && tab.highlighted);

        if (!activeTab) {
          sendResponse({ success: false, error: 'No active tab found' });
          return;
        }

        // Check for restricted pages
        const restrictedProtocols = ['chrome://', 'chrome-extension://', 'edge://', 'about:', 'devtools://'];
        const isRestricted = restrictedProtocols.some(p => activeTab.url?.startsWith(p));

        if (isRestricted) {
          // Navigate to google.com if on restricted page
          if (activeTab.id) {
            await chrome.tabs.update(activeTab.id, { url: 'https://www.google.com' });
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        }

        // Capture screenshot
        const dataUrl = await chrome.tabs.captureVisibleTab(currentWindow.id!, {
          format: 'png',
          quality: 80
        });

        sendResponse({ success: true, screenshot: dataUrl });
      } catch (error) {
        sendResponse({
          success: false,
          error: `Screenshot failed: ${(error as Error).message}`
        });
      }
    })();
    return true;
  }

  // Navigate to URL
  if (request.type === 'NAVIGATE') {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]?.id) {
          await chrome.tabs.update(tabs[0].id, { url: request.url });
          sendResponse({ success: true, url: request.url });
        } else {
          sendResponse({ success: false, error: 'No active tab found' });
        }
      } catch (error) {
        sendResponse({ success: false, error: (error as Error).message });
      }
    })();
    return true;
  }

  // Execute action on page (forward to content script)
  if (request.type === 'EXECUTE_ACTION') {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]?.id) {
          await ensureContentScript(tabs[0].id);
          const response = await chrome.tabs.sendMessage(tabs[0].id, {
            type: 'EXECUTE_ACTION',
            action: request.action,
            target: request.target,
            selector: request.selector,
            value: request.value,
            key: request.key,
            keys: request.keys,
            coordinates: request.coordinates,
            destination: request.destination,
            direction: request.direction,
            amount: request.amount
          });
          sendResponse(response);
        } else {
          sendResponse({ success: false, error: 'No active tab found' });
        }
      } catch (error) {
        sendResponse({ success: false, error: (error as Error).message });
      }
    })();
    return true;
  }

  // Get page context from content script
  if (request.type === 'GET_PAGE_CONTEXT') {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]?.id) {
          await ensureContentScript(tabs[0].id);
          const response = await chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_PAGE_CONTEXT' });
          sendResponse(response);
        } else {
          sendResponse({ success: false, error: 'No active tab found' });
        }
      } catch (error) {
        sendResponse({ success: false, error: (error as Error).message });
      }
    })();
    return true;
  }
});

// Helper to ensure content script is injected
async function ensureContentScript(tabId: number): Promise<void> {
  try {
    // Try to ping the content script
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch (error) {
    // Content script not loaded, inject it
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
    // Wait for script to initialize
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}
```

---

## 8. Content Script - DOM Actions

The content script runs on every page and performs actual DOM manipulation.

### Click Action

```typescript
case 'click':
  if (coordinates) {
    const element = document.elementFromPoint(coordinates.x, coordinates.y);

    if (element) {
      const rect = element.getBoundingClientRect();

      // Dispatch full mouse event sequence
      ['mousedown', 'mouseup', 'click'].forEach(eventType => {
        const event = new MouseEvent(eventType, {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: coordinates.x,
          clientY: coordinates.y
        });
        element.dispatchEvent(event);
      });

      // Visual feedback
      highlightElement(element, coordinates);

      return {
        success: true,
        message: `Clicked at (${coordinates.x}, ${coordinates.y})`,
        element: element.tagName,
        text: element.textContent?.slice(0, 50),
        elementBounds: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        }
      };
    }
    return { success: false, message: `No element found at coordinates` };
  }
  return { success: false, message: 'Coordinates required for click action' };
```

### Keyboard Type Action

```typescript
case 'keyboard_type':
  if (value) {
    const focusedEl = document.activeElement;

    if (!focusedEl) {
      return { success: false, message: 'No element has focus. Click on an input field first.' };
    }

    const isInput = focusedEl.tagName === 'INPUT';
    const isTextarea = focusedEl.tagName === 'TEXTAREA';
    const isContentEditable = focusedEl.getAttribute('contenteditable') === 'true';

    if (!isInput && !isTextarea && !isContentEditable) {
      return { success: false, message: `Element ${focusedEl.tagName} is not typeable.` };
    }

    // Type each character one by one
    for (let i = 0; i < value.length; i++) {
      const char = value[i];

      const keyEventInit: KeyboardEventInit = {
        key: char,
        code: char === ' ' ? 'Space' : `Key${char.toUpperCase()}`,
        bubbles: true,
        cancelable: true
      };

      focusedEl.dispatchEvent(new KeyboardEvent('keydown', keyEventInit));
      focusedEl.dispatchEvent(new KeyboardEvent('keypress', keyEventInit));

      if (isInput || isTextarea) {
        const inputEl = focusedEl as HTMLInputElement | HTMLTextAreaElement;
        inputEl.value = inputEl.value + char;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (isContentEditable) {
        focusedEl.textContent = (focusedEl.textContent || '') + char;
        focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
      }

      focusedEl.dispatchEvent(new KeyboardEvent('keyup', keyEventInit));
    }

    return {
      success: true,
      message: `Typed "${value}" into ${focusedEl.tagName}`,
      element: focusedEl.tagName
    };
  }
  return { success: false, message: 'Value required for keyboard_type action' };
```

### Fill Action (Set Value Directly)

```typescript
case 'fill':
  if (value) {
    let element: HTMLElement | null = null;

    // Find element by selector or use focused element
    if (target && !target.includes(':focus')) {
      element = document.querySelector(target) as HTMLElement;
    }
    if (!element) {
      element = document.activeElement as HTMLElement;
    }

    if (element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
                   element.getAttribute('contenteditable') === 'true')) {

      // Click and focus the element
      element.focus();

      return new Promise<any>((resolve) => {
        setTimeout(() => {
          if (element!.tagName === 'INPUT' || element!.tagName === 'TEXTAREA') {
            const inputElement = element as HTMLInputElement;

            // Use native setter for React compatibility
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
              window.HTMLInputElement.prototype, 'value'
            )?.set;

            if (nativeInputValueSetter) {
              nativeInputValueSetter.call(inputElement, value);
            } else {
              inputElement.value = value;
            }

            // Trigger events for React/Vue/Angular
            inputElement.dispatchEvent(new Event('input', { bubbles: true }));
            inputElement.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (element!.getAttribute('contenteditable') === 'true') {
            element!.textContent = value;
            element!.dispatchEvent(new Event('input', { bubbles: true }));
          }

          resolve({
            success: true,
            message: `Typed "${value}" into ${element!.tagName}`,
            element: element!.tagName
          });
        }, 300);
      });
    }
    return { success: false, message: 'Element not typeable' };
  }
  return { success: false, message: 'Value required for fill action' };
```

### Scroll Action

```typescript
case 'scroll':
  if (direction === 'top' || target === 'top') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return { success: true, message: 'Scrolled to top' };
  } else if (direction === 'bottom' || target === 'bottom') {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    return { success: true, message: 'Scrolled to bottom' };
  } else if (direction === 'up') {
    window.scrollBy({ top: -(amount || 300), behavior: 'smooth' });
    return { success: true, message: `Scrolled up by ${amount || 300}px` };
  } else if (direction === 'down') {
    window.scrollBy({ top: (amount || 300), behavior: 'smooth' });
    return { success: true, message: `Scrolled down by ${amount || 300}px` };
  } else if (selector || target) {
    const element = document.querySelector(selector || target!);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { success: true, message: `Scrolled to: ${selector || target}` };
    }
    return { success: false, message: `Element not found: ${selector || target}` };
  }
  return { success: true, message: 'Scrolled' };
```

### Visual Feedback (Blue Pulse)

```typescript
function highlightElement(element: Element, coordinates: { x: number; y: number }) {
  const originalOutline = (element as HTMLElement).style.outline;
  const originalBg = (element as HTMLElement).style.backgroundColor;

  (element as HTMLElement).style.outline = '3px solid #007AFF';
  (element as HTMLElement).style.backgroundColor = 'rgba(0, 122, 255, 0.1)';

  // Create visual click indicator
  const indicator = document.createElement('div');
  indicator.style.cssText = `
    position: fixed;
    left: ${coordinates.x}px;
    top: ${coordinates.y}px;
    width: 20px;
    height: 20px;
    margin-left: -10px;
    margin-top: -10px;
    border-radius: 50%;
    background: rgba(0, 122, 255, 0.5);
    border: 2px solid #007AFF;
    pointer-events: none;
    z-index: 999999;
    animation: atlasClickPulse 0.6s ease-out;
  `;

  // Add animation keyframes if not present
  if (!document.getElementById('atlas-click-animation')) {
    const style = document.createElement('style');
    style.id = 'atlas-click-animation';
    style.textContent = `
      @keyframes atlasClickPulse {
        0% { transform: scale(1); opacity: 1; }
        100% { transform: scale(2.5); opacity: 0; }
      }
    `;
    document.head.appendChild(style);
  }

  document.body.appendChild(indicator);

  // Cleanup after animation
  setTimeout(() => {
    (element as HTMLElement).style.outline = originalOutline;
    (element as HTMLElement).style.backgroundColor = originalBg;
    indicator.remove();
  }, 600);
}
```

### Key Combination Action

```typescript
case 'key_combination':
  const keysList = keys || ['Enter'];
  const targetEl = document.activeElement || document.body;

  // Hold down all keys except the last one
  for (let i = 0; i < keysList.length - 1; i++) {
    const k = keysList[i];
    targetEl.dispatchEvent(new KeyboardEvent('keydown', {
      key: k,
      code: k,
      bubbles: true,
      cancelable: true
    }));
  }

  // Press the last key
  const lastKey = keysList[keysList.length - 1];
  targetEl.dispatchEvent(new KeyboardEvent('keydown', { key: lastKey, code: lastKey, bubbles: true }));
  targetEl.dispatchEvent(new KeyboardEvent('keypress', { key: lastKey, code: lastKey, bubbles: true }));
  targetEl.dispatchEvent(new KeyboardEvent('keyup', { key: lastKey, code: lastKey, bubbles: true }));

  // Release all held keys in reverse order
  for (let i = keysList.length - 2; i >= 0; i--) {
    const k = keysList[i];
    targetEl.dispatchEvent(new KeyboardEvent('keyup', {
      key: k,
      code: k,
      bubbles: true,
      cancelable: true
    }));
  }

  return { success: true, message: `Pressed key combination: ${keysList.join('+')}` };
```

### Hover Action

```typescript
case 'hover':
  if (coordinates) {
    const hoverEl = document.elementFromPoint(coordinates.x, coordinates.y);
    if (hoverEl) {
      hoverEl.dispatchEvent(new MouseEvent('mouseover', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: coordinates.x,
        clientY: coordinates.y
      }));
      hoverEl.dispatchEvent(new MouseEvent('mouseenter', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: coordinates.x,
        clientY: coordinates.y
      }));
      return { success: true, message: `Hovered at (${coordinates.x}, ${coordinates.y})`, element: hoverEl.tagName };
    }
    return { success: false, message: `No element at coordinates` };
  }
  return { success: false, message: 'Coordinates required for hover' };
```

### Drag and Drop Action

```typescript
case 'drag_drop':
  if (coordinates && destination) {
    const dragEl = document.elementFromPoint(coordinates.x, coordinates.y);
    const dropEl = document.elementFromPoint(destination.x, destination.y);

    if (dragEl && dropEl) {
      const dataTransfer = new DataTransfer();
      dataTransfer.effectAllowed = 'all';

      // Mouse down at source
      dragEl.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true, cancelable: true, view: window,
        clientX: coordinates.x, clientY: coordinates.y, buttons: 1
      }));

      // Drag start
      dragEl.dispatchEvent(new DragEvent('dragstart', {
        bubbles: true, cancelable: true, view: window,
        clientX: coordinates.x, clientY: coordinates.y,
        dataTransfer
      }));

      // Simulate drag movement
      const steps = 10;
      const stepX = (destination.x - coordinates.x) / steps;
      const stepY = (destination.y - coordinates.y) / steps;

      for (let i = 1; i <= steps; i++) {
        const currentX = coordinates.x + stepX * i;
        const currentY = coordinates.y + stepY * i;
        const currentEl = document.elementFromPoint(currentX, currentY);

        if (currentEl) {
          currentEl.dispatchEvent(new MouseEvent('mousemove', {
            bubbles: true, cancelable: true, view: window,
            clientX: currentX, clientY: currentY, buttons: 1
          }));
          currentEl.dispatchEvent(new DragEvent('dragover', {
            bubbles: true, cancelable: true, view: window,
            clientX: currentX, clientY: currentY, dataTransfer
          }));
        }
      }

      // Drop at destination
      dropEl.dispatchEvent(new DragEvent('drop', {
        bubbles: true, cancelable: true, view: window,
        clientX: destination.x, clientY: destination.y, dataTransfer
      }));

      // Drag end
      dragEl.dispatchEvent(new DragEvent('dragend', {
        bubbles: true, cancelable: true, view: window,
        clientX: destination.x, clientY: destination.y, dataTransfer
      }));

      // Mouse up
      dropEl.dispatchEvent(new MouseEvent('mouseup', {
        bubbles: true, cancelable: true, view: window,
        clientX: destination.x, clientY: destination.y
      }));

      return { success: true, message: `Dragged from (${coordinates.x}, ${coordinates.y}) to (${destination.x}, ${destination.y})` };
    }
    return { success: false, message: 'Could not find elements at drag or drop coordinates' };
  }
  return { success: false, message: 'Both coordinates and destination required for drag_drop' };
```

---

## 9. Page Context Extraction

Extracts comprehensive page metadata for AI context.

```typescript
interface PageContext {
  url: string;
  title: string;
  textContent: string;
  links: Array<{ text: string; href: string }>;
  images: Array<{ alt: string; src: string }>;
  forms: Array<{
    id: string;
    action: string;
    inputs: Array<{ name: string; type: string }>
  }>;
  metadata: {
    description?: string;
    keywords?: string;
    author?: string;
  };
  viewport: {
    width: number;
    height: number;
    scrollX: number;
    scrollY: number;
    devicePixelRatio: number;
  };
}

function extractPageContext(): PageContext {
  const links = Array.from(document.querySelectorAll('a'))
    .slice(0, 50)
    .map(a => ({
      text: a.textContent?.trim() || '',
      href: a.href
    }));

  const images = Array.from(document.querySelectorAll('img'))
    .slice(0, 20)
    .map(img => ({
      alt: img.alt,
      src: img.src
    }));

  const forms = Array.from(document.querySelectorAll('form')).map(form => ({
    id: form.id,
    action: form.action,
    inputs: Array.from(form.querySelectorAll('input, textarea, select')).map(input => ({
      name: (input as HTMLInputElement).name,
      type: (input as HTMLInputElement).type || 'text'
    }))
  }));

  const getMetaContent = (name: string): string | undefined => {
    const meta = document.querySelector(`meta[name="${name}"], meta[property="${name}"]`);
    return meta?.getAttribute('content') || undefined;
  };

  return {
    url: window.location.href,
    title: document.title,
    textContent: document.body.innerText.slice(0, 10000),
    links,
    images,
    forms,
    metadata: {
      description: getMetaContent('description') || getMetaContent('og:description'),
      keywords: getMetaContent('keywords'),
      author: getMetaContent('author')
    },
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      devicePixelRatio: window.devicePixelRatio
    }
  };
}
```

---

## 10. Safety Confirmation Dialog

Prompts user for confirmation on sensitive actions.

```typescript
const requiresUserConfirmation = async (functionName: string, args: any): Promise<boolean> => {
  let pageContext: any = {};
  try {
    pageContext = await executeTool('getPageContext', {});
  } catch (e) {
    console.warn('Could not get page context');
  }

  const url = pageContext?.url?.toLowerCase() || '';
  const pageText = pageContext?.text?.toLowerCase() || '';

  // Actions that always require confirmation
  const alwaysConfirm = ['key_combination'];

  // Sensitive page detection
  const isSensitivePage =
    url.includes('checkout') ||
    url.includes('payment') ||
    url.includes('login') ||
    url.includes('signin') ||
    url.includes('admin') ||
    url.includes('delete') ||
    url.includes('remove') ||
    pageText.includes('checkout') ||
    pageText.includes('payment') ||
    pageText.includes('purchase') ||
    pageText.includes('confirm order') ||
    pageText.includes('delete') ||
    pageText.includes('remove account');

  // Sensitive input detection
  const isSensitiveInput = functionName.includes('type') && (
    args.text?.toLowerCase().includes('password') ||
    args.text?.match(/\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}/) ||  // Credit card pattern
    pageText.includes('credit card') ||
    pageText.includes('cvv') ||
    pageText.includes('social security')
  );

  // Form submission detection
  const isFormSubmission = functionName === 'type_text_at' && args.press_enter === true;

  if (alwaysConfirm.includes(functionName) || isSensitivePage || isSensitiveInput || isFormSubmission) {
    const confirmMessage = `🔒 Confirm Action\n\nAction: ${functionName}\nPage: ${url}` +
      `${isSensitivePage ? '\n⚠️ Sensitive page detected' : ''}` +
      `${isSensitiveInput ? '\n⚠️ Sensitive data detected' : ''}` +
      `${isFormSubmission ? '\n⚠️ Form submission' : ''}\n\nProceed?`;

    return window.confirm(confirmMessage);
  }

  return false;  // No confirmation needed, allow action
};
```

---

## 11. Type Definitions

### Zod Validation Schemas

```typescript
import { z } from 'zod';

// Gemini response part types
export const GeminiPartSchema = z.union([
  z.object({
    text: z.string(),
  }),
  z.object({
    functionCall: z.object({
      name: z.string(),
      args: z.record(z.any()).optional(),
    }),
  }),
  z.object({
    function_response: z.any(),
  }),
  z.object({
    inline_data: z.object({
      mime_type: z.string(),
      data: z.string(),
    }),
  }),
]);

// Gemini candidate schema
export const GeminiCandidateSchema = z.object({
  content: z.object({
    parts: z.array(GeminiPartSchema),
  }).optional(),
  finishReason: z.string().optional(),
  safetyResponse: z.object({
    requireConfirmation: z.boolean(),
    message: z.string().optional(),
  }).optional(),
});

// Full Gemini response schema
export const GeminiResponseSchema = z.object({
  candidates: z.array(GeminiCandidateSchema).optional(),
  promptFeedback: z.object({
    blockReason: z.string().optional(),
  }).optional(),
});

// Page context schema
export const PageContextSchema = z.object({
  url: z.string().url().or(z.string().startsWith('data:')),
  title: z.string(),
  textContent: z.string(),
  links: z.array(z.object({
    text: z.string(),
    href: z.string(),
  })).default([]),
  images: z.array(z.object({
    alt: z.string(),
    src: z.string(),
  })).default([]),
  forms: z.array(z.object({
    id: z.string(),
    action: z.string(),
    inputs: z.array(z.object({
      name: z.string(),
      type: z.string(),
    })),
  })).default([]),
  metadata: z.object({
    description: z.string().optional(),
    keywords: z.string().optional(),
    author: z.string().optional(),
  }).optional(),
  viewport: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
    scrollX: z.number(),
    scrollY: z.number(),
    devicePixelRatio: z.number().positive(),
  }).optional(),
});

// Action response schema
export const ActionResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(),
  error: z.string().optional(),
  element: z.string().optional(),
  elementBounds: z.object({
    left: z.number(),
    top: z.number(),
    width: z.number(),
    height: z.number(),
  }).optional(),
  text: z.string().optional(),
});

// Screenshot response schema
export const ScreenshotResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().optional(),
  screenshot: z.string().optional(),
});
```

### TypeScript Interfaces

```typescript
export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: GeminiFunctionCall[];
}

export interface GeminiFunctionCall {
  name: string;
  args?: Record<string, unknown>;
}

export interface BrowserActionParams {
  x?: number;
  y?: number;
  text?: string;
  selector?: string;
  target?: string;
  value?: string;
  direction?: string;
  amount?: number;
  key?: string;
  keys?: string[];
  destination_x?: number;
  destination_y?: number;
  coordinate?: { x: number; y: number };
  press_enter?: boolean;
  clear_before_typing?: boolean;
}

export interface ViewportInfo {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  devicePixelRatio: number;
}
```

---

## 12. Quick Reference

### API Configuration

| Setting | Value |
|---------|-------|
| **Model** | `gemini-2.5-computer-use-preview-10-2025` |
| **Endpoint** | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` |
| **Tool Config** | `{ computer_use: { environment: 'ENVIRONMENT_BROWSER' } }` |
| **Temperature** | `1.0` |

### Coordinate System

| Source | Grid Size | Description |
|--------|-----------|-------------|
| Gemini | 1000 × 1000 | Normalized coordinates |
| Browser | Actual viewport | e.g., 1440 × 900 |

**Scaling Formula:**
```
scaledX = (geminiX / 1000) * viewportWidth
scaledY = (geminiY / 1000) * viewportHeight
```

### Timing

| Action Type | Wait Time |
|-------------|-----------|
| Navigation actions (navigate, click, go_back) | 2500ms |
| Other actions (type, scroll, hover) | 500ms |

### Message Flow

```
1. User sends message
2. Capture screenshot (PNG base64)
3. Attach screenshot to last user message in contents[]
4. Call Gemini API
5. Check for functionCall in response
6. If functionCall: execute action → wait → screenshot → add function_response + screenshot → goto 4
7. If no functionCall: extract text → display to user → done
```

### Function Response Format

```typescript
{
  name: 'click_at',
  response: {
    success: true,
    message: 'Clicked at (720, 225)',
    element: 'BUTTON',
    url: 'https://example.com',        // Required by Gemini
    viewport_info: ' Viewport: 1440x900'
  }
}
```

### Safety Triggers

| Trigger | Examples |
|---------|----------|
| Sensitive URLs | checkout, payment, login, admin, delete |
| Sensitive page content | credit card, cvv, purchase, confirm order |
| Sensitive input patterns | password, credit card numbers |
| Form submission | `press_enter: true` on type_text_at |

---

## File References

| Component | File Path |
|-----------|-----------|
| Sidepanel UI & Agentic Loop | `sidepanel.tsx:357-996` |
| Background Service Worker | `background.ts` |
| Content Script DOM Actions | `content.ts:121-638` |
| Type Definitions | `types.ts` |
| System Prompts | `electron-browser/src/constants/systemPrompts.ts` |
| Electron Computer Use Service | `electron-browser/src/main/computer-use-service.ts` |

---

*This skill guide provides complete implementation details for building AI-powered browser automation using Gemini 2.5 Computer Use API.*
