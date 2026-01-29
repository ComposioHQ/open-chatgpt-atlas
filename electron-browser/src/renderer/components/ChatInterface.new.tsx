/**
 * ChatInterface - WebLLM Edition
 *
 * Simplified chat interface using local WebLLM inference with DOM monitoring.
 * No cloud APIs, browser automation, or tool calling - just AI-assisted browsing.
 */

import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Message, Settings } from '../types';
import { webllmEngine } from '../services/webllm-engine';
import { domMonitor } from '../services/dom-monitor';
import { ModelLoadProgress, ModelLoadSpinner } from './ModelLoadProgress';
import type { ModelLoadProgress as ProgressData } from '../services/webllm-engine';

interface ChatInterfaceProps {
  settings: Settings | null;
  onOpenSettings: () => void;
}

export const ChatInterface = ({ settings, onOpenSettings }: ChatInterfaceProps) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [modelLoadProgress, setModelLoadProgress] = useState<ProgressData | null>(null);
  const [isModelReady, setIsModelReady] = useState(false);
  const [currentPageContext, setCurrentPageContext] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Initialize WebLLM engine on mount
  useEffect(() => {
    initializeEngine();
  }, []);

  // Setup DOM monitoring when settings change
  useEffect(() => {
    if (settings?.enableDomMonitoring && isModelReady) {
      startDomMonitoring();
    } else {
      domMonitor.stopMonitoring();
    }

    return () => {
      domMonitor.stopMonitoring();
    };
  }, [settings?.enableDomMonitoring, isModelReady]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load chat history from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('chatHistory');
    if (saved) {
      try {
        setMessages(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to load chat history:', e);
      }
    }
  }, []);

  // Save chat history to localStorage
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem('chatHistory', JSON.stringify(messages));
    }
  }, [messages]);

  const initializeEngine = async () => {
    try {
      if (webllmEngine.isReady()) {
        setIsModelReady(true);
        return;
      }

      await webllmEngine.initialize((progress) => {
        setModelLoadProgress(progress);
      });

      setIsModelReady(true);
      setModelLoadProgress(null);
    } catch (error) {
      console.error('Failed to initialize WebLLM:', error);
      alert('Failed to initialize AI model. Please refresh and try again.');
    }
  };

  const startDomMonitoring = () => {
    domMonitor.startMonitoring(
      (change) => {
        if (change.type === 'navigation') {
          console.log('Navigation detected:', change.url);
        }

        if (change.snapshot && settings?.autoCapture) {
          setCurrentPageContext(change.snapshot.markdown);
          console.log('Page context captured:', change.snapshot.wordCount, 'words');
        }
      },
      {
        enabled: true,
        trackNavigation: true,
        trackContent: true,
        captureSnapshot: settings?.autoCapture ?? true,
        debounceMs: 1000,
      }
    );
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading || !isModelReady) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim(),
      timestamp: Date.now(),
      pageContext: currentPageContext || undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    // Build context for LLM
    const conversationHistory = messages.map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));

    // Add current page context if available
    let systemMessage = 'You are a helpful AI assistant for web browsing.';
    if (currentPageContext) {
      systemMessage += `\n\nCurrent page content:\n${currentPageContext.substring(0, 5000)}`;
    }

    try {
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMessage]);

      let fullResponse = '';

      await webllmEngine.chatCompletion(
        [
          { role: 'system', content: systemMessage },
          ...conversationHistory,
          { role: 'user', content: userMessage.content },
        ],
        (chunk) => {
          fullResponse += chunk.text;
          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: fullResponse,
            };
            return updated;
          });
        }
      );
    } catch (error) {
      console.error('Chat error:', error);
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          content: 'Sorry, I encountered an error. Please try again.',
        };
        return updated;
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const clearHistory = () => {
    if (confirm('Are you sure you want to clear chat history?')) {
      setMessages([]);
      localStorage.removeItem('chatHistory');
      webllmEngine.resetChat();
    }
  };

  // Show model loading UI
  if (modelLoadProgress) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <ModelLoadProgress progress={modelLoadProgress} modelName={webllmEngine.getModelId()} />
      </div>
    );
  }

  // Show spinner while initializing
  if (!isModelReady) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <ModelLoadSpinner modelName="WebLLM" />
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.title}>Atlas AI Copilot</h1>
          <span style={styles.subtitle}>
            {domMonitor.isActive() ? '🟢 Monitoring active' : '⚪ Monitoring off'}
          </span>
        </div>
        <div style={styles.headerRight}>
          <button onClick={clearHistory} style={styles.clearButton}>
            Clear
          </button>
          <button onClick={onOpenSettings} style={styles.settingsButton}>
            Settings
          </button>
        </div>
      </div>

      {/* Messages */}
      <div style={styles.messagesContainer}>
        {messages.length === 0 && (
          <div style={styles.emptyState}>
            <h2>Welcome to Atlas AI Copilot</h2>
            <p>Ask me anything about the current webpage or start a conversation.</p>
            <div style={styles.suggestions}>
              <button onClick={() => setInput('Summarize this page')} style={styles.suggestionButton}>
                Summarize this page
              </button>
              <button onClick={() => setInput('What are the main points?')} style={styles.suggestionButton}>
                What are the main points?
              </button>
              <button onClick={() => setInput('Explain this content')} style={styles.suggestionButton}>
                Explain this content
              </button>
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            style={{
              ...styles.messageRow,
              justifyContent: message.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                ...styles.messageBubble,
                ...(message.role === 'user' ? styles.userMessage : styles.assistantMessage),
              }}
            >
              {message.role === 'assistant' ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              ) : (
                <p>{message.content}</p>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div style={{ ...styles.messageRow, justifyContent: 'flex-start' }}>
            <div style={{ ...styles.messageBubble, ...styles.assistantMessage }}>
              <div style={styles.typingIndicator}>
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div style={styles.inputContainer}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about this page or chat with AI..."
          style={styles.textarea}
          rows={1}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || isLoading}
          style={{
            ...styles.sendButton,
            opacity: input.trim() && !isLoading ? 1 : 0.5,
          }}
        >
          Send
        </button>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    backgroundColor: '#ffffff',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 20px',
    borderBottom: '1px solid #e5e5e5',
    backgroundColor: '#fafafa',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '12px',
  },
  title: {
    fontSize: '18px',
    fontWeight: 600,
    margin: 0,
  },
  subtitle: {
    fontSize: '12px',
    color: '#666',
  },
  headerRight: {
    display: 'flex',
    gap: '8px',
  },
  clearButton: {
    padding: '6px 12px',
    backgroundColor: '#f5f5f5',
    border: '1px solid #e5e5e5',
    borderRadius: '6px',
    fontSize: '13px',
    cursor: 'pointer',
  },
  settingsButton: {
    padding: '6px 12px',
    backgroundColor: '#1a1a1a',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    fontSize: '13px',
    cursor: 'pointer',
  },
  messagesContainer: {
    flex: 1,
    overflowY: 'auto',
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  emptyState: {
    textAlign: 'center',
    padding: '40px 20px',
    color: '#666',
  },
  suggestions: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    marginTop: '20px',
    alignItems: 'center',
  },
  suggestionButton: {
    padding: '10px 16px',
    backgroundColor: '#f5f5f5',
    border: '1px solid #e5e5e5',
    borderRadius: '8px',
    fontSize: '14px',
    cursor: 'pointer',
  },
  messageRow: {
    display: 'flex',
    width: '100%',
  },
  messageBubble: {
    maxWidth: '70%',
    padding: '12px 16px',
    borderRadius: '12px',
    fontSize: '14px',
    lineHeight: '1.5',
  },
  userMessage: {
    backgroundColor: '#1a1a1a',
    color: '#ffffff',
  },
  assistantMessage: {
    backgroundColor: '#f5f5f5',
    color: '#1a1a1a',
  },
  typingIndicator: {
    display: 'flex',
    gap: '4px',
  },
  inputContainer: {
    display: 'flex',
    gap: '12px',
    padding: '16px 20px',
    borderTop: '1px solid #e5e5e5',
    backgroundColor: '#fafafa',
  },
  textarea: {
    flex: 1,
    padding: '12px',
    border: '1px solid #e5e5e5',
    borderRadius: '8px',
    fontSize: '14px',
    resize: 'none',
    fontFamily: 'inherit',
  },
  sendButton: {
    padding: '12px 24px',
    backgroundColor: '#1a1a1a',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
