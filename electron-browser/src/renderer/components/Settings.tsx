import { useState } from 'react';
import type { Settings as SettingsType } from '../types';
import { getActiveModelConfig } from '../config/webllm-config';

interface SettingsProps {
  settings: SettingsType | null;
  onSave: (settings: SettingsType) => void;
  onClose: () => void;
}

const Settings = ({ settings, onSave, onClose }: SettingsProps) => {
  const [enableDomMonitoring, setEnableDomMonitoring] = useState(
    settings?.enableDomMonitoring ?? true
  );
  const [autoCapture, setAutoCapture] = useState(settings?.autoCapture ?? true);

  const modelConfig = getActiveModelConfig();

  const handleSave = async () => {
    onSave({
      enableDomMonitoring,
      autoCapture,
      modelId: modelConfig.modelId,
    });
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        backgroundColor: '#ffffff',
        color: '#1a1a1a',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid #e5e5e5',
        }}
      >
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Settings</h1>
        <button
          onClick={onClose}
          style={{
            padding: '6px 14px',
            backgroundColor: '#f5f5f5',
            color: '#1a1a1a',
            border: '1px solid #e5e5e5',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          Close
        </button>
      </div>

      {/* Settings Form */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div style={{ width: '100%', maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Model Info */}
          <div
            style={{
              padding: '16px',
              backgroundColor: '#f9f9f9',
              borderRadius: '8px',
              borderLeft: '3px solid #10b981',
            }}
          >
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>
              Local AI Model
            </h3>
            <p style={{ fontSize: '13px', color: '#666', lineHeight: '1.6', margin: 0 }}>
              <strong>Model:</strong> {modelConfig.modelId}
              <br />
              <strong>Type:</strong> Local inference (no API keys required)
              <br />
              <strong>Privacy:</strong> All processing happens on your device
            </p>
          </div>

          {/* DOM Monitoring Settings */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>
              Web Page Monitoring
            </h3>

            {/* Enable DOM Monitoring */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <input
                type="checkbox"
                id="enableDomMonitoring"
                checked={enableDomMonitoring}
                onChange={(e) => setEnableDomMonitoring(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <label htmlFor="enableDomMonitoring" style={{ fontSize: '14px', fontWeight: 500, cursor: 'pointer' }}>
                Enable real-time DOM monitoring
              </label>
            </div>
            <p style={{ fontSize: '12px', color: '#666', margin: '-8px 0 0 30px' }}>
              Monitor webpage changes and provide context to the AI assistant
            </p>

            {/* Auto-capture */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <input
                type="checkbox"
                id="autoCapture"
                checked={autoCapture}
                onChange={(e) => setAutoCapture(e.target.checked)}
                disabled={!enableDomMonitoring}
                style={{ width: '18px', height: '18px', cursor: enableDomMonitoring ? 'pointer' : 'not-allowed' }}
              />
              <label
                htmlFor="autoCapture"
                style={{
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: enableDomMonitoring ? 'pointer' : 'not-allowed',
                  color: enableDomMonitoring ? '#1a1a1a' : '#999'
                }}
              >
                Auto-capture page snapshots
              </label>
            </div>
            <p style={{ fontSize: '12px', color: '#666', margin: '-8px 0 0 30px' }}>
              Automatically capture page content when significant changes are detected
            </p>
          </div>

          {/* Info Section */}
          <div
            style={{
              padding: '16px',
              backgroundColor: '#f9f9f9',
              borderRadius: '8px',
              borderLeft: '3px solid #2563eb',
            }}
          >
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>
              About Atlas Browser (WebLLM Edition)
            </h3>
            <p style={{ fontSize: '13px', color: '#666', lineHeight: '1.6', margin: 0 }}>
              Atlas Browser now runs completely offline using WebLLM for local AI inference.
              <br />
              <br />
              <strong>Features:</strong>
              <br />
              • Privacy-first: All AI processing happens locally on your device
              <br />
              • No API keys required
              <br />
              • Real-time webpage monitoring and context awareness
              <br />
              • Read-only AI copilot for browsing assistance
              <br />
              <br />
              <strong>First Launch:</strong> The AI model will download once (~2-3GB) and cache locally.
            </p>
          </div>
        </div>
      </div>

      {/* Save Button */}
      <div
        style={{
          padding: '20px',
          borderTop: '1px solid #e5e5e5',
          backgroundColor: '#ffffff',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div style={{ width: '100%', maxWidth: '600px' }}>
          <button
            onClick={handleSave}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: '#1a1a1a',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};

export default Settings;
