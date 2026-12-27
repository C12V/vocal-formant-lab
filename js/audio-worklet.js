class PcmRingProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.frameSize = opts.frameSize || 2048;
    this.hopSize = opts.hopSize || 512;
    this.buffer = new Float32Array(this.frameSize);
    this.writeCount = 0;
    this.sinceEmit = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    const buf = this.buffer;
    const len = this.frameSize;

    for (let i = 0; i < ch.length; i += 1) {
      if (this.writeCount < len) {
        buf[this.writeCount] = ch[i];
        this.writeCount += 1;
      } else {
        buf.copyWithin(0, 1);
        buf[len - 1] = ch[i];
      }
      this.sinceEmit += 1;
      if (this.writeCount >= len && this.sinceEmit >= this.hopSize) {
        this.sinceEmit = 0;
        const copy = new Float32Array(buf);
        this.port.postMessage(copy, [copy.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('pcm-ring-processor', PcmRingProcessor);
