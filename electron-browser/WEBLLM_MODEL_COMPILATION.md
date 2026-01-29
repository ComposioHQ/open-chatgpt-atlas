# Compiling Gemma-3n-E4B-it for WebLLM

This guide provides step-by-step instructions for compiling the Gemma-3n-E4B-it model for use with WebLLM in this Electron application.

## Overview

WebLLM currently supports Gemma-2B out of the box, but **Gemma 3** models (including Gemma-3n-E4B-it) require custom compilation using MLC-LLM. This process converts the HuggingFace model into a WebGPU-compatible format that can run in the browser/Electron.

## Prerequisites

### 1. System Requirements
- **RAM**: Minimum 16GB (compilation is memory-intensive)
- **Disk Space**: ~20GB free for model files and compilation artifacts
- **GPU**: NVIDIA GPU with CUDA support recommended (for faster compilation)
- **OS**: Linux or macOS (Windows via WSL2)

### 2. Software Dependencies

#### Install Python 3.11+
```bash
python3 --version  # Should be 3.11 or higher
```

#### Install Rust (for WebAssembly compilation)
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source $HOME/.cargo/env
rustup target add wasm32-unknown-unknown
```

#### Install Emscripten (for WebGPU compilation)
```bash
git clone https://github.com/emscripten-core/emsdk.git
cd emsdk
./emsdk install latest
./emsdk activate latest
source ./emsdk_env.sh
```

## Step 1: Install MLC-LLM

### Option A: Build from Source (Recommended for custom models)

```bash
# Clone MLC-LLM repository
git clone --recursive https://github.com/mlc-ai/mlc-llm.git
cd mlc-llm

# Create Python virtual environment
python3 -m venv venv
source venv/bin/activate

# Install build dependencies
pip install --upgrade pip
pip install cmake ninja

# Build MLC-LLM from source
mkdir build && cd build
cmake .. -DCMAKE_BUILD_TYPE=Release
cmake --build . --parallel $(nproc)
cd ..

# Install Python package
pip install -e .
```

### Option B: Install Pre-built Package (if available)
```bash
pip install mlc-llm
```

## Step 2: Install TVM Compiler

```bash
# TVM is required for model compilation
pip install apache-tvm
```

## Step 3: Prepare the Gemma-3n-E4B-it Model

### Download from HuggingFace

```bash
# Install HuggingFace CLI
pip install huggingface_hub[cli]

# Login to HuggingFace (you may need access approval for Gemma models)
huggingface-cli login

# Download the model
huggingface-cli download google/gemma-3n-E4B-it \
  --local-dir ./models/gemma-3n-E4B-it \
  --local-dir-use-symlinks False
```

## Step 4: Create Model Configuration

Create a configuration file `gemma-3n-config.json`:

```json
{
  "model_type": "gemma",
  "model_id": "gemma-3n-E4B-it",
  "quantization": "q4f16_1",
  "model_lib": "gemma_3n_e4b_q4f16_1",
  "context_window_size": 8192,
  "prefill_chunk_size": 2048,
  "temperature": 0.7,
  "top_p": 0.95,
  "presence_penalty": 0.0,
  "frequency_penalty": 0.0
}
```

**Quantization Options:**
- `q4f16_1` - 4-bit weights, 16-bit activations (recommended for 4GB RAM)
- `q4f32_1` - 4-bit weights, 32-bit activations (better quality, needs more RAM)
- `q0f16` - No quantization, 16-bit (best quality, 8GB+ RAM required)

## Step 5: Compile the Model for WebGPU

```bash
# Ensure Emscripten environment is active
source /path/to/emsdk/emsdk_env.sh

# Compile the model
mlc_llm compile \
  ./models/gemma-3n-E4B-it \
  --quantization q4f16_1 \
  --target webgpu \
  --output ./dist/gemma-3n-e4b-it-webgpu \
  --overrides "context_window_size=8192;prefill_chunk_size=2048"
```

This process will:
1. Load the model from HuggingFace format
2. Apply 4-bit quantization to reduce size
3. Compile to WebGPU-compatible format
4. Generate WebAssembly files

**Expected Duration:** 30 minutes to 2 hours depending on hardware.

## Step 6: Package Model Artifacts

After compilation, you'll have:
```
dist/gemma-3n-e4b-it-webgpu/
├── params/               # Model weights (quantized)
├── mlc-chat-config.json  # Runtime configuration
└── gemma-3n-e4b-it.wasm  # WebAssembly library
```

### Host the Model Files

You have two options:

#### Option A: Self-hosted (Recommended for production)
1. Upload the `dist/gemma-3n-e4b-it-webgpu` folder to a CDN or static file server
2. Ensure CORS is properly configured:
   ```
   Access-Control-Allow-Origin: *
   Access-Control-Allow-Methods: GET, HEAD, OPTIONS
   ```

#### Option B: Local Development
1. Place files in `electron-browser/public/models/gemma-3n-e4b-it/`
2. Update the Vite config to serve static files

## Step 7: Update Application Configuration

Edit `electron-browser/src/renderer/config/webllm-config.ts`:

```typescript
export const GEMMA_3N_MODEL_CONFIG = {
  model_url: "https://your-cdn.com/gemma-3n-e4b-it-webgpu/", // Or local path
  model_id: "gemma-3n-E4B-it",
  model_lib_url: "https://your-cdn.com/gemma-3n-e4b-it-webgpu/gemma-3n-e4b-it.wasm",
  required_features: ["shader-f16"],
};
```

## Step 8: Test the Integration

```bash
cd electron-browser
npm install
npm run dev
```

The application should:
1. Show download progress when first loading
2. Cache the model locally (IndexedDB)
3. Load instantly on subsequent uses

## Troubleshooting

### Issue: Compilation fails with "Out of Memory"
**Solution:** Increase system swap space or use a machine with more RAM:
```bash
# Increase swap (Linux)
sudo fallocate -l 16G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
```

### Issue: WebGPU not supported in Electron
**Solution:** Ensure you're using Electron 28+ and enable WebGPU flags:
```javascript
// In main process
app.commandLine.appendSwitch('enable-features', 'Vulkan');
app.commandLine.appendSwitch('enable-unsafe-webgpu');
```

### Issue: Model loads but inference is very slow
**Solution:**
- Check GPU is being used: Look for "webgpu" in console logs
- Try reducing `context_window_size` to 4096
- Use lighter quantization: `q4f16_1` instead of `q4f32_1`

### Issue: Model download fails or times out
**Solution:**
- Check CORS configuration on your CDN
- Implement retry logic with exponential backoff
- Consider chunked downloading for large files

## Performance Optimization

### For 4GB RAM Targets (Smartphone-level specs):
- Use `q4f16_1` quantization (reduces model to ~2-3GB)
- Set `context_window_size: 4096` (lower memory usage)
- Enable `prefill_chunk_size: 1024` (process in smaller batches)
- Limit concurrent requests to 1

### Model Size Estimates:
- **Original FP16**: ~8GB
- **q4f16_1 quantized**: ~2.5GB
- **q4f32_1 quantized**: ~3GB

## Alternative: Use Pre-compiled Models

If compilation is too complex, you can:

1. **Request pre-compiled model**: Open an issue at https://github.com/mlc-ai/web-llm/issues requesting Gemma-3n-E4B-it support

2. **Use existing Gemma-2-2b-it**: Already available in WebLLM, just change model ID in config:
   ```typescript
   model_id: "Gemma-2-2b-it-q4f16_1"
   ```

## Resources

- [WebLLM Documentation](https://webllm.mlc.ai/)
- [MLC-LLM GitHub](https://github.com/mlc-ai/mlc-llm)
- [Model Request Issue #675](https://github.com/mlc-ai/web-llm/issues/675)
- [Gemma 3 on Web Guide](https://ai.google.dev/gemma/docs/integrations/web)
- [MLC Model Compilation Docs](https://llm.mlc.ai/docs/compilation/compile_models.html)

## Next Steps

Once the model is compiled and hosted:
1. The WebLLM engine service will automatically download and cache it
2. Progress will be shown to users during first load
3. Subsequent loads will use cached version from IndexedDB

For questions or issues, refer to the MLC-LLM community forums or open an issue in the project repository.
