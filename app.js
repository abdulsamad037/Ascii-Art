(function () {
  // Error Logging System
  const debugConsole = document.getElementById('debugConsole');
  const debugLog = document.getElementById('debugLog');

  function logError(message, source, lineno, colno, error) {
    if (debugConsole) debugConsole.style.display = 'block';
    if (debugLog) {
      const errText = error ? (error.stack || error.message || error) : `${message} at ${source}:${lineno}:${colno}`;
      debugLog.textContent = `[${new Date().toLocaleTimeString()}] ${errText}\n` + debugLog.textContent;
    }
    console.error("DEBUG ERROR:", error || message);
  }

  window.addEventListener('error', (e) => {
    logError(e.message, e.filename, e.lineno, e.colno, e.error);
  });

  window.addEventListener('unhandledrejection', (e) => {
    if (debugConsole) debugConsole.style.display = 'block';
    if (debugLog) {
      const errText = e.reason ? (e.reason.stack || e.reason.message || e.reason) : 'Unhandled promise rejection';
      debugLog.textContent = `[${new Date().toLocaleTimeString()}] REJECTION: ${errText}\n` + debugLog.textContent;
    }
    console.error("DEBUG REJECTION:", e.reason);
  });

  // Elements
  const webcamVideo = document.getElementById('webcamVideo');
  const asciiCanvas = document.getElementById('asciiCanvas');
  const ctx = asciiCanvas.getContext('2d');
  
  const cameraPrompt = document.getElementById('cameraPrompt');
  const cameraError = document.getElementById('cameraError');
  const cameraErrorMessage = document.getElementById('cameraErrorMessage');
  const loadingState = document.getElementById('loadingState');
  
  const btnRequestCamera = document.getElementById('btnRequestCamera');
  const btnRetryCamera = document.getElementById('btnRetryCamera');
  const cameraSelect = document.getElementById('cameraSelect');
  
  const resolutionInput = document.getElementById('resolutionInput');
  const resolutionVal = document.getElementById('resolutionVal');
  const brightnessInput = document.getElementById('brightnessInput');
  const brightnessVal = document.getElementById('brightnessVal');
  const contrastInput = document.getElementById('contrastInput');
  const contrastVal = document.getElementById('contrastVal');
  const invertInput = document.getElementById('invertInput');
  
  const charSetSelect = document.getElementById('charSetSelect');
  const customRampGroup = document.getElementById('customRampGroup');
  const customRampInput = document.getElementById('customRampInput');
  
  const colorPaletteSelect = document.getElementById('colorPaletteSelect');
  const scanlinesInput = document.getElementById('scanlinesInput');
  const flickerInput = document.getElementById('flickerInput');
  
  const btnSnapPng = document.getElementById('btnSnapPng');
  const btnSnapTxt = document.getElementById('btnSnapTxt');
  const btnRecord = document.getElementById('btnRecord');
  const btnToggleMaximize = document.getElementById('btnToggleMaximize');
  const recordingBadge = document.getElementById('recordingBadge');
  const recordingTimer = document.getElementById('recordingTimer');
  
  const fpsVal = document.getElementById('fpsVal');
  const gridDimensions = document.getElementById('gridDimensions');
  const systemTime = document.getElementById('systemTime');
  const flickerOverlay = document.getElementById('flickerOverlay');

  // Application State
  let webcamStream = null;
  let animationFrameId = null;
  let isStreaming = false;
  let videoDevices = [];
  
  // Downsampling configuration
  const fontWidth = 7;
  const fontHeight = 12;
  const charAspectRatio = fontWidth / fontHeight; // ~0.58

  // Offscreen canvas for downsampling
  const offscreenCanvas = document.createElement('canvas');
  const offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });

  // FPS tracking
  let lastTime = performance.now();
  let frameCount = 0;
  let fps = 0;

  // Matrix palette drops
  let matrixDrops = [];

  // Recording State
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordingStartTime = null;
  let recordingInterval = null;
  let isRecording = false;

  // Character sets mapping
  const charRamps = {
    standard: " .:-=+*#%@",
    blocky: " ░▒▓█",
    binary: "01",
    matrix: " ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ",
    detailed: " .`'-_,:;=^\"~+!|?()[]{}<>iIlL1tfjrxnuvczXYUJCLQ0OZ#MW&8%B@$"
  };

  // Clock
  function updateTime() {
    const now = new Date();
    const pad = (num) => String(num).padStart(2, '0');
    systemTime.textContent = `SYS_TIME: ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }
  setInterval(updateTime, 1000);
  updateTime();

  // Initialize Matrix Drops
  function initMatrixDrops(cols, rows) {
    matrixDrops = [];
    for (let i = 0; i < cols; i++) {
      matrixDrops.push(Math.random() * -rows);
    }
  }

  // Request Webcam Access
  async function initCamera(deviceId = null) {
    // Show loading, hide overlays
    cameraPrompt.style.display = 'none';
    cameraError.style.display = 'none';
    loadingState.style.display = 'flex';

    if (!navigator.mediaDevices) {
      showErrorState({
        name: 'SecureContextError',
        message: 'Webcam APIs are disabled by the browser in insecure contexts. Please ensure you access this app via http://localhost:8080, http://127.0.0.1:8080, or an HTTPS connection.'
      });
      return;
    }

    if (webcamStream) {
      webcamStream.getTracks().forEach(track => track.stop());
    }
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }

    const constraints = {
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' },
      audio: true // Request audio for video recording
    };

    try {
      webcamStream = await navigator.mediaDevices.getUserMedia(constraints);
      webcamVideo.srcObject = webcamStream;
      
      // Start video playback (handles loading metadata and frames)
      try {
        await webcamVideo.play();
      } catch (playErr) {
        console.warn("webcamVideo.play() failed initially:", playErr);
      }

      loadingState.style.display = 'none';
      isStreaming = true;

      // Enable export / capture buttons
      btnSnapPng.disabled = false;
      btnSnapTxt.disabled = false;
      btnRecord.disabled = false;
      cameraSelect.disabled = false;

      // Get lists of video inputs
      await enumerateDevices();
      
      // Start render loop
      lastTime = performance.now();
      frameCount = 0;
      requestAnimationFrame(renderLoop);

    } catch (err) {
      console.error("Camera access error:", err);
      // Fallback: request without audio if audio permissions failed or mic is missing
      if (err.name === 'NotAllowedError' || err.name === 'NotFoundError' || err.name === 'TypeMismatchError') {
        try {
          webcamStream = await navigator.mediaDevices.getUserMedia({ video: constraints.video, audio: false });
          webcamVideo.srcObject = webcamStream;
          
          try {
            await webcamVideo.play();
          } catch (playErr) {
            console.warn("webcamVideo.play() fallback failed:", playErr);
          }
          
          loadingState.style.display = 'none';
          isStreaming = true;
          btnSnapPng.disabled = false;
          btnSnapTxt.disabled = false;
          btnRecord.disabled = false;
          cameraSelect.disabled = false;
          await enumerateDevices();
          lastTime = performance.now();
          frameCount = 0;
          requestAnimationFrame(renderLoop);
          return;
        } catch (retryErr) {
          showErrorState(retryErr);
        }
      } else {
        showErrorState(err);
      }
    }
  }

  function showErrorState(err) {
    loadingState.style.display = 'none';
    cameraPrompt.style.display = 'none';
    cameraError.style.display = 'flex';
    if (err.name === 'NotAllowedError') {
      cameraErrorMessage.textContent = "Camera access denied. Please update browser site permissions and retry.";
    } else if (err.name === 'NotFoundError') {
      cameraErrorMessage.textContent = "No camera or microphone device detected on this system.";
    } else {
      cameraErrorMessage.textContent = `Error: ${err.message || 'Unknown camera stream initialization error'}`;
    }
  }

  // Get and populate video inputs
  async function enumerateDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      videoDevices = devices.filter(device => device.kind === 'videoinput');
      
      cameraSelect.innerHTML = '';
      if (videoDevices.length === 0) {
        cameraSelect.innerHTML = '<option value="">No cameras found</option>';
        return;
      }

      videoDevices.forEach(device => {
        const option = document.createElement('option');
        option.value = device.deviceId;
        option.textContent = device.label || `Camera ${cameraSelect.length + 1}`;
        // Set selected device if it matches current active stream
        const videoTrack = webcamStream.getVideoTracks()[0];
        if (videoTrack && videoTrack.label === device.label) {
          option.selected = true;
        }
        cameraSelect.appendChild(option);
      });
    } catch (e) {
      console.warn("Could not enumerate camera devices:", e);
    }
  }

  // Checkbox/CRT overlays toggles
  function updateCrtEffects() {
    const scanlineDiv = document.querySelector('.scanlines');
    if (scanlineDiv && scanlinesInput) {
      if (scanlinesInput.checked) {
        scanlineDiv.classList.remove('off');
      } else {
        scanlineDiv.classList.add('off');
      }
    }

    if (flickerOverlay && flickerInput) {
      if (flickerInput.checked) {
        flickerOverlay.classList.add('active');
      } else {
        flickerOverlay.classList.remove('active');
      }
    }
  }

  // Render Loop
  function renderLoop() {
    if (!isStreaming) return;

    // Track FPS
    const now = performance.now();
    frameCount++;
    if (now - lastTime >= 1000) {
      fps = Math.round((frameCount * 1000) / (now - lastTime));
      fpsVal.textContent = fps;
      frameCount = 0;
      lastTime = now;
    }

    let videoWidth = webcamVideo.videoWidth;
    let videoHeight = webcamVideo.videoHeight;
    if (!videoWidth || !videoHeight) {
      videoWidth = 640;
      videoHeight = 480;
    }

    // Read UI configuration
    const cols = parseInt(resolutionInput.value);
    // Rows aspect ratio correction
    const rows = Math.floor(cols * (videoHeight / videoWidth) * charAspectRatio);
    
    gridDimensions.textContent = `${cols} x ${rows}`;
    resolutionVal.textContent = cols;

    // Sync matrix drops sizing
    if (matrixDrops.length !== cols) {
      initMatrixDrops(cols, rows);
    }

    // Set offscreen canvas dimensions for downsampling
    offscreenCanvas.width = cols;
    offscreenCanvas.height = rows;

    // Set main canvas display size
    asciiCanvas.width = cols * fontWidth;
    asciiCanvas.height = rows * fontHeight;

    // Draw video frame onto offscreen canvas if video is playing/ready
    if (webcamVideo.readyState >= 2) {
      offscreenCtx.drawImage(webcamVideo, 0, 0, cols, rows);
    } else {
      offscreenCtx.fillStyle = '#000000';
      offscreenCtx.fillRect(0, 0, cols, rows);
    }

    // Get pixel data
    const imgData = offscreenCtx.getImageData(0, 0, cols, rows);
    const data = imgData.data;

    // Get filter states
    const brightness = parseInt(brightnessInput.value);
    const contrast = parseInt(contrastInput.value);
    const invert = invertInput.checked;
    
    // Contrast factor calculation
    // -100 to 100 mapping to contrast factor
    const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));

    // Determine character ramp
    let chars = charRamps[charSetSelect.value];
    if (charSetSelect.value === 'custom') {
      chars = customRampInput.value || ' ';
    }

    // Clear main canvas with retro dark background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, asciiCanvas.width, asciiCanvas.height);

    // Set fonts styling
    ctx.font = `bold ${fontHeight}px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const colorPalette = colorPaletteSelect.value;

    // Matrix Rain speed update
    if (colorPalette === 'matrixRain') {
      for (let c = 0; c < cols; c++) {
        // Randomize speed slightly per column
        matrixDrops[c] += 0.15 + Math.random() * 0.1;
        if (matrixDrops[c] > rows) {
          matrixDrops[c] = Math.random() * -20;
        }
      }
    }

    // Main grid conversion loop
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const pixelIdx = (r * cols + c) * 4;
        let red = data[pixelIdx];
        let green = data[pixelIdx + 1];
        let blue = data[pixelIdx + 2];

        // Apply contrast & brightness
        red = contrastFactor * (red - 128) + 128 + brightness;
        green = contrastFactor * (green - 128) + 128 + brightness;
        blue = contrastFactor * (blue - 128) + 128 + brightness;

        // Clamp to 0-255
        red = Math.max(0, Math.min(255, red));
        green = Math.max(0, Math.min(255, green));
        blue = Math.max(0, Math.min(255, blue));

        // Compute luminance (0.299R + 0.587G + 0.114B)
        let luma = 0.299 * red + 0.587 * green + 0.114 * blue;
        
        if (invert) {
          luma = 255 - luma;
        }

        // Map luminance to character index
        const charIdx = Math.floor((luma / 255) * (chars.length - 1));
        const char = chars[charIdx];

        // Apply Color Palette Fill
        if (colorPalette === 'green') {
          // Opacity scaled by luma
          ctx.fillStyle = `rgba(0, 255, 102, ${0.4 + 0.6 * (luma / 255)})`;
        } else if (colorPalette === 'amber') {
          ctx.fillStyle = `rgba(255, 179, 0, ${0.4 + 0.6 * (luma / 255)})`;
        } else if (colorPalette === 'cyberpunk') {
          // Cyberpunk uses horizontal gradient pink-to-cyan
          const pct = c / cols;
          const pr = Math.round(255 * (1 - pct) + 0 * pct);
          const pg = Math.round(0 * (1 - pct) + 240 * pct);
          const pb = Math.round(127 * (1 - pct) + 255 * pct);
          ctx.fillStyle = `rgba(${pr}, ${pg}, ${pb}, ${0.4 + 0.6 * (luma / 255)})`;
        } else if (colorPalette === 'matrixRain') {
          // Matrix Rain color mapping
          const dropHeadRow = Math.floor(matrixDrops[c]);
          const distance = r - dropHeadRow;
          
          if (distance === 0) {
            // Bright white/cyan glow head
            ctx.fillStyle = `rgba(240, 255, 240, ${0.5 + 0.5 * (luma / 255)})`;
          } else if (distance < 0 && distance > -18) {
            // Trail green
            const opacity = (1 - Math.abs(distance) / 18) * (0.3 + 0.7 * (luma / 255));
            ctx.fillStyle = `rgba(0, 255, 50, ${opacity})`;
          } else {
            // Ambient grid (very faint green)
            ctx.fillStyle = `rgba(0, 100, 20, ${0.05 + 0.1 * (luma / 255)})`;
          }
        } else if (colorPalette === 'rgb') {
          // Full color mode
          ctx.fillStyle = `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`;
        } else {
          // Grayscale
          const gray = Math.round(luma);
          ctx.fillStyle = `rgb(${gray}, ${gray}, ${gray})`;
        }

        // Draw character
        ctx.fillText(char, c * fontWidth, r * fontHeight);
      }
    }

    animationFrameId = requestAnimationFrame(renderLoop);
  }

  // Handle Snapshot as PNG
  function capturePng() {
    if (!isStreaming) return;
    const dataUrl = asciiCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `ascii-vision-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Handle Snapshot as Text file
  function captureText() {
    if (!isStreaming) return;
    
    const videoWidth = webcamVideo.videoWidth || 640;
    const videoHeight = webcamVideo.videoHeight || 480;
    const cols = parseInt(resolutionInput.value);
    const rows = Math.floor(cols * (videoHeight / videoWidth) * charAspectRatio);

    offscreenCanvas.width = cols;
    offscreenCanvas.height = rows;
    offscreenCtx.drawImage(webcamVideo, 0, 0, cols, rows);

    const imgData = offscreenCtx.getImageData(0, 0, cols, rows);
    const data = imgData.data;

    const brightness = parseInt(brightnessInput.value);
    const contrast = parseInt(contrastInput.value);
    const invert = invertInput.checked;
    const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));

    let chars = charRamps[charSetSelect.value];
    if (charSetSelect.value === 'custom') {
      chars = customRampInput.value || ' ';
    }

    let textContent = '';
    for (let r = 0; r < rows; r++) {
      let rowStr = '';
      for (let c = 0; c < cols; c++) {
        const pixelIdx = (r * cols + c) * 4;
        let red = data[pixelIdx];
        let green = data[pixelIdx + 1];
        let blue = data[pixelIdx + 2];

        red = contrastFactor * (red - 128) + 128 + brightness;
        green = contrastFactor * (green - 128) + 128 + brightness;
        blue = contrastFactor * (blue - 128) + 128 + brightness;

        red = Math.max(0, Math.min(255, red));
        green = Math.max(0, Math.min(255, green));
        blue = Math.max(0, Math.min(255, blue));

        let luma = 0.299 * red + 0.587 * green + 0.114 * blue;
        if (invert) {
          luma = 255 - luma;
        }

        const charIdx = Math.floor((luma / 255) * (chars.length - 1));
        rowStr += chars[charIdx];
      }
      textContent += rowStr + '\r\n';
    }

    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `ascii-art-${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Handle Video Recording
  function toggleRecording() {
    if (!isStreaming) return;

    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  function startRecording() {
    recordedChunks = [];
    
    // Capture canvas video stream
    // Using 30 FPS or matching requestAnimationFrame rates
    const videoStream = asciiCanvas.captureStream(30);
    const tracksCombined = new MediaStream();

    // Add canvas video track
    videoStream.getVideoTracks().forEach(track => tracksCombined.addTrack(track));

    // Add webcam microphone audio track if present
    if (webcamStream) {
      webcamStream.getAudioTracks().forEach(track => tracksCombined.addTrack(track));
    }

    // Supported formats
    let options = { mimeType: 'video/webm;codecs=vp9' };
    if (!MediaRecorder.isTypeSupported(options.mimeType)) {
      options = { mimeType: 'video/webm;codecs=vp8' };
      if (!MediaRecorder.isTypeSupported(options.mimeType)) {
        options = { mimeType: 'video/webm' };
      }
    }

    try {
      mediaRecorder = new MediaRecorder(tracksCombined, options);
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = `ascii-rec-${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 100);
      };

      // Start recording
      mediaRecorder.start(250); // Slice size in ms
      isRecording = true;
      recordingStartTime = Date.now();

      // UI Updates
      btnRecord.innerHTML = '<span class="btn-icon">⏹️</span> STOP RECORDING';
      btnRecord.classList.add('recording-active');
      recordingBadge.style.display = 'flex';
      
      recordingInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
        const minutes = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const seconds = String(elapsed % 60).padStart(2, '0');
        recordingTimer.textContent = `${minutes}:${seconds}`;
      }, 1000);

    } catch (e) {
      console.error("Recording start failed:", e);
      alert("Failed to initialize video recording.");
    }
  }

  function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    }
    isRecording = false;
    clearInterval(recordingInterval);
    
    // UI Reset
    btnRecord.innerHTML = '<span class="btn-icon">🔴</span> START RECORDING';
    btnRecord.classList.remove('recording-active');
    recordingBadge.style.display = 'none';
  }

  // Event Listeners
  btnRequestCamera.addEventListener('click', () => initCamera());
  btnRetryCamera.addEventListener('click', () => initCamera());
  
  cameraSelect.addEventListener('change', (e) => {
    if (e.target.value) {
      initCamera(e.target.value);
    }
  });

  // UI control events
  resolutionInput.addEventListener('input', () => {
    resolutionVal.textContent = resolutionInput.value;
  });
  brightnessInput.addEventListener('input', () => {
    const val = brightnessInput.value;
    brightnessVal.textContent = val > 0 ? `+${val}%` : `${val}%`;
  });
  contrastInput.addEventListener('input', () => {
    const val = contrastInput.value;
    contrastVal.textContent = val > 0 ? `+${val}%` : `${val}%`;
  });

  charSetSelect.addEventListener('change', () => {
    if (charSetSelect.value === 'custom') {
      customRampGroup.style.display = 'flex';
    } else {
      customRampGroup.style.display = 'none';
    }
  });

  // Theme palettes selection
  colorPaletteSelect.addEventListener('change', (e) => {
    document.body.className = ''; // reset
    document.body.classList.add(`palette-${e.target.value}`);
  });

  scanlinesInput.addEventListener('change', updateCrtEffects);
  flickerInput.addEventListener('change', updateCrtEffects);

  btnSnapPng.addEventListener('click', capturePng);
  btnSnapTxt.addEventListener('click', captureText);
  btnRecord.addEventListener('click', toggleRecording);

  // Maximize / Fullscreen Toggle
  if (btnToggleMaximize) {
    btnToggleMaximize.addEventListener('click', () => {
      const viewportPanel = document.querySelector('.viewport-panel');
      if (viewportPanel) {
        viewportPanel.classList.toggle('maximized');
        const isMaximized = viewportPanel.classList.contains('maximized');
        document.body.classList.toggle('has-maximized-viewport', isMaximized);
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const viewportPanel = document.querySelector('.viewport-panel');
      if (viewportPanel && viewportPanel.classList.contains('maximized')) {
        viewportPanel.classList.remove('maximized');
        document.body.classList.remove('has-maximized-viewport');
      }
    }
  });

  // Trigger base CRT styles initially
  updateCrtEffects();
})();
