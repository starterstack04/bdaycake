document.addEventListener("DOMContentLoaded", () => {
  const cake = document.querySelector(".cake");
  const blowBtn = document.getElementById('blowBtn');

  let audioContext, analyser, mic, rafId;
  let baselineRMS = 0, baselineHF = 0, calibrated = false, started = false;
  let overlay = null;
  let candles = []; // Array to track all candles

  function computeRMS(uint8) {
    let sumSq = 0;
    for (let i = 0; i < uint8.length; i++) {
      const v = (uint8[i] - 128) / 128;
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / uint8.length) * 100; 
  }

  function computeHighFreqAvg(freqData) {
    const start = Math.floor(freqData.length * 0.35);
    const end   = Math.floor(freqData.length * 0.9);
    let sum = 0, n = 0;
    for (let i = start; i < end; i++) { sum += freqData[i]; n++; }
    return n ? sum / n : 0;
  }

  function createGestureGate() {
    overlay = document.createElement("div");
    overlay.className = "gesture-gate";
    const start = async () => {
      if (started) return;
      started = true;
      await initMic(true);    
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      overlay = null;
    };
    overlay.addEventListener("touchend", start, { passive: true });
    overlay.addEventListener("click", start);
    document.body.appendChild(overlay);
  }

  function startAnalyser(stream) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.2;

    mic = audioContext.createMediaStreamSource(stream);
    mic.connect(analyser);

    calibrate().then(loopDetect);
  }

  function calibrate() {
    calibrated = false;
    const rmsBuf = [], hfBuf = [];
    const td = new Uint8Array(analyser.fftSize);
    const fd = new Uint8Array(analyser.frequencyBinCount);

    return new Promise(resolve => {
      const t0 = performance.now();
      function step() {
        analyser.getByteTimeDomainData(td);
        analyser.getByteFrequencyData(fd);
        rmsBuf.push(computeRMS(td));
        hfBuf.push(computeHighFreqAvg(fd));

        if (performance.now() - t0 < 1200) {
          requestAnimationFrame(step);
        } else {
          rmsBuf.sort((a,b)=>a-b); hfBuf.sort((a,b)=>a-b);
          baselineRMS = rmsBuf[Math.floor(rmsBuf.length/2)] || 0;
          baselineHF  = hfBuf[Math.floor(hfBuf.length/2)] || 0;
          calibrated = true;
          resolve();
        }
      }
      step();
    });
  }

  function isBlowing() {
    const td = new Uint8Array(analyser.fftSize);
    const fd = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(td);
    analyser.getByteFrequencyData(fd);

    const rms = computeRMS(td);
    const hf  = computeHighFreqAvg(fd);

    const rmsThresh = Math.max(baselineRMS + 5, 10);
    const hfThresh  = Math.max(baselineHF  + 6, 14);
    const hissStrong = hf > (baselineHF + 18);     
    const combined   = (hf > hfThresh) && (rms > rmsThresh || rms > baselineRMS + 12);

    return hissStrong || combined;
  }

  function loopDetect() {
    cancelAnimationFrame(rafId);
    const tick = () => {
      if (calibrated) {
        if (isBlowing()) {
          // Blow all flames
          candles.forEach(c => c.querySelector('.flame').remove());
          createConfetti();
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  // Confetti function
  function createConfetti() {
    let container = document.getElementById('confetti-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'confetti-container';
      container.style.position = 'fixed';
      container.style.top = '0';
      container.style.left = '0';
      container.style.width = '100%';
      container.style.height = '100%';
      container.style.pointerEvents = 'none';
      container.style.overflow = 'hidden';
      document.body.appendChild(container);
    }

    for (let i = 0; i < 100; i++) {
        const confetti = document.createElement('div');
        confetti.className = 'confetti-piece';
        confetti.style.position = 'absolute';
        confetti.style.width = '8px';
        confetti.style.height = '8px';
        confetti.style.left = Math.random() * window.innerWidth + 'px';
        confetti.style.backgroundColor = `hsl(${Math.random()*360}, 100%, 70%)`;
        confetti.style.animation = `fall ${2 + Math.random()*2}s linear`;
        container.appendChild(confetti);
        setTimeout(() => confetti.remove(), 4000);
    }
  }

  // Candle placement
  cake.addEventListener('click', (e) => {
    const rect = cake.getBoundingClientRect();
    const x = e.clientX - rect.left - 2; // center candle
    const y = e.clientY - rect.top - 35;

    const candle = document.createElement('div');
    candle.className = 'candle';
    const flame = document.createElement('div');
    flame.className = 'flame';
    candle.appendChild(flame);
    candle.style.left = `${x}px`;
    candle.style.top = `${y}px`;
    cake.appendChild(candle);
    candles.push(candle);
  });

  async function initMic(fromGesture = false) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1
        }
      });

      if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioContext.state === "suspended") {
        try { await audioContext.resume(); } catch (_) {}
      }

      startAnalyser(stream);
    } catch (err) {
      if (!fromGesture) {
        createGestureGate(); 
      }
    }
  }

  // Blow Now button
  blowBtn.addEventListener('click', async () => {
      if (audioContext && audioContext.state === "suspended") {
          try { await audioContext.resume(); } catch (_) {}
      }
      if (!overlay) {
          initMic(true); // activate mic on click
      }
  });

  const tryResume = async () => {
    if (audioContext && audioContext.state === "suspended") {
      try { await audioContext.resume(); } catch (_) {}
    }
  };
  document.body.addEventListener("touchend", tryResume, { passive: true });
  document.body.addEventListener("click", tryResume);
});