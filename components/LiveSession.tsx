import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { ConnectionState, CoachMode } from '../types';
import { createPcmBlob, base64ToUint8Array, decodeAudioData } from '../utils/audio';
import { FrequencyVisualizer } from './FrequencyVisualizer';
import { WaveformVisualizer } from './WaveformVisualizer';

interface LiveSessionProps {
  mode: CoachMode;
}

const SYSTEM_INSTRUCTION_BASE = `You are an expert Vocal Coach named "Aria". 
Your goal is to teach the user how to sing better.
You are encouraging, professional, and have a good ear for pitch.
Keep your responses relatively concise and conversational, suitable for a voice interaction.
Do not use markdown formatting in your speech, just speak naturally.
`;

const INSTRUCTIONS: Record<CoachMode, string> = {
  [CoachMode.WARMUP]: `${SYSTEM_INSTRUCTION_BASE} 
  Focus on vocal warm-ups. Guide the user through Lip Trills, Sirens, and Humming. 
  Ask them to repeat after you. Listen to their audio and give feedback on their steadiness.`,
  
  [CoachMode.PITCH_TRAINING]: `${SYSTEM_INSTRUCTION_BASE} 
  Focus on Pitch Matching. Sing a note (like A4, C4, G3) clearly and ask the user to match it.
  Tell them if they are flat (too low) or sharp (too high). Keep exercises simple.`,
  
  [CoachMode.FREE_STYLE]: `${SYSTEM_INSTRUCTION_BASE} 
  Ask the user what they want to sing. Listen to them sing a phrase, then critique their tone, emotion, and rhythm.
  Offer tips to improve specific lines.`
};

export const LiveSession: React.FC<LiveSessionProps> = ({ mode }) => {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [volume, setVolume] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Audio Context Refs
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  // Logic Refs
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const activeModeRef = useRef<CoachMode>(mode);

  // Update ref when prop changes to be used in session config if we were to reconnect
  useEffect(() => {
    activeModeRef.current = mode;
  }, [mode]);

  const cleanupAudio = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    // Stop all playing sources
    sourcesRef.current.forEach(source => {
      try { source.stop(); } catch(e) {}
    });
    sourcesRef.current.clear();

    if (inputAudioContextRef.current) {
      inputAudioContextRef.current.close();
      inputAudioContextRef.current = null;
    }
    if (outputAudioContextRef.current) {
      outputAudioContextRef.current.close();
      outputAudioContextRef.current = null;
    }
    
    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    sessionPromiseRef.current = null;
  }, []);

  const connectToGemini = async () => {
    try {
      setConnectionState(ConnectionState.CONNECTING);
      setErrorMsg('');

      const apiKey = process.env.API_KEY;
      if (!apiKey) throw new Error("API Key not found");

      const ai = new GoogleGenAI({ apiKey });

      // 1. Setup Audio Contexts
      inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

      // 2. Setup Analysers for Visualization
      inputAnalyserRef.current = inputAudioContextRef.current.createAnalyser();
      inputAnalyserRef.current.fftSize = 256;
      
      outputAnalyserRef.current = outputAudioContextRef.current.createAnalyser();
      outputAnalyserRef.current.fftSize = 256;
      outputAnalyserRef.current.connect(outputAudioContextRef.current.destination);

      // 3. Get Microphone Stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // 4. Initialize Live Session
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } },
          },
          systemInstruction: INSTRUCTIONS[activeModeRef.current],
        },
        callbacks: {
          onopen: () => {
            setConnectionState(ConnectionState.CONNECTED);
            
            if (!inputAudioContextRef.current || !streamRef.current) return;

            // Process Input Audio
            const source = inputAudioContextRef.current.createMediaStreamSource(streamRef.current);
            // Connect to visualizer
            source.connect(inputAnalyserRef.current!); 
            
            // Use ScriptProcessor for raw data access (as per prompt guidelines)
            const scriptProcessor = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);
            
            scriptProcessor.onaudioprocess = (e) => {
              if (connectionState === ConnectionState.DISCONNECTED) return; // Guard
              
              const inputData = e.inputBuffer.getChannelData(0);
              
              // Calculate volume for UI
              let sum = 0;
              for(let i=0; i<inputData.length; i++) sum += inputData[i] * inputData[i];
              setVolume(Math.sqrt(sum / inputData.length));

              const pcmBlob = createPcmBlob(inputData);
              
              sessionPromiseRef.current?.then(session => {
                  session.sendRealtimeInput({ media: pcmBlob });
              }).catch(err => console.error("Send error", err));
            };

            source.connect(scriptProcessor);
            scriptProcessor.connect(inputAudioContextRef.current.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const outputCtx = outputAudioContextRef.current;
            if (!outputCtx) return;

            // Handle Audio
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              try {
                // Determine start time to avoid gaps
                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputCtx.currentTime);
                
                const audioBuffer = await decodeAudioData(
                  base64ToUint8Array(base64Audio),
                  outputCtx,
                  24000,
                  1
                );

                const source = outputCtx.createBufferSource();
                source.buffer = audioBuffer;
                
                // Route through analyser then to speakers
                if (outputAnalyserRef.current) {
                    source.connect(outputAnalyserRef.current);
                } else {
                    source.connect(outputCtx.destination);
                }

                source.addEventListener('ended', () => {
                  sourcesRef.current.delete(source);
                });

                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                sourcesRef.current.add(source);
              } catch (err) {
                console.error("Audio decoding error", err);
              }
            }

            // Handle Interruption
            if (message.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => s.stop());
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
            }
          },
          onclose: () => {
            setConnectionState(ConnectionState.DISCONNECTED);
          },
          onerror: (err) => {
            console.error(err);
            setConnectionState(ConnectionState.ERROR);
            setErrorMsg("Connection error occurred. Please try again.");
          }
        }
      });
      
      sessionPromiseRef.current = sessionPromise;

    } catch (err: any) {
      console.error(err);
      setConnectionState(ConnectionState.ERROR);
      setErrorMsg(err.message || "Failed to access microphone or connect.");
      cleanupAudio();
    }
  };

  const handleDisconnect = () => {
    // There is no explicit .close() on the session object returned by promise, 
    // but stopping the audio context and stream effectively kills the interaction locally
    // The prompt mentions `session.close()` but the types often don't expose it directly on the promise result easily 
    // without `await`. We will rely on cleaning up the context which triggers close events usually.
    // However, best practice based on prompt:
    sessionPromiseRef.current?.then(session => {
        // @ts-ignore - Close might strictly exist on the internal client
        if (session.close) session.close();
    });
    
    cleanupAudio();
    setConnectionState(ConnectionState.DISCONNECTED);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => cleanupAudio();
  }, [cleanupAudio]);

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Visualizers Area */}
      <div className="flex-1 grid grid-rows-2 gap-4 min-h-0">
        <div className="relative bg-slate-900 rounded-xl overflow-hidden border border-slate-800">
           <div className="absolute top-2 left-2 z-10 bg-black/50 px-2 py-1 rounded text-xs text-indigo-300 font-mono">
             INPUT (YOU)
           </div>
           <FrequencyVisualizer 
             analyser={inputAnalyserRef.current} 
             isActive={connectionState === ConnectionState.CONNECTED} 
           />
        </div>
        <div className="relative bg-slate-900 rounded-xl overflow-hidden border border-slate-800">
           <div className="absolute top-2 left-2 z-10 bg-black/50 px-2 py-1 rounded text-xs text-rose-300 font-mono">
             OUTPUT (COACH ARIA)
           </div>
           <WaveformVisualizer 
             analyser={outputAnalyserRef.current} 
             isActive={connectionState === ConnectionState.CONNECTED} 
           />
        </div>
      </div>

      {/* Control Area */}
      <div className="flex flex-col items-center justify-center p-4 bg-slate-900/50 rounded-2xl border border-slate-800">
        {errorMsg && (
          <div className="mb-4 text-rose-400 text-sm bg-rose-950/30 px-4 py-2 rounded-lg border border-rose-900">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center gap-6">
          {connectionState === ConnectionState.DISCONNECTED || connectionState === ConnectionState.ERROR ? (
            <button
              onClick={connectToGemini}
              className="group relative flex items-center justify-center w-20 h-20 rounded-full bg-indigo-600 hover:bg-indigo-500 transition-all shadow-lg shadow-indigo-900/50"
            >
               <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 text-white group-hover:scale-110 transition-transform">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
              </svg>
              <span className="absolute -bottom-8 text-sm font-semibold text-indigo-300">START</span>
            </button>
          ) : connectionState === ConnectionState.CONNECTING ? (
            <div className="flex flex-col items-center">
              <div className="w-20 h-20 rounded-full border-4 border-slate-700 border-t-indigo-500 animate-spin mb-2"></div>
              <span className="text-sm text-slate-400 animate-pulse">Connecting...</span>
            </div>
          ) : (
            <button
              onClick={handleDisconnect}
              className="group relative flex items-center justify-center w-20 h-20 rounded-full bg-rose-600 hover:bg-rose-500 transition-all shadow-lg shadow-rose-900/50 animate-pulse-slow"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z" />
              </svg>
              <span className="absolute -bottom-8 text-sm font-semibold text-rose-300">STOP</span>
            </button>
          )}
        </div>
        
        {connectionState === ConnectionState.CONNECTED && (
             <p className="mt-8 text-slate-400 text-sm text-center max-w-md">
                Listening... Speak or sing to Aria. <br/>
                <span className="text-xs text-slate-600">Tip: Headphones recommended to prevent echo.</span>
             </p>
        )}
      </div>
    </div>
  );
};