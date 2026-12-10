import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import type { Embedder } from "./match.js";
// Importing stt sets the model cache folder, so every model lands in one place.
import "../live/stt.js";

/** bge-small, a small local embedding model for matching questions to answer cards. */
export class BgeEmbedder implements Embedder {
  private extractor?: Promise<FeatureExtractionPipeline>;
  constructor(private readonly model = "Xenova/bge-small-en-v1.5") {}

  private get pipe() {
    this.extractor ??= pipeline("feature-extraction", this.model, { dtype: "fp32" }) as Promise<FeatureExtractionPipeline>;
    return this.extractor;
  }

  private async run(texts: string[]): Promise<Float32Array[]> {
    const p = await this.pipe;
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 32) {
      const batch = texts.slice(i, i + 32);
      const r = await p(batch, { pooling: "cls", normalize: true });
      const data = r.data as Float32Array;
      const dim = data.length / batch.length;
      for (let j = 0; j < batch.length; j++) out.push(Float32Array.from(data.subarray(j * dim, (j + 1) * dim)));
    }
    return out;
  }

  embedDocuments(texts: string[]) {
    return this.run(texts);
  }

  async embedQuery(text: string) {
    // bge's recommended prefix for queries against passages.
    return (await this.run([`Represent this sentence for searching relevant passages: ${text}`]))[0]!;
  }
}
