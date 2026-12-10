import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

export interface SttProvider {
  readonly name: string;
  /** 16 kHz mono float PCM -> text. */
  transcribe(audio: Float32Array): Promise<string>;
}

// Models are downloaded once into this project's .cache folder.
env.cacheDir = new URL("../../.cache/models/", import.meta.url).pathname;

/** Local speech-to-text (Moonshine, built for live transcription). No network after the first download. */
export class MoonshineStt implements SttProvider {
  readonly name: string;
  private asr?: Promise<AutomaticSpeechRecognitionPipeline>;

  constructor(private readonly model = "onnx-community/moonshine-base-ONNX") {
    this.name = `local:${model}`;
  }

  warm(): Promise<unknown> {
    this.asr ??= pipeline("automatic-speech-recognition", this.model, { dtype: "q8" }) as Promise<AutomaticSpeechRecognitionPipeline>;
    return this.asr;
  }

  async transcribe(audio: Float32Array): Promise<string> {
    await this.warm();
    const out = await (await this.asr!)(audio);
    return (Array.isArray(out) ? out[0]?.text : out.text)?.trim() ?? "";
  }
}
