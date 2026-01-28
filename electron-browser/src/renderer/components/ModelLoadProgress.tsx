/**
 * Model Load Progress Component
 *
 * Displays a progress indicator during WebLLM model download and initialization.
 * Shows progress percentage, status text, and elapsed time.
 */

import React from "react";
import { ModelLoadProgress as ProgressData } from "../services/webllm-engine";

interface ModelLoadProgressProps {
  progress: ProgressData;
  modelName: string;
}

export const ModelLoadProgress: React.FC<ModelLoadProgressProps> = ({ progress, modelName }) => {
  const formatTime = (milliseconds: number): string => {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes > 0) {
      return `${minutes}m ${remainingSeconds}s`;
    }
    return `${seconds}s`;
  };

  const getProgressColor = (progress: number): string => {
    if (progress < 30) return "#ef4444"; // red
    if (progress < 70) return "#f59e0b"; // amber
    return "#10b981"; // green
  };

  return (
    <div className="model-load-progress">
      <div className="progress-header">
        <h3>Loading AI Model</h3>
        <span className="model-name">{modelName}</span>
      </div>

      <div className="progress-details">
        <div className="progress-text">{progress.text}</div>
        <div className="progress-meta">
          <span className="progress-percentage">{progress.progress.toFixed(1)}%</span>
          <span className="progress-time">{formatTime(progress.timeElapsed)}</span>
        </div>
      </div>

      <div className="progress-bar-container">
        <div
          className="progress-bar-fill"
          style={{
            width: `${progress.progress}%`,
            backgroundColor: getProgressColor(progress.progress),
          }}
        >
          <div className="progress-bar-shimmer" />
        </div>
      </div>

      <div className="progress-info">
        <p>
          The model is being downloaded and cached locally. This only happens once - subsequent
          loads will be instant.
        </p>
      </div>

      <style>{`
        .model-load-progress {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          padding: 2rem;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          border-radius: 12px;
          color: white;
          max-width: 500px;
          margin: 2rem auto;
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
        }

        .progress-header {
          text-align: center;
        }

        .progress-header h3 {
          margin: 0;
          font-size: 1.5rem;
          font-weight: 600;
        }

        .model-name {
          display: block;
          margin-top: 0.5rem;
          font-size: 0.875rem;
          opacity: 0.9;
          font-family: monospace;
        }

        .progress-details {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }

        .progress-text {
          font-size: 0.95rem;
          opacity: 0.95;
          min-height: 1.5rem;
        }

        .progress-meta {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.875rem;
        }

        .progress-percentage {
          font-weight: 600;
          font-size: 1.25rem;
        }

        .progress-time {
          opacity: 0.8;
        }

        .progress-bar-container {
          width: 100%;
          height: 8px;
          background: rgba(255, 255, 255, 0.2);
          border-radius: 9999px;
          overflow: hidden;
          position: relative;
        }

        .progress-bar-fill {
          height: 100%;
          border-radius: 9999px;
          transition: width 0.3s ease, background-color 0.3s ease;
          position: relative;
          overflow: hidden;
        }

        .progress-bar-shimmer {
          position: absolute;
          top: 0;
          left: -100%;
          width: 100%;
          height: 100%;
          background: linear-gradient(
            90deg,
            transparent,
            rgba(255, 255, 255, 0.3),
            transparent
          );
          animation: shimmer 2s infinite;
        }

        @keyframes shimmer {
          0% {
            left: -100%;
          }
          100% {
            left: 100%;
          }
        }

        .progress-info {
          text-align: center;
          margin-top: 0.5rem;
        }

        .progress-info p {
          margin: 0;
          font-size: 0.8rem;
          opacity: 0.85;
          line-height: 1.4;
        }
      `}</style>
    </div>
  );
};

/**
 * Minimal Loading Spinner for Quick Loads
 */
export const ModelLoadSpinner: React.FC<{ modelName: string }> = ({ modelName }) => {
  return (
    <div className="model-load-spinner">
      <div className="spinner" />
      <p>Loading {modelName}...</p>

      <style>{`
        .model-load-spinner {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1rem;
          padding: 2rem;
        }

        .spinner {
          width: 40px;
          height: 40px;
          border: 4px solid rgba(102, 126, 234, 0.2);
          border-top-color: #667eea;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        .model-load-spinner p {
          margin: 0;
          color: #64748b;
          font-size: 0.875rem;
        }
      `}</style>
    </div>
  );
};
