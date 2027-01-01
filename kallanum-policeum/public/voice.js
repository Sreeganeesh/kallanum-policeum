// Live voice: browsers send audio straight to each other (WebRTC). The server only introduces them.
// For each pair the later arrival (higher sid) makes the offer, so two offers can never collide.
import * as audio from './audio.js';

export class Voice {
  constructor({ send, ice, onChange, onProblem }) {
    Object.assign(this, { send, ice, onChange, onProblem });
    this.meId = null; this.joined = false; this.mic = false; this.track = null; this.stream = null;
    this.list = []; this.peers = new Map(); this.talking = new Set();
    this.timer = setInterval(() => this.levels(), 150);
    this.resume = () => { for (const p of this.peers.values()) if (p.el.paused && p.el.srcObject) p.el.play().catch(() => {}); };
    addEventListener('pointerdown', this.resume); // some browsers hold audio back until a tap
  }

  async getMic() {
    if (!navigator.mediaDevices?.getUserMedia) { this.onProblem('insecure'); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (this.closed) { stream.getTracks().forEach((t) => t.stop()); return false; }
      this.stream = stream;
      this.track = stream.getAudioTracks()[0];
      this.track.onended = () => { this.track = null; this.setMic(false); };
      this.meter = audio.meter(stream);
      for (const p of this.peers.values()) p.sender?.replaceTrack(this.track).catch(() => {});
      return true;
    } catch (e) {
      this.onProblem(e.name === 'NotFoundError' ? 'nomic' : 'denied');
      return false;
    }
  }

  async join() {
    if (this.joined || this.busy) return;
    this.busy = true;
    const ok = await this.getMic(); // without a microphone you still join and listen
    this.busy = false;
    if (this.closed) return;
    this.joined = true; this.mic = ok;
    audio.setVoice(true);
    this.announce();
    this.onChange();
  }
  announce() { if (this.joined) this.send({ t: 'voice', on: true, mic: this.mic }); }

  async toggleMic() {
    if (this.busy) return;
    if (!this.mic && !this.track) { this.busy = true; const ok = await this.getMic(); this.busy = false; if (!ok) return; }
    this.setMic(!this.mic);
  }
  setMic(on) {
    this.mic = on;
    if (this.track) this.track.enabled = on;
    if (this.joined) this.send({ t: 'mic', on });
    this.onChange();
  }

  leave() {
    if (this.joined) this.send({ t: 'voice', on: false });
    this.joined = this.mic = false;
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.stream = this.track = null;
    this.meter?.close(); this.meter = null;
    audio.setVoice(false);
    this.onChange();
  }
  close() { this.closed = true; this.leave(); clearInterval(this.timer); removeEventListener('pointerdown', this.resume); }

  // The server sends the full list each time someone joins, leaves or mutes.
  update(list) {
    this.list = list;
    const me = list.find((p) => p.id === this.meId);
    for (const [id, p] of this.peers) if (!me || p.mySid !== me.sid || !list.some((x) => x.id === id && x.sid === p.sid)) this.drop(id);
    if (me && this.joined) for (const x of list) if (x.id !== this.meId && !this.peers.has(x.id)) this.connect(x, me.sid);
    this.onChange();
  }

  connect({ id, sid }, mySid) {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const el = document.createElement('audio');
    el.autoplay = true; el.setAttribute('playsinline', ''); el.muted = audio.isMuted();
    document.body.append(el);
    const p = { pc, el, sid, mySid, offers: mySid > sid, waiting: [], chain: Promise.resolve(), retries: 0 };
    this.peers.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) this.signal(id, p, { candidate: e.candidate }); };
    pc.ontrack = (e) => { p.receiver = e.receiver; el.srcObject = new MediaStream([e.track]); el.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') p.retries = 0;
      if (pc.connectionState !== 'failed') return;
      if (p.retries++ >= 2) return this.onProblem('blocked', id);
      if (p.offers) this.offer(id, p, true);
    };
    if (p.offers) { p.sender = pc.addTransceiver(this.track ?? 'audio', { direction: 'sendrecv' }).sender; this.offer(id, p); }
  }

  drop(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    p.pc.onconnectionstatechange = null; p.pc.close();
    p.el.srcObject = null; p.el.remove();
  }

  signal(id, p, data) { this.send({ t: 'rtc', to: id, sid: p.sid, data }); }
  async offer(id, p, iceRestart = false) {
    try { await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart })); this.signal(id, p, { sdp: p.pc.localDescription }); }
    catch (e) { console.warn('voice offer', e); }
  }

  onSignal({ from, data }) {
    const p = this.peers.get(from);
    if (p) p.chain = p.chain.then(() => this.apply(from, p, data)).catch((e) => console.warn('voice signal', e));
  }
  async apply(id, p, { sdp, candidate }) {
    const { pc } = p;
    if (pc.signalingState === 'closed') return;
    if (candidate) { if (pc.remoteDescription) await pc.addIceCandidate(candidate); else p.waiting.push(candidate); return; }
    await pc.setRemoteDescription(sdp);
    for (const c of p.waiting.splice(0)) await pc.addIceCandidate(c);
    if (sdp.type !== 'offer') return;
    const tr = pc.getTransceivers()[0];
    tr.direction = 'sendrecv';
    p.sender = tr.sender;
    await p.sender.replaceTrack(this.track);
    await pc.setLocalDescription();
    this.signal(id, p, { sdp: pc.localDescription });
  }

  setOutputMuted(m) { for (const p of this.peers.values()) p.el.muted = m; }

  levels() {
    if (!this.joined) return;
    const now = new Set();
    for (const [id, p] of this.peers) if ((p.receiver?.getSynchronizationSources?.()[0]?.audioLevel ?? 0) > 0.02) now.add(id);
    if (this.mic && (this.meter?.level() ?? 0) > 0.02) now.add(this.meId);
    if (now.size === this.talking.size && [...now].every((x) => this.talking.has(x))) return;
    this.talking = now;
    this.onChange(true);
  }
}
