declare module 'zzfx' {
  /** The 21 positional ZzFX synth parameters; holes fall back to the defaults. */
  export type ZzfxParams = (number | undefined)[];

  export function zzfx(...parameters: ZzfxParams): AudioBufferSourceNode;

  export const ZZFX: {
    volume: number;
    sampleRate: number;
    audioContext: AudioContext;
    play(...parameters: ZzfxParams): AudioBufferSourceNode;
    playSamples(
      sampleChannels: Float32Array[],
      volumeScale?: number,
      rate?: number,
      pan?: number,
      loop?: boolean,
    ): AudioBufferSourceNode;
    buildSamples(...parameters: ZzfxParams): Float32Array;
    getNote(semitoneOffset?: number, rootNoteFrequency?: number): number;
  };

  export class ZZFXSound {
    constructor(zzfxSound?: ZzfxParams);
    zzfxSound: ZzfxParams;
    randomness: number;
    samples: Float32Array;
    source?: AudioBufferSourceNode;
    play(
      volume?: number,
      pitch?: number,
      randomnessScale?: number,
      pan?: number,
      loop?: boolean,
    ): AudioBufferSourceNode | undefined;
  }
}
