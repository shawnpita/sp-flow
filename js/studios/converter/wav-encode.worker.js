// Dedicated PCM-to-WAV encoder. Runs away from the page's main thread.
self.onmessage = (event) => {
  try {
    const { channels: channelBuffers, sampleRate } = event.data || {};
    const channels = (channelBuffers || []).map((buffer) => new Float32Array(buffer));
    const count = channels[0]?.length || 0;
    const channelCount = channels.length;
    if (!count || !channelCount || channels.some((channel) => channel.length !== count)) {
      throw new Error("Invalid PCM channel data.");
    }
    const bytes = count * channelCount * 2;
    const output = new ArrayBuffer(44 + bytes);
    const view = new DataView(output);
    const tag = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    tag(0, "RIFF");
    view.setUint32(4, 36 + bytes, true);
    tag(8, "WAVE");
    tag(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channelCount, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channelCount * 2, true);
    view.setUint16(32, channelCount * 2, true);
    view.setUint16(34, 16, true);
    tag(36, "data");
    view.setUint32(40, bytes, true);
    let offset = 44;
    for (let frame = 0; frame < count; frame++) {
      for (let channel = 0; channel < channelCount; channel++) {
        const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    self.postMessage({ buffer: output }, [output]);
  } catch (error) {
    self.postMessage({ error: String(error?.message || error) });
  }
};
