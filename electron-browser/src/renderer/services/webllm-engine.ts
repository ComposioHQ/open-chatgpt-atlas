/**
 * WebLLM Engine Service
 *
 * Manages the WebLLM inference engine, including:
 * - Model initialization and caching
 * - Chat completions with streaming
 * - Progress tracking for model downloads
 * - Memory management for low-resource devices
 */

import * as webllm from "@mlc-ai/web-llm";
import {
  GEMMA_3N_MODEL_CONFIG,
  WEBLLM_CHAT_CONFIG,
  CACHE_CONFIG,
  getActiveModelConfig,
} from "../config/webllm-config";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface StreamChunk {
  text: string;
  finished: boolean;
}

export interface ModelLoadProgress {
  progress: number; // 0-100
  text: string;
  timeElapsed: number;
}

export type ProgressCallback = (progress: ModelLoadProgress) => void;
export type StreamCallback = (chunk: StreamChunk) => void;

class WebLLMEngineService {
  private engine: webllm.MLCEngine | null = null;
  private isInitialized = false;
  private isLoading = false;
  private modelConfig = getActiveModelConfig();
  private loadStartTime = 0;

  /**
   * Initialize the WebLLM engine and load the model
   * @param progressCallback - Callback for progress updates during model download
   */
  async initialize(progressCallback?: ProgressCallback): Promise<void> {
    if (this.isInitialized) {
      console.log("WebLLM engine already initialized");
      return;
    }

    if (this.isLoading) {
      console.log("WebLLM engine is currently loading");
      return;
    }

    this.isLoading = true;
    this.loadStartTime = Date.now();

    try {
      console.log("Initializing WebLLM engine with model:", this.modelConfig.modelId);

      // Create engine with progress callback
      const initProgressCallback = (report: webllm.InitProgressReport) => {
        const timeElapsed = Date.now() - this.loadStartTime;

        if (progressCallback) {
          progressCallback({
            progress: report.progress * 100,
            text: report.text,
            timeElapsed,
          });
        }

        console.log(`[WebLLM] ${report.text} - ${(report.progress * 100).toFixed(1)}%`);
      };

      // Configuration for the engine
      const engineConfig: webllm.MLCEngineConfig = {
        initProgressCallback,
      };

      // Create the engine
      this.engine = await webllm.CreateMLCEngine(
        this.modelConfig.modelId,
        engineConfig,
        // Optional: Custom app config for self-hosted models
        this.modelConfig.useCustomModel ? this.getCustomAppConfig() : undefined
      );

      this.isInitialized = true;
      this.isLoading = false;

      console.log("WebLLM engine initialized successfully");
    } catch (error) {
      this.isLoading = false;
      console.error("Failed to initialize WebLLM engine:", error);
      throw new Error(`WebLLM initialization failed: ${error}`);
    }
  }

  /**
   * Get custom app configuration for self-hosted models
   */
  private getCustomAppConfig(): webllm.AppConfig {
    return {
      model_list: [
        {
          model_url: GEMMA_3N_MODEL_CONFIG.model_url,
          model_id: GEMMA_3N_MODEL_CONFIG.model_id,
          model_lib_url: GEMMA_3N_MODEL_CONFIG.model_lib_url,
          vram_required_MB: GEMMA_3N_MODEL_CONFIG.vram_required_MB,
          low_resource_required: GEMMA_3N_MODEL_CONFIG.low_resource_required,
          required_features: GEMMA_3N_MODEL_CONFIG.required_features,
        },
      ],
    };
  }

  /**
   * Generate a chat completion with streaming
   * @param messages - Array of chat messages
   * @param streamCallback - Callback for each token generated
   */
  async chatCompletion(
    messages: ChatMessage[],
    streamCallback?: StreamCallback
  ): Promise<string> {
    if (!this.isInitialized || !this.engine) {
      throw new Error("WebLLM engine not initialized. Call initialize() first.");
    }

    try {
      let fullResponse = "";

      const request: webllm.ChatCompletionRequest = {
        messages: messages as webllm.ChatCompletionMessageParam[],
        stream: true,
        stream_options: { include_usage: true },
        temperature: WEBLLM_CHAT_CONFIG.temperature,
        top_p: WEBLLM_CHAT_CONFIG.top_p,
        max_tokens: WEBLLM_CHAT_CONFIG.max_gen_len,
        presence_penalty: WEBLLM_CHAT_CONFIG.presence_penalty,
        frequency_penalty: WEBLLM_CHAT_CONFIG.frequency_penalty,
      };

      const asyncChunkGenerator = await this.engine.chat.completions.create(request);

      for await (const chunk of asyncChunkGenerator) {
        const delta = chunk.choices[0]?.delta?.content || "";
        fullResponse += delta;

        if (streamCallback) {
          streamCallback({
            text: delta,
            finished: chunk.choices[0]?.finish_reason !== null,
          });
        }
      }

      return fullResponse;
    } catch (error) {
      console.error("Chat completion error:", error);
      throw new Error(`Chat completion failed: ${error}`);
    }
  }

  /**
   * Generate a non-streaming chat completion
   * @param messages - Array of chat messages
   */
  async chatCompletionSync(messages: ChatMessage[]): Promise<string> {
    if (!this.isInitialized || !this.engine) {
      throw new Error("WebLLM engine not initialized. Call initialize() first.");
    }

    try {
      const request: webllm.ChatCompletionRequest = {
        messages: messages as webllm.ChatCompletionMessageParam[],
        stream: false,
        temperature: WEBLLM_CHAT_CONFIG.temperature,
        top_p: WEBLLM_CHAT_CONFIG.top_p,
        max_tokens: WEBLLM_CHAT_CONFIG.max_gen_len,
      };

      const completion = await this.engine.chat.completions.create(request);
      return completion.choices[0]?.message?.content || "";
    } catch (error) {
      console.error("Chat completion error:", error);
      throw new Error(`Chat completion failed: ${error}`);
    }
  }

  /**
   * Reset the chat history (clear KV cache)
   */
  async resetChat(): Promise<void> {
    if (!this.engine) {
      console.warn("Cannot reset chat: engine not initialized");
      return;
    }

    try {
      await this.engine.resetChat();
      console.log("Chat history reset");
    } catch (error) {
      console.error("Failed to reset chat:", error);
    }
  }

  /**
   * Get runtime statistics (tokens/sec, memory usage, etc.)
   */
  async getRuntimeStats(): Promise<string> {
    if (!this.engine) {
      return "Engine not initialized";
    }

    try {
      return await this.engine.runtimeStatsText();
    } catch (error) {
      console.error("Failed to get runtime stats:", error);
      return "Stats unavailable";
    }
  }

  /**
   * Interrupt the current generation
   */
  async interruptGeneration(): Promise<void> {
    if (!this.engine) {
      console.warn("Cannot interrupt: engine not initialized");
      return;
    }

    try {
      this.engine.interruptGenerate();
      console.log("Generation interrupted");
    } catch (error) {
      console.error("Failed to interrupt generation:", error);
    }
  }

  /**
   * Unload the model and free resources
   */
  async unload(): Promise<void> {
    if (!this.engine) {
      console.warn("Cannot unload: engine not initialized");
      return;
    }

    try {
      await this.engine.unload();
      this.engine = null;
      this.isInitialized = false;
      console.log("Model unloaded successfully");
    } catch (error) {
      console.error("Failed to unload model:", error);
    }
  }

  /**
   * Check if the engine is ready for inference
   */
  isReady(): boolean {
    return this.isInitialized && this.engine !== null;
  }

  /**
   * Get current model ID
   */
  getModelId(): string {
    return this.modelConfig.modelId;
  }
}

// Export singleton instance
export const webllmEngine = new WebLLMEngineService();
