// A stand-in for OBS's WebSocket server (obs-websocket 5), enough for Vea:
// Hello/Identify with password, scene list, scene switching, stream start/stop.
// No dependencies: a minimal RFC 6455 server over Node's http upgrade.
import crypto from 'crypto';
import http from 'http';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function startFakeObs({ port = 0, password = '', scenes = ['Cámara'] } = {}) {
  const state = { scenes: [...scenes], scene: scenes[0], streaming: false, startedAt: 0, log: [] };
  const clients = new Set();
  const server = http.createServer((_req, res) => res.writeHead(426).end());

  const send = (sock, obj) => {
    const data = Buffer.from(JSON.stringify(obj));
    let head;
    if (data.length < 126) head = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) {
      head = Buffer.alloc(4);
      head[0] = 0x81;
      head[1] = 126;
      head.writeUInt16BE(data.length, 2);
    } else {
      head = Buffer.alloc(10);
      head[0] = 0x81;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(data.length), 2);
    }
    sock.write(Buffer.concat([head, data]));
  };
  const close = (sock, code) => {
    const body = Buffer.alloc(2);
    body.writeUInt16BE(code, 0);
    sock.end(Buffer.concat([Buffer.from([0x88, 2]), body]));
  };
  const broadcast = (eventType, eventData) => {
    for (const c of clients) if (c.identified) send(c.sock, { op: 5, d: { eventType, eventIntent: 0, eventData } });
  };

  const reply = (c, d, responseData = {}, ok = true, comment) =>
    send(c.sock, {
      op: 7,
      d: {
        requestType: d.requestType,
        requestId: d.requestId,
        requestStatus: { result: ok, code: ok ? 100 : 600, comment },
        responseData,
      },
    });

  const onRequest = (c, d) => {
    state.log.push(d.requestType + (d.requestData?.sceneName ? `:${d.requestData.sceneName}` : ''));
    switch (d.requestType) {
      case 'GetSceneList':
        return reply(c, d, {
          currentProgramSceneName: state.scene,
          // OBS lists scenes bottom-up, with the top one at the highest index.
          scenes: state.scenes.map((sceneName, i) => ({ sceneName, sceneIndex: state.scenes.length - 1 - i })).reverse(),
        });
      case 'SetCurrentProgramScene':
        if (!state.scenes.includes(d.requestData?.sceneName)) return reply(c, d, {}, false, 'No source was found');
        state.scene = d.requestData.sceneName;
        reply(c, d);
        return broadcast('CurrentProgramSceneChanged', { sceneName: state.scene });
      case 'GetStreamStatus':
        return reply(c, d, {
          outputActive: state.streaming,
          outputReconnecting: false,
          outputDuration: state.streaming ? Date.now() - state.startedAt : 0,
        });
      case 'StartStream':
        if (state.streaming) return reply(c, d, {}, false, 'already active');
        reply(c, d);
        broadcast('StreamStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTING' });
        setTimeout(() => {
          state.streaming = true;
          state.startedAt = Date.now();
          broadcast('StreamStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' });
        }, 600);
        return;
      case 'StopStream':
        if (!state.streaming) return reply(c, d, {}, false, 'not active');
        reply(c, d);
        broadcast('StreamStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPING' });
        setTimeout(() => {
          state.streaming = false;
          broadcast('StreamStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' });
        }, 600);
        return;
      default:
        return reply(c, d, {}, false, 'unknown request');
    }
  };

  server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
    sock.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const salt = crypto.randomBytes(8).toString('base64');
    const challenge = crypto.randomBytes(8).toString('base64');
    const c = { sock, identified: false };
    clients.add(c);
    sock.on('close', () => clients.delete(c));
    sock.on('error', () => clients.delete(c));
    send(sock, {
      op: 0,
      d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, ...(password ? { authentication: { challenge, salt } } : {}) },
    });

    let buf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          off = 10;
        }
        const masked = buf[1] & 0x80;
        const mask = masked ? buf.subarray(off, off + 4) : null;
        if (masked) off += 4;
        if (buf.length < off + len) return;
        const payload = Buffer.from(buf.subarray(off, off + len));
        if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
        buf = buf.subarray(off + len);
        if (opcode === 0x8) return sock.end();
        if (opcode === 0x9) continue;
        if (opcode !== 0x1) continue;
        const msg = JSON.parse(payload.toString());
        if (msg.op === 1) {
          if (password) {
            const secret = crypto.createHash('sha256').update(password + salt).digest('base64');
            const want = crypto.createHash('sha256').update(secret + challenge).digest('base64');
            if (msg.d.authentication !== want) return close(sock, 4009);
          }
          c.identified = true;
          send(sock, { op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (msg.op === 6 && c.identified) onRequest(c, msg.d);
      }
    });
  });

  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () =>
      resolve({
        port: server.address().port,
        state,
        stop: () => {
          for (const c of clients) c.sock.destroy();
          server.close();
        },
      }),
    ),
  );
}
