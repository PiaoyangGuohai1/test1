import React, { useEffect, useRef } from 'react';
import { AudioVisualizerProps } from '../types';

export const WaveformVisualizer: React.FC<AudioVisualizerProps> = ({ analyser, isActive }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const bufferLength = analyser ? analyser.fftSize : 2048;
    const dataArray = analyser ? new Uint8Array(bufferLength) : new Uint8Array(bufferLength);

    const draw = () => {
      requestRef.current = requestAnimationFrame(draw);

      if (analyser) {
        analyser.getByteTimeDomainData(dataArray);
      } else {
        // Fill with silence (128)
        dataArray.fill(128);
      }

      ctx.fillStyle = 'rgb(15, 23, 42)'; // Background
      ctx.fillRect(0, 0, rect.width, rect.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = isActive ? '#38bdf8' : '#64748b'; // Sky blue if active, Slate if idle

      ctx.beginPath();

      const sliceWidth = rect.width * 1.0 / bufferLength;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = v * rect.height / 2;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }

        x += sliceWidth;
      }

      ctx.lineTo(canvas.width, rect.height / 2);
      ctx.stroke();
    };

    draw();

    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, [analyser, isActive]);

  return (
    <canvas 
      ref={canvasRef} 
      className="w-full h-full rounded-xl bg-slate-900 shadow-inner border border-slate-800"
    />
  );
};