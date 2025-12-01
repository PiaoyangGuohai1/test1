export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR',
}

export interface AudioVisualizerProps {
  analyser: AnalyserNode | null;
  isActive: boolean;
}

export enum CoachMode {
  WARMUP = 'WARMUP',
  PITCH_TRAINING = 'PITCH_TRAINING',
  FREE_STYLE = 'FREE_STYLE',
}