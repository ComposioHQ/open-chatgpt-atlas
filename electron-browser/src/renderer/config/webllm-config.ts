/**
 * WebLLM Configuration for Gemma-3n-E4B-it Model
 *
 * This configuration specifies the model URL, quantization settings,
 * and runtime parameters for the local WebLLM inference engine.
 */

export interface WebLLMModelConfig {
  model_url: string;
  model_id: string;
  model_lib_url: string;
  vram_required_MB?: number;
  low_resource_required?: boolean;
  required_features?: string[];
}

/**
 * Gemma-3n-E4B-it Model Configuration
 *
 * TODO: After compiling the model following WEBLLM_MODEL_COMPILATION.md,
 * update the URLs below to point to your hosted model artifacts.
 *
 * For local development, you can place the compiled model in:
 * electron-browser/public/models/gemma-3n-e4b-it/
 */
export const GEMMA_3N_MODEL_CONFIG: WebLLMModelConfig = {
  // Update this URL after compiling the model
  // model_url: "https://your-cdn.com/models/gemma-3n-e4b-it/",
  model_url: "/models/gemma-3n-e4b-it/", // Local development path

  model_id: "gemma-3n-E4B-it-q4f16_1",

  // Update this URL to match your WebAssembly library location
  // model_lib_url: "https://your-cdn.com/models/gemma-3n-e4b-it/gemma-3n-e4b-it.wasm",
  model_lib_url: "/models/gemma-3n-e4b-it/gemma-3n-e4b-it.wasm", // Local development

  // Estimated VRAM requirement (in MB) for q4f16_1 quantization
  vram_required_MB: 2500,

  // Optimized for low-resource devices (4GB RAM, integrated GPU)
  low_resource_required: true,

  // Required WebGPU features
  required_features: ["shader-f16"],
};

/**
 * WebLLM Chat Configuration
 * Optimized for 4GB RAM target with integrated GPU
 */
export const WEBLLM_CHAT_CONFIG = {
  // Context window size (tokens) - reduced for low-resource devices
  context_window_size: 4096,

  // Process input in smaller chunks to reduce memory spikes
  prefill_chunk_size: 1024,

  // Generation parameters
  temperature: 0.7,
  top_p: 0.95,
  max_gen_len: 2048,

  // Presence and frequency penalties
  presence_penalty: 0.0,
  frequency_penalty: 0.0,

  // Streaming for better UX
  stream: true,

  // Stop tokens
  stop: ["</s>", "<|endoftext|>"],
};

/**
 * Cache Configuration
 * WebLLM caches compiled models in IndexedDB for faster subsequent loads
 */
export const CACHE_CONFIG = {
  // Enable model caching
  enable_cache: true,

  // Cache database name
  cache_db_name: "webllm_model_cache",

  // Cache version (increment to force re-download)
  cache_version: 1,
};

/**
 * Fallback Models
 * If Gemma-3n-E4B-it is not yet compiled, use these pre-compiled alternatives
 */
export const FALLBACK_MODELS = {
  // Gemma-2-2B is officially supported by WebLLM
  gemma_2_2b: "Gemma-2-2b-it-q4f16_1",

  // Other small models for testing
  phi_3_mini: "Phi-3-mini-4k-instruct-q4f16_1",
  llama_3_8b: "Llama-3-8B-Instruct-q4f16_1",
};

/**
 * Get the active model configuration
 * This allows switching between custom and fallback models
 */
export function getActiveModelConfig(): { useCustomModel: boolean; modelId: string } {
  // Check if custom model is available (you can implement detection logic)
  const customModelAvailable = false; // Set to true after compiling Gemma-3n-E4B-it

  if (customModelAvailable) {
    return {
      useCustomModel: true,
      modelId: GEMMA_3N_MODEL_CONFIG.model_id,
    };
  }

  // Use fallback model
  return {
    useCustomModel: false,
    modelId: FALLBACK_MODELS.gemma_2_2b,
  };
}
