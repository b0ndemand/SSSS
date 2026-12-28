// Minimal MQTT 3.1.1 client over secure WebSockets, used to pass buzzer
// messages between the game screen and the phones through a public broker.
const SSSS_RELAY = (() => {
  const BROKERS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt"
  ];
  const TOPIC_ROOT = "sssslardi-buzz/v1";
  const KEEP_ALIVE = 30;
  const MAX_PAYLOAD = 65536;
  const SOUND_MAX_BYTES = 32768;
  const SOUND_MAX_DURATION_MS = 2000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function randomId(length = 12) {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    return Array.from(crypto.getRandomValues(new Uint32Array(length)), value => chars[value % chars.length]).join("");
  }

  function utf8Field(text) {
    const bytes = encoder.encode(text);
    return [bytes.length >> 8, bytes.length & 255, ...bytes];
  }

  function packet(header, body) {
    const length = [];
    let remaining = body.length;
    do {
      let byte = remaining % 128;
      remaining = Math.floor(remaining / 128);
      if (remaining > 0) byte |= 128;
      length.push(byte);
    } while (remaining > 0);
    return new Uint8Array([header, ...length, ...body]);
  }

  class RelayClient {
    constructor(url, { onMessage, onStatus } = {}) {
      this.url = url;
      this.onMessage = onMessage || (() => {});
      this.onStatus = onStatus || (() => {});
      this.topics = new Set();
      this.up = false;
      this.closed = false;
      this.socket = null;
      this.buffer = new Uint8Array(0);
      this.packetId = 1;
      this.pingTimerId = null;
      this.retryTimerId = null;
      this.failures = 0;
      this.connect();
    }

    connect() {
      if (this.closed) return;
      clearTimeout(this.retryTimerId);
      let socket;
      try {
        socket = new WebSocket(this.url, "mqtt");
      } catch (_) {
        this.scheduleRetry();
        return;
      }
      socket.binaryType = "arraybuffer";
      this.socket = socket;
      this.buffer = new Uint8Array(0);
      const openTimeout = setTimeout(() => socket.close(), 8000);
      socket.addEventListener("open", () => {
        const body = [...utf8Field("MQTT"), 4, 2, 0, KEEP_ALIVE, ...utf8Field(`ssss-${randomId(10)}`)];
        socket.send(packet(0x10, body));
      });
      socket.addEventListener("message", event => {
        if (this.socket !== socket) return;
        clearTimeout(openTimeout);
        this.receive(new Uint8Array(event.data));
      });
      socket.addEventListener("close", () => {
        clearTimeout(openTimeout);
        if (this.socket !== socket) return;
        this.socket = null;
        clearInterval(this.pingTimerId);
        const wasUp = this.up;
        this.up = false;
        if (wasUp) this.onStatus(false);
        this.scheduleRetry();
      });
      socket.addEventListener("error", () => socket.close());
    }

    scheduleRetry() {
      if (this.closed) return;
      this.failures += 1;
      this.retryTimerId = setTimeout(() => this.connect(), Math.min(10000, 1000 * this.failures));
    }

    receive(chunk) {
      const merged = new Uint8Array(this.buffer.length + chunk.length);
      merged.set(this.buffer);
      merged.set(chunk, this.buffer.length);
      let offset = 0;
      while (offset < merged.length) {
        let multiplier = 1;
        let length = 0;
        let index = offset + 1;
        let byte;
        do {
          if (index >= merged.length) {
            this.buffer = merged.slice(offset);
            return;
          }
          byte = merged[index++];
          length += (byte & 127) * multiplier;
          multiplier *= 128;
        } while (byte & 128);
        if (index + length > merged.length) break;
        this.handlePacket(merged[offset], merged.subarray(index, index + length));
        offset = index + length;
      }
      this.buffer = merged.slice(offset);
    }

    handlePacket(header, body) {
      const type = header >> 4;
      if (type === 2) {
        if (body[1] !== 0) {
          this.socket?.close();
          return;
        }
        this.up = true;
        this.failures = 0;
        this.topics.forEach(topic => this.sendSubscribe(topic));
        clearInterval(this.pingTimerId);
        this.pingTimerId = setInterval(() => this.send(new Uint8Array([0xc0, 0])), (KEEP_ALIVE - 10) * 1000);
        this.onStatus(true);
      } else if (type === 3) {
        const topicLength = (body[0] << 8) | body[1];
        const topic = decoder.decode(body.subarray(2, 2 + topicLength));
        let start = 2 + topicLength;
        if ((header >> 1) & 3) start += 2;
        const payload = body.subarray(start);
        if (payload.length > MAX_PAYLOAD) return;
        let data;
        try {
          data = JSON.parse(decoder.decode(payload));
        } catch (_) {
          return;
        }
        if (data && typeof data === "object") this.onMessage(topic, data);
      }
    }

    send(bytes) {
      if (this.socket?.readyState !== WebSocket.OPEN) return false;
      try {
        this.socket.send(bytes);
        return true;
      } catch (_) {
        return false;
      }
    }

    sendSubscribe(topic) {
      this.packetId = (this.packetId % 65535) + 1;
      this.send(packet(0x82, [this.packetId >> 8, this.packetId & 255, ...utf8Field(topic), 0]));
    }

    subscribe(topic) {
      if (this.topics.has(topic)) return;
      this.topics.add(topic);
      if (this.up) this.sendSubscribe(topic);
    }

    publish(topic, data) {
      if (!this.up) return false;
      return this.send(packet(0x30, [...utf8Field(topic), ...encoder.encode(JSON.stringify(data))]));
    }

    close() {
      this.closed = true;
      clearTimeout(this.retryTimerId);
      clearInterval(this.pingTimerId);
      const socket = this.socket;
      this.socket = null;
      const wasUp = this.up;
      this.up = false;
      if (socket) {
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(new Uint8Array([0xe0, 0]));
          } catch (_) {}
        }
        socket.close();
      }
      if (wasUp) this.onStatus(false);
    }
  }

  return {
    BROKERS,
    TOPIC_ROOT,
    RelayClient,
    randomId,
    SOUND_MAX_BYTES,
    SOUND_MAX_DURATION_MS,
    hostTopic: code => `${TOPIC_ROOT}/${code}/h`,
    allTopic: code => `${TOPIC_ROOT}/${code}/all`,
    phoneTopic: (code, phone) => `${TOPIC_ROOT}/${code}/p/${phone}`
  };
})();
