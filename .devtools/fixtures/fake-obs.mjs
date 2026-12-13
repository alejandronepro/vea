// A stand-in for OBS's WebSocket server (obs-websocket 5), enough for Vea:
// Hello/Identify with password, scene list, scene switching, stream start/stop.
// No dependencies: a minimal RFC 6455 server over Node's http upgrade.
import crypto from 'crypto';
import http from 'http';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function startFakeObs({
  port = 0,
  password = '',
  scenes = ['Cámara'],
  audio = ['Mic/Aux', 'Audio del escritorio'],
  service = { type: 'rtmp_common', settings: { service: 'YouTube - RTMPS', server: 'auto', key: 'old-key-7f2a' } },
} = {}) {
  let nextItem = 1;
  const state = {
    scenes: [...scenes],
    scene: scenes[0],
    streaming: false,
    startedAt: 0,
    log: [],
    // Each scene starts with a camera, so adding the lower thirds has something to sit on.
    items: Object.fromEntries(scenes.map((s) => [s, [{ sceneItemId: nextItem++, sourceName: 'Cámara principal' }]])),
    inputs: { 'Cámara principal': { kind: 'dshow_input', settings: {} } },
    transforms: {},
    service: structuredClone(service),
    // A name, or { name, kind } with OBS's input kind; without one it is guessed from the name.
    audio: audio.map((a) => {
      const name = typeof a === 'string' ? a : a.name;
      const kind =
        (typeof a === 'string' ? null : a.kind) ??
        (/mic|aux/i.test(name) ? 'wasapi_input_capture' : /escritorio|desktop/i.test(name) ? 'wasapi_output_capture' :
          /camera|cámara/i.test(name) ? 'dshow_input' : /rótulos|browser/i.test(name) ? 'browser_source' : 'ffmpeg_source');
      return { name, kind, muted: false, monitor: 'OBS_MONITORING_TYPE_NONE', volumeDb: 0 };
    }),
    bytes: 0,
    cpu: 12.4,
  };
  const clients = new Set();
  /** The stream-only video reaching its end. */
  state.endMedia = () => {
    if (!state.media) return;
    state.media.state = 'OBS_MEDIA_STATE_ENDED';
    broadcast('MediaInputPlaybackEnded', { inputName: state.media.name });
  };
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
    const r = d.requestData ?? {};
    switch (d.requestType) {
      case 'GetStreamServiceSettings':
        return reply(c, d, { streamServiceType: state.service.type, streamServiceSettings: state.service.settings });
      case 'SetStreamServiceSettings':
        state.service = { type: r.streamServiceType, settings: r.streamServiceSettings };
        return reply(c, d);
      case 'GetSceneItemList':
        if (!state.items[r.sceneName]) return reply(c, d, {}, false, 'No source was found');
        return reply(c, d, {
          sceneItems: state.items[r.sceneName].map((i, n) => ({ ...i, sceneItemIndex: n, inputKind: state.inputs[i.sourceName]?.kind })),
        });
      case 'GetInputSettings':
        if (!state.inputs[r.inputName]) return reply(c, d, {}, false, 'No source was found');
        return reply(c, d, { inputKind: state.inputs[r.inputName].kind, inputSettings: state.inputs[r.inputName].settings });
      case 'SetInputSettings':
        if (!state.inputs[r.inputName]) return reply(c, d, {}, false, 'No source was found');
        Object.assign(state.inputs[r.inputName].settings, r.inputSettings);
        return reply(c, d);
      case 'CreateInput': {
        if (state.inputs[r.inputName]) return reply(c, d, {}, false, 'already exists');
        state.inputs[r.inputName] = { kind: r.inputKind, settings: { ...r.inputSettings } };
        const item = { sceneItemId: nextItem++, sourceName: r.inputName };
        state.items[r.sceneName].push(item);
        return reply(c, d, { inputUuid: 'x', sceneItemId: item.sceneItemId });
      }
      case 'CreateSceneItem': {
        if (!state.inputs[r.sourceName]) return reply(c, d, {}, false, 'No source was found');
        const item = { sceneItemId: nextItem++, sourceName: r.sourceName };
        state.items[r.sceneName].push(item);
        return reply(c, d, { sceneItemId: item.sceneItemId });
      }
      case 'RemoveSceneItem':
        state.items[r.sceneName] = state.items[r.sceneName].filter((i) => i.sceneItemId !== r.sceneItemId);
        return reply(c, d);
      case 'RemoveInput':
        delete state.inputs[r.inputName];
        for (const s of Object.keys(state.items)) state.items[s] = state.items[s].filter((i) => i.sourceName !== r.inputName);
        return reply(c, d);
      case 'SetSceneItemTransform':
        state.transforms[r.sceneItemId] = r.sceneItemTransform;
        return reply(c, d);
      case 'GetVideoSettings':
        return reply(c, d, { baseWidth: 1920, baseHeight: 1080, outputWidth: 1280, outputHeight: 720 });
      case 'GetInputMute': {
        const a = state.audio.find((x) => x.name === r.inputName);
        if (!a) return reply(c, d, {}, false, 'No source was found');
        return reply(c, d, { inputMuted: a.muted });
      }
      case 'SetInputMute': {
        const a = state.audio.find((x) => x.name === r.inputName);
        if (!a) return reply(c, d, {}, false, 'No source was found');
        a.muted = !!r.inputMuted;
        reply(c, d);
        return broadcast('InputMuteStateChanged', { inputName: a.name, inputMuted: a.muted });
      }
      case 'GetInputList':
        return reply(c, d, {
          inputs: [
            ...Object.entries(state.inputs).map(([inputName, i]) => ({ inputName, inputKind: i.kind })),
            ...state.audio.filter((a) => !state.inputs[a.name]).map((a) => ({ inputName: a.name, inputKind: a.kind })),
          ],
        });
      case 'GetInputAudioMonitorType': {
        // A source with sound (state.audio), or one Vea made (state.inputs).
        const a = state.audio.find((x) => x.name === r.inputName) ?? state.inputs[r.inputName];
        if (!a) return reply(c, d, {}, false, 'No source was found');
        return reply(c, d, { monitorType: a.monitor ?? 'OBS_MONITORING_TYPE_NONE' });
      }
      case 'SetInputAudioMonitorType': {
        const a = state.audio.find((x) => x.name === r.inputName);
        const made = state.inputs[r.inputName];
        if (!a && !made) return reply(c, d, {}, false, 'No source was found');
        if (a) a.monitor = r.monitorType;
        if (made) made.monitor = r.monitorType;
        return reply(c, d);
      }
      case 'GetInputVolume': {
        const a = state.audio.find((x) => x.name === r.inputName);
        if (!a) return reply(c, d, {}, false, 'No source was found');
        return reply(c, d, { inputVolumeDb: a.volumeDb, inputVolumeMul: 10 ** (a.volumeDb / 20) });
      }
      case 'SetInputVolume': {
        const a = state.audio.find((x) => x.name === r.inputName);
        if (!a) return reply(c, d, {}, false, 'No source was found');
        a.volumeDb = r.inputVolumeDb;
        reply(c, d);
        return broadcast('InputVolumeChanged', { inputName: a.name, inputVolumeDb: a.volumeDb, inputVolumeMul: 10 ** (a.volumeDb / 20) });
      }
      case 'SetSourceFilterSettings': {
        const f = (state.filters?.[r.sourceName] ?? []).find((x) => x.filterName === r.filterName);
        if (!f) return reply(c, d, {}, false, 'No filter');
        f.filterSettings = r.overlay === false ? { ...r.filterSettings } : { ...f.filterSettings, ...r.filterSettings };
        return reply(c, d);
      }
      case 'GetSourceScreenshot':
        return reply(c, d, { imageData: picture(r.sourceName, state) });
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
          // About 4.5 Mbps, with a few frames lost.
          outputBytes: state.streaming ? Math.round(((Date.now() - state.startedAt) / 1000) * 562_500) : 0,
          outputTotalFrames: state.streaming ? Math.round(((Date.now() - state.startedAt) / 1000) * 30) : 0,
          outputSkippedFrames: state.streaming ? Math.round(((Date.now() - state.startedAt) / 1000) * 0.06) : 0,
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
      case 'GetSourceFilterList':
        return reply(c, d, { filters: (state.filters?.[r.sourceName] ?? []).map((f) => ({ ...f })) });
      case 'CreateSourceFilter': {
        state.filters ??= {};
        const list = (state.filters[r.sourceName] ??= []);
        if (list.some((f) => f.filterName === r.filterName)) return reply(c, d, {}, false, 'already exists');
        list.push({ filterName: r.filterName, filterKind: r.filterKind, filterSettings: r.filterSettings });
        return reply(c, d);
      }
      case 'RemoveSourceFilter': {
        const list = state.filters?.[r.sourceName] ?? [];
        const i = list.findIndex((f) => f.filterName === r.filterName);
        if (i < 0) return reply(c, d, {}, false, 'No filter');
        list.splice(i, 1);
        return reply(c, d);
      }
      case 'PressInputPropertiesButton':
        if (!state.inputs[r.inputName]) return reply(c, d, {}, false, 'No source was found');
        state.pressed = [...(state.pressed ?? []), `${r.inputName}:${r.propertyName}`];
        return reply(c, d);
      case 'CreateScene':
        if (state.scenes.includes(r.sceneName)) return reply(c, d, {}, false, 'already exists');
        state.scenes.push(r.sceneName);
        state.items[r.sceneName] = [];
        reply(c, d, { sceneUuid: 'x' });
        return broadcast('SceneCreated', { sceneName: r.sceneName, isGroup: false });
      case 'TriggerMediaInputAction': {
        if (!state.inputs[r.inputName]) return reply(c, d, {}, false, 'No source was found');
        // A 3:10 video, started, paused, carried on or stopped.
        const m = (state.media ??= { name: r.inputName, state: 'OBS_MEDIA_STATE_NONE', at: 0, from: 0, duration: 190_000 });
        const now = Date.now();
        const cursor = m.state === 'OBS_MEDIA_STATE_PLAYING' ? m.from + (now - m.at) : m.from;
        const a = r.mediaAction.replace('OBS_WEBSOCKET_MEDIA_INPUT_ACTION_', '');
        if (a === 'RESTART') Object.assign(m, { state: 'OBS_MEDIA_STATE_PLAYING', at: now, from: 0 });
        if (a === 'PLAY') Object.assign(m, { state: 'OBS_MEDIA_STATE_PLAYING', at: now });
        if (a === 'PAUSE') Object.assign(m, { state: 'OBS_MEDIA_STATE_PAUSED', from: cursor });
        if (a === 'STOP') Object.assign(m, { state: 'OBS_MEDIA_STATE_STOPPED', from: 0 });
        state.log.push(`media:${a}`);
        return reply(c, d);
      }
      case 'GetMediaInputStatus': {
        const m = state.media;
        if (!m) return reply(c, d, { mediaState: 'OBS_MEDIA_STATE_NONE', mediaDuration: null, mediaCursor: null });
        const cursor = m.state === 'OBS_MEDIA_STATE_PLAYING' ? m.from + (Date.now() - m.at) : m.from;
        return reply(c, d, { mediaState: m.state, mediaDuration: m.duration, mediaCursor: Math.min(cursor, m.duration) });
      }
      case 'GetStats':
        return reply(c, d, { cpuUsage: state.cpu, activeFps: 30, renderSkippedFrames: 0, outputSkippedFrames: 0 });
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

  // Sound levels, as OBS sends them: about twenty times a second.
  let t = 0;
  const meters = setInterval(() => {
    t += 1;
    broadcast('InputVolumeMeters', {
      inputs: state.audio.map((a, i) => {
        // The first source is a quiet microphone, so automatic volume has something to do.
        const base = (i === 0 ? (state.micPeak ?? 0.35) : 0.08) * 10 ** (a.volumeDb / 20);
        const peak = a.muted ? 0 : Math.min(1, base * (0.75 + 0.25 * Math.sin(t / 3 + i)));
        return { inputName: a.name, inputLevelsMul: [[peak * 0.6, peak, peak], [peak * 0.6, peak * 0.9, peak]] };
      }),
    });
  }, 50);

  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () =>
      resolve({
        port: server.address().port,
        state,
        stop: () => {
          clearInterval(meters);
          for (const c of clients) c.sock.destroy();
          server.close();
        },
      }),
    ),
  );
}

/** A stand-in for OBS's screenshot of a scene: a dim "camera" with the band if the scene carries it. */
function picture(scene, state) {
  const band = (state.items[scene] ?? []).some((i) => i.sourceName === 'Vea · Rótulos');
  const esc = (x) => String(x).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3a36"/><stop offset="1" stop-color="#1c1b19"/></linearGradient></defs>
<rect width="640" height="360" fill="url(#g)"/>
<rect x="250" y="70" width="140" height="180" rx="60" fill="#5a5650"/>
<rect x="210" y="210" width="220" height="150" rx="40" fill="#4a4741"/>
<text x="20" y="34" font-family="sans-serif" font-size="18" fill="#d8d4cc">${esc(scene)}</text>
${band ? '<rect x="40" y="285" width="560" height="50" fill="#16233a" opacity="0.92"/><text x="60" y="317" font-family="sans-serif" font-size="20" fill="#fff">Pr. Juan Pérez · Predicador</text>' : ''}
</svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
