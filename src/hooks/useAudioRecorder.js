import { useEffect, useRef, useState } from 'react';

/**
 * Microphone recorder shared by the capture bar, the workstation and the Vault.
 *
 * @param {object}   opts
 * @param {(dataUrl: string, durationSec: number) => void} opts.onRecorded  called when a recording finishes (not on cancel)
 * @param {(err: Error) => void} [opts.onError]   microphone unavailable / permission denied
 * @param {React.RefObject<HTMLCanvasElement>} [opts.canvasRef]  if given, draws a live level meter into it
 * @returns {{ isRecording: boolean, seconds: number, start: () => Promise<void>, stop: () => void, cancel: () => void }}
 */
export function useAudioRecorder({ onRecorded, onError, canvasRef } = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const discardRef = useRef(false);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  // Always call the latest callbacks (avoids stale closures from the render that started recording)
  const callbacksRef = useRef({ onRecorded, onError });
  callbacksRef.current = { onRecorded, onError };

  const stopVisualizer = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const releaseResources = () => {
    clearInterval(timerRef.current);
    timerRef.current = null;
    stopVisualizer();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  const startVisualizer = (stream) => {
    if (!canvasRef) return;
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtxRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      audioCtx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const draw = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!ctx) return;
        rafRef.current = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(data);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const barWidth = (canvas.width / 16) - 2;
        let x = 1;
        for (let i = 0; i < 16; i++) {
          const barHeight = Math.max(3, ((data[i * 2] || 0) / 255) * canvas.height);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, barWidth, barHeight, 2);
          ctx.fill();
          x += barWidth + 3;
        }
      };
      draw();
    } catch (err) {
      console.error('Audio visualizer failed', err);
    }
  };

  const start = async () => {
    if (recorderRef.current) return;
    try {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        throw Object.assign(new Error('The microphone needs a secure (https) page.'), { name: 'InsecureContextError' });
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw Object.assign(new Error('Audio recording is not supported in this browser.'), { name: 'UnsupportedError' });
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream; // released in catch if MediaRecorder fails
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const duration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        recorderRef.current = null;
        releaseResources();
        if (discardRef.current) return;

        const reader = new FileReader();
        reader.onloadend = () => callbacksRef.current.onRecorded?.(reader.result, duration);
        reader.readAsDataURL(blob);
      };

      recorder.start();
      startedAtRef.current = Date.now();
      setSeconds(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
      startVisualizer(stream);
    } catch (err) {
      recorderRef.current = null;
      releaseResources();
      console.error('Microphone access error:', err);
      callbacksRef.current.onError?.(err);
    }
  };

  const finish = (discard) => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    discardRef.current = discard;
    setIsRecording(false);
    clearInterval(timerRef.current);
    if (recorder.state !== 'inactive') recorder.stop();
  };

  const stop = () => finish(false);
  const cancel = () => finish(true);

  // Release the microphone if the component unmounts mid-recording
  useEffect(() => () => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    releaseResources();
  }, []);

  return { isRecording, seconds, start, stop, cancel };
}
