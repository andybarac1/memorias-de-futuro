/* Memorias de futuro - realidade aumentada no navegador.
   Camera traseira ao fundo; por cima, num canvas WebGL transparente: o fundo 360 da fala (60 % de opacidade, como no
   visor, sumindo para o ambiente real entre um fundo e outro), as fotos e o artista (video gravado sobre verde, recortado
   no shader). O giroscopio do celular orienta a cena; sem ele, arraste para olhar em volta. */
const PESSOAS = [
  { id: "sarara", nome: "Sarará", bio: "Fotógrafo, videomaker, educador social e B-Boy de São Bernardo do Campo. Dança breaking desde 2005 e fotografa a cena hip-hop desde 2012. Cofundador da produtora Union Break, venceu o prêmio de Melhor Fotografia Latino-Americana de Breaking em 2017 e leva a exposição “Breaking e Suas Expressões: Corpos Periféricos em Movimento” pelo ABC." },
  { id: "pixote", nome: "Pixote", bio: "Grafiteiro, muralista e arte-educador de Diadema, com mais de duas décadas de grafite, pintura e gravura. Pintou o painel “Coração Magoado”, no Jardim Ruyce, e levou sua arte à Holanda em homenagem à arte indígena. Ensina na Fábrica de Cultura." },
  { id: "adriana", nome: "Adriana Paixão", bio: "Atriz, cientista social, arte-educadora e pesquisadora. Cofundadora da Capulanas Cia de Arte Negra, grupo de mulheres negras da zona sul de São Paulo. Pesquisa a teatralidade negra e feminina na “Teatlântica” e faz doutorado em Antropologia Social na USP." },
  { id: "lu", nome: "Lu Afrobreak", bio: "B-girl e educadora social da AfroBreak Crew, de Diadema. Compete em batalhas de breaking desde 2009, atua como jurada e conduz rodas de conversa sobre o breaking e sua chegada às Olimpíadas." },
  { id: "ife", nome: "Ifé", bio: "Escritora, pedagoga, artista, educadora social e gestora cultural, com atuação em Diadema. Gerente da Fábrica de Cultura de Diadema, pesquisa desde 2013 a relação entre arte, educação e enfrentamento ao racismo estrutural e se define como pretagoga. Participou da coletânea Pretos em Conto – Volume II, indicada ao Jabuti 2022, e dos coletivos DiadeNega e Posse Hausa. “Porque se a gente não se narra, a gente é narrado.”" }
];
const T_FICHA = 11000, T_PERGUNTA = 5500, T_FIM = 10000;
const OPAC_FUNDO = 1.0, SOBE_FUNDO = 5.0, GIRO = 1.0 * Math.PI / 180;      // como no visor
/* gravado com a camera na altura dos olhos do artista e nivelada: o horizonte da cena passa pelos olhos dele */
const ARTISTA = { az: 0, tx: 0.364, y0: -0.647, y1: 0.647 };     // camera baixa (cintura) e nivelada: corpo inteiro no centro
const RAD = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const camera = $("camera"), cena = $("cena"), fala = $("fala"), barra = $("barra"), veu = $("veu"), dica = $("dica");
fala.style.cssText = "position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
const ouvidas = new Set();
let DADOS = null, espera = null, atual = null, emCena = false;
/* abertura em 360: adinkras cintilando em volta, logo a frente, musica */
const musica = new Audio("media/ar/abertura.m4a"); musica.preload = "none";
const trilha2 = new Audio("media/ar/espera.m4a"); trilha2.preload = "none"; trilha2.loop = true; let som2Alvo = 0;
const PALETA = [[0.94, 0.66, 0.11], [0.78, 0.26, 0.12], [0.96, 0.93, 0.86], [0.18, 0.62, 0.38], [0.23, 0.34, 0.72]];
let rnd = 93; const sorte = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };
const SIMBOLOS = Array.from({ length: 84 }, (_, i) => ({ az: sorte() * 360, el: -28 + sorte() * 78, s: 3 + sorte() * 5, k: i % 16, cor: PALETA[i % 5],
  d: (sorte() - 0.5) * 1.6, f: 0.15 + sorte() * 0.5, p: sorte() * 6.28 }));
const LOGO = { az: 0, el: 6, w: 27, h: 27 / 2.2523 };
let ceu = 0, ceuAlvo = 0, abIni = -1, somAlvo = 0, sinIni = -1;
const sinapses = document.createElement("video"); sinapses.muted = true; sinapses.loop = true; sinapses.playsInline = true; sinapses.setAttribute("playsinline", ""); sinapses.preload = "none"; sinapses.src = "media/ar/sinapses.mp4";

/* ---------- orientacao ---------- */
let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];           // camera -> cena, por colunas
let temGiro = false, rumo0 = null, pedeCentro = true, yaw = 0, pitch = 0;
function quatMul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
          a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function matDeQuat(q) {
  const [x, y, z, w] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
          2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
          2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
}
function giraY(m, a) {                          // Ry(a) * m
  const c = Math.cos(a), s = Math.sin(a), o = m.slice();
  for (let k = 0; k < 3; k++) { const x = m[k * 3], z = m[k * 3 + 2]; o[k * 3] = x * c + z * s; o[k * 3 + 2] = -x * s + z * c; }
  return o;
}
function aoGirar(e) {
  if (e.alpha == null || e.beta == null) return;
  temGiro = true;
  const x = e.beta * RAD, y = e.alpha * RAD, z = -e.gamma * RAD;
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  let q = [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
  q = quatMul(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
  const tela = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * RAD;
  q = quatMul(q, [0, 0, Math.sin(-tela / 2), Math.cos(-tela / 2)]);
  const m = matDeQuat(q);
  const fx = -m[6], fz = -m[8];                 // para onde a camera olha
  const rumo = Math.atan2(fx, -fz);
  if (pedeCentro || rumo0 === null) { rumo0 = rumo; pedeCentro = false; }
  R = giraY(m, rumo0);
}
function semGiro() {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f = [sy * cp, sp, -cy * cp], r = [cy, 0, sy];
  const u = [-(f[1] * r[2] - f[2] * r[1]), -(f[2] * r[0] - f[0] * r[2]), -(f[0] * r[1] - f[1] * r[0])];
  R = [r[0], r[1], r[2], u[0], u[1], u[2], -f[0], -f[1], -f[2]];
}
const dedos = new Map(); let zoomToque = 1, zoomMov = 1, pinca0 = 0, zoom0 = 1;
const limita = (v, a, b) => Math.max(a, Math.min(b, v));
function zoomTotal() { return limita(zoomToque * zoomMov, 1, 3); }
function distDedos() { const p = [...dedos.values()]; return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); }
cena.addEventListener("pointerdown", (e) => { dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { pinca0 = distDedos(); zoom0 = zoomToque; } });
const solta = (e) => { dedos.delete(e.pointerId); pinca0 = 0; };
window.addEventListener("pointerup", solta); window.addEventListener("pointercancel", solta);
window.addEventListener("pointermove", (e) => {
  const a = dedos.get(e.pointerId); if (!a) return;
  if (dedos.size === 1) {
    const k = 0.004 / zoomTotal(), dx = e.clientX - a[0], dy = e.clientY - a[1];
    if (temGiro) rumo0 += dx * k; else { yaw -= dx * k; pitch = limita(pitch + dy * k, -1.2, 1.2); semGiro(); }
  }
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2 && pinca0 > 0) zoomToque = limita(zoom0 * distDedos() / pinca0, 1, 2.5);
});
cena.addEventListener("wheel", (e) => { zoomToque = limita(zoomToque * (e.deltaY < 0 ? 1.08 : 0.926), 1, 2.5); }, { passive: true });
/* aproximar o celular: integra a aceleracao para a frente com amortecimento forte (sem rastreio de posicao no navegador,
   e so uma aproximacao: volta sozinha ao normal em alguns segundos) */
let vMov = 0, xMov = 0, tMov = 0;
function aoMover(e) {
  const a = e.acceleration; if (!a || a.z == null) return;
  const t = e.timeStamp / 1000, dt = tMov ? Math.min(0.05, t - tMov) : 0; tMov = t;
  let f = -a.z; if (Math.abs(f) < 0.22) f = 0;
  vMov = (vMov + f * dt) * 0.95; xMov = limita((xMov + vMov * dt) * 0.9994, -0.06, 0.5); zoomMov = 1 + Math.max(0, xMov) * 3.2;   // ~30 cm para a frente = 2x
}

/* ---------- WebGL ---------- */
const gl = cena.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true });
function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p); return p;
}
let pCeu, pQuad, pSin, buf, tVideo, tSin;
if (gl) {
  pCeu = prog("attribute vec2 a; varying vec2 p; void main(){ p = a; gl_Position = vec4(a, 0.0, 1.0); }",
    "precision highp float; varying vec2 p; uniform mat3 uR; uniform vec2 uTan; uniform float uGiro, uAlfa, uSome, uSobe; uniform sampler2D uT;" +
    "float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }" +
    "float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }" +
    "void main(){ vec3 d = uR * normalize(vec3(p * uTan, -1.0)); float lon = atan(d.x, -d.z) + uGiro;" +
    " vec2 uv = vec2(lon / 6.2831853 + 0.5, clamp(0.5 - (asin(clamp(d.y, -1.0, 1.0)) - uSobe) / 3.1415927, 0.002, 0.998)); vec3 c = texture2D(uT, uv).rgb;" +
    " float m = n(uv * vec2(14.0, 7.0)) * 0.6 + n(uv * vec2(42.0, 21.0)) * 0.4;" +          // a memoria some em manchas, desbotando
    " float a = uAlfa * (1.0 - smoothstep(m * 0.9 + 0.02, m * 0.9 + 0.4, uSome * 1.3)) * (1.0 - smoothstep(0.85, 1.0, uSome));" +
    " float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(c, vec3(l) * 1.12 + 0.05, uSome * 0.85);" +
    " gl_FragColor = vec4(c * a, a); }");
  pSin = prog("attribute vec2 a; varying vec2 p; void main(){ p = a; gl_Position = vec4(a, 0.0, 1.0); }",
    "precision highp float; varying vec2 p; uniform mat3 uR; uniform vec2 uTan; uniform float uAlfa; uniform sampler2D uT;" +
    "void main(){ vec3 d = uR * normalize(vec3(p * uTan, -1.0)); float lon = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));" +
    " float u = abs(fract(lon / 6.2831853 * 3.0) * 2.0 - 1.0); float v = clamp(0.5 - el / 2.2, 0.0, 1.0);" +     // 6 repeticoes espelhadas
    " float a = uAlfa * (1.0 - smoothstep(0.85, 1.3, abs(el))); gl_FragColor = vec4(texture2D(uT, vec2(u, v)).rgb * a, a); }");
  tSin = textura();
  pQuad = prog("attribute vec3 a; attribute vec2 b; varying vec2 uv; uniform vec2 uTan; void main(){ uv = b; gl_Position = vec4(a.x / uTan.x, a.y / uTan.y, 0.0, -a.z); }",
    "precision mediump float; varying vec2 uv; uniform sampler2D uT; uniform float uAlfa, uVerde; uniform vec4 uUV; uniform vec3 uCor; uniform vec2 uPx;" +
    "float kv(vec2 q){ vec3 t = texture2D(uT, q).rgb; return t.g - max(t.r, t.b); }" +
    "void main(){ vec4 c = texture2D(uT, uv * uUV.zw + uUV.xy); float a = c.a; c.rgb *= uCor;" +
    " if (uVerde > 0.5) { float k = max(c.g - max(c.r, c.b), max(max(kv(uv + vec2(uPx.x, 0.0)), kv(uv - vec2(uPx.x, 0.0))), max(kv(uv + vec2(0.0, uPx.y)), kv(uv - vec2(0.0, uPx.y)))));" +
    "   a = 1.0 - smoothstep(0.16, 0.34, k); c.g = min(c.g, max(c.r, c.b) + 0.012);" +
    "   vec2 e = smoothstep(vec2(0.0), vec2(0.012), uv) * smoothstep(vec2(0.0), vec2(0.012), 1.0 - uv); a *= e.x * e.y; }" +
    " a *= uAlfa; gl_FragColor = vec4(c.rgb * a, a); }");
  buf = gl.createBuffer();
  tVideo = textura();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
function textura(repete) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repete ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  return t;
}
const imagens = new Map();                      // arquivo -> { t, ok }
function imagem(arq, repete) {
  let o = imagens.get(arq);
  if (o) return o;
  o = { t: textura(repete), ok: false }; imagens.set(arq, o);
  const im = new Image();
  im.onload = () => { gl.bindTexture(gl.TEXTURE_2D, o.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); o.ok = true; };
  im.src = "media/ar/" + arq;
  return o;
}
function ajusta() {
  const r = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cena.clientWidth * r), h = Math.round(cena.clientHeight * r);
  if (cena.width !== w || cena.height !== h) { cena.width = w; cena.height = h; }
  gl.viewport(0, 0, w, h);
  const deitado = w >= h, tv = Math.tan((deitado ? 21 : 33) * RAD);          // campo de visao parecido com o da camera do celular
  const z = zoomTotal(); camera.style.transform = z > 1.001 ? "scale(" + z.toFixed(3) + ")" : "";
  return [tv * w / h / z, tv / z];
}
function quad(q, tex, alfa, verde, tan, uvr, cor) {
  const plano = q.tx !== undefined, a = q.az * RAD, e = plano ? 0 : q.el * RAD, c = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], r = [Math.cos(a), 0, Math.sin(a)];
  const u = [r[1] * c[2] - r[2] * c[1], r[2] * c[0] - r[0] * c[2], r[0] * c[1] - r[1] * c[0]];
  const hw = plano ? q.tx : Math.tan(q.w * RAD / 2), hh = plano ? (q.y1 - q.y0) / 2 : Math.tan(q.h * RAD / 2), oy = plano ? (q.y1 + q.y0) / 2 : 0, v = [];
  for (const [sx, sy, s, t] of [[-1, 1, 0, 0], [1, 1, 1, 0], [-1, -1, 0, 1], [1, -1, 1, 1]]) {
    const k = hh * sy + oy, p = [c[0] + r[0] * hw * sx + u[0] * k, c[1] + r[1] * hw * sx + u[1] * k, c[2] + r[2] * hw * sx + u[2] * k];
    v.push(R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2], s, t);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
  const la = gl.getAttribLocation(pQuad, "a"), lb = gl.getAttribLocation(pQuad, "b");
  gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(lb); gl.vertexAttribPointer(lb, 2, gl.FLOAT, false, 20, 12);
  gl.uniform2f(gl.getUniformLocation(pQuad, "uTan"), tan[0], tan[1]);
  const U = uvr || [0, 0, 1, 1], K = cor || [1, 1, 1];
  gl.uniform2f(gl.getUniformLocation(pQuad, "uPx"), verde ? 1 / (fala.videoWidth || 720) : 0, verde ? 1 / (fala.videoHeight || 1280) : 0);
  gl.uniform4f(gl.getUniformLocation(pQuad, "uUV"), U[0], U[1], U[2], U[3]); gl.uniform3f(gl.getUniformLocation(pQuad, "uCor"), K[0], K[1], K[2]);
  gl.uniform1f(gl.getUniformLocation(pQuad, "uAlfa"), alfa); gl.uniform1f(gl.getUniformLocation(pQuad, "uVerde"), verde ? 1 : 0);
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function interp(chaves, t) {
  if (t <= chaves[0][0]) return chaves[0][1];
  for (let i = 1; i < chaves.length; i++) if (t <= chaves[i][0]) {
    const a = chaves[i - 1], b = chaves[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  }
  return chaves[chaves.length - 1][1];
}
const SOBE_CEU = 10;                              // graus: a imagem 360 sobe, o chao dela chega perto dos pes
const SOMBRA = { az: 0, el: -25.4, w: 27, h: 6 };
let _somb = null;
function sombraTex() {
  if (_somb) return _somb;
  const w = 128, h = 32, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - w / 2) / (w / 2), dy = (y + 0.5 - h / 2) / (h / 2), r = Math.min(1, Math.hypot(dx, dy)), a = Math.pow(1 - r, 1.6);
    px[(y * w + x) * 4 + 3] = Math.round(255 * a);
  }
  _somb = textura(false); gl.bindTexture(gl.TEXTURE_2D, _somb);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); return _somb;
}
let entrada = 0, legOn = true, legAtual = -2;
const legenda = $("legenda");
function poeLegenda(d, t) {
  let k = -1; const L = d.leg || [];
  if (legOn && emCena) for (let i = 0; i < L.length; i++) { if (t >= L[i][0] && t <= L[i][1]) { k = i; break; } if (L[i][0] > t) break; }
  if (k !== legAtual) { legAtual = k; legenda.textContent = k < 0 ? "" : L[k][2]; legenda.classList.toggle("ativa", k >= 0); }
}
function tela4(pg, tan) {                       // quadrado de tela inteira + camera, para os programas de ceu
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.DYNAMIC_DRAW);
  const la = gl.getAttribLocation(pg, "a"); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
  gl.uniformMatrix3fv(gl.getUniformLocation(pg, "uR"), false, new Float32Array(R)); gl.uniform2f(gl.getUniformLocation(pg, "uTan"), tan[0], tan[1]);
}
function desenha() {
  requestAnimationFrame(desenha);
  if (!gl) return;
  const tan = ajusta();
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  ceu += (ceuAlvo - ceu) * 0.04; musica.volume = Math.max(0, Math.min(1, musica.volume + Math.sign(somAlvo - musica.volume) * 0.012));
  if (somAlvo === 0 && musica.volume < 0.02 && !musica.paused) musica.pause();
  trilha2.volume = Math.max(0, Math.min(1, trilha2.volume + Math.sign(som2Alvo - trilha2.volume) * 0.012));
  if (som2Alvo === 0 && trilha2.volume < 0.02 && !trilha2.paused) trilha2.pause();
  if (sinIni >= 0 && !emCena) {                 /* sinapses: opacas no comeco, transparentes no fim da trilha */
    const dur = isFinite(musica.duration) && musica.duration > 5 ? musica.duration : 53.7, al = 1 - (performance.now() / 1000 - sinIni) / dur;
    if (al <= 0) { sinIni = -1; sinapses.pause(); }
    else if (sinapses.readyState >= 2) {
      gl.useProgram(pSin); tela4(pSin, tan); gl.uniform1f(gl.getUniformLocation(pSin, "uAlfa"), al);
      gl.bindTexture(gl.TEXTURE_2D, tSin); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sinapses); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } catch (e) { /* quadro ainda nao disponivel */ }
    }
  }
  if (ceu > 0.01) {
    const ts = performance.now() / 1000, at = imagem("adinkra.webp", false); gl.useProgram(pQuad);
    if (at.ok) for (const k of SIMBOLOS) {
      const br = 0.5 + 0.5 * Math.sin(6.283 * k.f * ts + k.p);
      quad({ az: k.az + k.d * ts, el: k.el + 1.5 * Math.sin(0.3 * ts + k.p), w: k.s, h: k.s }, at.t, ceu * (0.2 + 0.8 * br * br), false, tan, [(k.k % 4) / 4, Math.floor(k.k / 4) / 4, 0.25, 0.25], k.cor);
    }
    if (abIni >= 0) {
      const ta = ts - abIni, lg = imagem("logo.webp", false), al = Math.max(0, Math.min(1, (ta - 3) / 2.5, (17 - ta) / 2));
      if (lg.ok && al > 0) quad(LOGO, lg.t, al, false, tan);
    }
  }
  if (!emCena || !atual) return;
  const d = DADOS[atual.id], t = fala.currentTime - d.lead, fimV = isFinite(fala.duration) ? fala.duration : 1e9;
  const geral = Math.min(1, (performance.now() - entrada) / 1500, Math.max(0, (fimV - fala.currentTime) / 1.2));
  poeLegenda(d, t);
  /* fundo 360 */
  for (const f of d.fundos) {                   /* sobe ate 100 %, fica, e some por inteiro antes do proximo */
    if (t < f.ini || t >= f.fim) continue;
    const o = imagem(f.img, true); if (!o.ok) continue;
    const dur = f.fim - f.ini, sobe = Math.min(SOBE_FUNDO, dur * 0.25), cai = f.ini + Math.max(sobe, dur * 0.5);
    const alfa = OPAC_FUNDO * geral * Math.min(1, (t - f.ini) / sobe), some = t <= cai ? 0 : (t - cai) / (f.fim - cai);
    gl.useProgram(pCeu); tela4(pCeu, tan);
    gl.uniform1f(gl.getUniformLocation(pCeu, "uGiro"), (t - f.ini) * Math.max(GIRO, 6.2832 / dur)); gl.uniform1f(gl.getUniformLocation(pCeu, "uAlfa"), alfa); gl.uniform1f(gl.getUniformLocation(pCeu, "uSome"), some); gl.uniform1f(gl.getUniformLocation(pCeu, "uSobe"), SOBE_CEU * RAD);
    gl.bindTexture(gl.TEXTURE_2D, o.t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.useProgram(pQuad);
  /* fotos, atras do artista */
  d.cartoes.forEach((c, i) => {                 /* espalhadas ao lado do artista, nao atras dele */
    const ini = c.op[0][0], fim = c.op[c.op.length - 1][0];
    if (t < ini - 12 || t > fim) return;
    const o = imagem(c.img, false);             // comeca a baixar 12 s antes
    if (t < ini || !o.ok) return;
    const lado = c.az >= 0 ? 1 : -1, w = c.w * 0.8, h = c.h * 0.8;
    quad({ az: lado * Math.min(40, 9 + w / 2), el: 13 + ((i * 7) % 3 - 1) * 6, w, h }, o.t, interp(c.op, t) * geral, false, tan);
  });
  /* sombra de contato: prende o artista ao chao */
  quad(SOMBRA, sombraTex(), 0.8 * geral, false, tan);
  /* artista */
  if (fala.readyState >= 2) {
    gl.bindTexture(gl.TEXTURE_2D, tVideo);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fala); quad(ARTISTA, tVideo, geral, true, tan); } catch (e) { /* quadro ainda nao disponivel */ }
  }
}

/* ---------- roteiro ---------- */
function tela(id) { document.querySelectorAll(".tela").forEach((t) => t.classList.toggle("ativa", t.id === id)); veu.classList.toggle("ativo", id === "menu" || id === "ficha" || id === "pergunta" || id === "fim"); }
function depois(ms, f) { clearTimeout(espera); espera = setTimeout(f, ms); }
function parar() {
  clearTimeout(espera); emCena = false; clearTimeout(tBarra); barra.classList.remove("visivel"); document.body.classList.remove("com-barra"); $("setas").classList.remove("ativa"); fala.pause(); abIni = -1; legAtual = -2; legenda.textContent = ""; legenda.classList.remove("ativa");
  barra.classList.remove("ativa"); dica.classList.remove("ativa");
}
function menu() {
  parar(); atual = null; ceuAlvo = 0.55; som2Alvo = 0;
  document.querySelectorAll(".pessoa").forEach((b) => b.classList.toggle("ouvida", ouvidas.has(b.dataset.id)));
  tela("menu");
}
function tocaAbertura() {
  tela(""); pedeCentro = true; yaw = 0; pitch = 0; if (!temGiro) semGiro();
  ceu = 0; ceuAlvo = 1; abIni = performance.now() / 1000; sinIni = abIni; sinapses.currentTime = 0; { const q = sinapses.play(); if (q && q.catch) q.catch(() => {}); } imagem("adinkra.webp", false); imagem("logo.webp", false);
  musica.currentTime = 0; musica.volume = 0.9; somAlvo = 0.9; const p = musica.play(); if (p && p.catch) p.catch(() => {});
  barra.classList.add("ativa"); $("pausa").style.display = "none"; $("centro").style.display = "none"; document.body.classList.add("abrindo"); rot("voltar", "pular");
  dica.textContent = temGiro ? "Mova o celular para olhar em volta" : "Arraste para olhar em volta"; dica.classList.add("ativa"); setTimeout(() => dica.classList.remove("ativa"), 6000);
  depois(19000, menu);
}
function escolhe(p) {
  parar(); atual = p; somAlvo = 0;
  trilha2.volume = 0; som2Alvo = 0.8; { const q2 = trilha2.play(); if (q2 && q2.catch) q2.catch(() => {}); }
  fala.src = "media/ar/fala_" + p.id + ".mp4?v=121"; fala.load();
  const d = fala.play();                        // o toque libera o som; a fala comeca depois da pergunta
  if (d && d.then) d.then(() => { if (!emCena) { fala.pause(); fala.currentTime = 0; } }).catch(() => {});
  const dd = DADOS[p.id]; dd.fundos.slice(0, 1).forEach((f) => imagem(f.img, true));
  $("fichaNome").textContent = p.nome; $("fichaBio").textContent = p.bio; tela("ficha");
  depois(T_FICHA, () => {
    tela("pergunta");
    depois(T_PERGUNTA, () => {
      tela(""); pedeCentro = true; yaw = 0; pitch = 0; if (!temGiro) semGiro(); ceuAlvo = 0; sinIni = -1; sinapses.pause(); zoomToque = 1; som2Alvo = 0;
      emCena = true; entrada = performance.now(); fala.currentTime = 0;
      barra.classList.add("ativa"); $("pausa").style.display = ""; document.body.classList.remove("abrindo"); mostraSetas(); mostraBarra(4500); rot("pausa", "pausar"); rot("voltar", "voltar"); $("centro").style.display = "";
      dica.textContent = "Arraste para girar · dois dedos para aproximar"; dica.classList.add("ativa"); setTimeout(() => dica.classList.remove("ativa"), 6000);
      fala.onended = () => { ouvidas.add(p.id); parar(); tela("fim"); som2Alvo = 0.8; { const q3 = trilha2.play(); if (q3 && q3.catch) q3.catch(() => {}); } depois(T_FIM, () => { som2Alvo = 0; menu(); }); };
      fala.onerror = () => { $("erro").textContent = "Não consegui abrir a fala."; menu(); };
      const q = fala.play(); if (q && q.catch) q.catch(() => { rot("pausa", "tocar"); });
    });
  });
}
async function comecar() {
  $("comecar").disabled = true; $("erro").textContent = "";
  if ($("cheia").checked && document.documentElement.requestFullscreen) { try { await document.documentElement.requestFullscreen({ navigationUI: "hide" }); } catch (e) { /* segue na janela */ } }
  try {                                          // iOS so entrega o movimento depois de um toque
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") await DeviceOrientationEvent.requestPermission();
  } catch (e) { /* segue sem giroscopio */ }
  window.addEventListener("deviceorientation", aoGirar);
  try { if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === "function") await DeviceMotionEvent.requestPermission(); } catch (e) { /* segue sem */ }
  window.addEventListener("devicemotion", aoMover);
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    camera.srcObject = s; await camera.play().catch(() => {}); camera.classList.add("ligada");
  } catch (e) { $("erro").textContent = "Sem acesso à câmera: a experiência segue sobre fundo escuro."; }
  try { if (!DADOS) DADOS = await (await fetch("media/ar/dados.json")).json(); }
  catch (e) { $("erro").textContent = "Não consegui carregar os dados. Verifique a conexão e tente de novo."; $("comecar").disabled = false; return; }
  tocaAbertura();
}
/* r107: controles como player de streaming (icones + linha de andamento) */
const ICONE = {
  pausar: ["Pausar", "M6 4h4v16H6zM14 4h4v16h-4z"],
  tocar: ["Tocar", "M7 4l13 8-13 8z"],
  voltar: ["Voltar aos nomes", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"],
  pular: ["Pular a abertura", "M5 4l10 8-10 8zM17 4h3v16h-3z"],
  legSim: ["Legendas ligadas", "M3 5h18v14H3zM5 7v10h14V7zM7 13h4v2H7zM13 13h4v2h-4zM7 10h10v1.6H7z"],
  legNao: ["Legendas desligadas", "M3 5h18v14H3zM5 7v10h14V7zM7 13h4v2H7zM13 13h4v2h-4zM7 10h10v1.6H7z"],
  centro: ["Trazer para a frente", "M11 2h2v3.1a7 7 0 0 1 5.9 5.9H22v2h-3.1a7 7 0 0 1-5.9 5.9V22h-2v-3.1A7 7 0 0 1 5.1 13H2v-2h3.1A7 7 0 0 1 11 5.1zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"],
  menos10: ["Voltar 10 segundos", "M12 5V1L6 6l6 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"],
  mais10: ["Avançar 10 segundos", "M12 5V1l6 5-6 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"],
};
function rot(id, tipo) {
  const b = $(id), [nome, d] = ICONE[tipo];
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' + d + '"/></svg>';
  b.setAttribute("aria-label", nome); b.title = nome; b.classList.toggle("apagado", tipo === "legNao");
}
rot("pausa", "pausar"); rot("voltar", "voltar"); rot("legBotao", "legSim"); rot("centro", "centro"); rot("menos10", "menos10"); rot("mais10", "mais10");
const linha = $("linha"); let arrastando = false;
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
function pinta(fr) { linha.style.setProperty("--p", (fr * 100).toFixed(2) + "%"); }
function vaiPara(seg) {
  if (!isFinite(fala.duration)) return;
  fala.currentTime = Math.min(Math.max(0, seg), fala.duration - 0.3); legAtual = -2; entrada = performance.now() - 2000;
}
linha.addEventListener("pointerdown", () => { arrastando = true; });
linha.addEventListener("input", () => { arrastando = true; const fr = linha.value / 1000; pinta(fr); if (isFinite(fala.duration)) $("tAgora").textContent = mmss(fr * fala.duration); });
linha.addEventListener("change", () => { vaiPara(linha.value / 1000 * (fala.duration || 0)); arrastando = false; });
["pointerup", "pointercancel"].forEach((e) => linha.addEventListener(e, () => { setTimeout(() => { arrastando = false; }, 60); }));
$("menos10").addEventListener("click", () => vaiPara(fala.currentTime - 10));
$("mais10").addEventListener("click", () => vaiPara(fala.currentTime + 10));
setInterval(() => {
  if (!emCena || arrastando || !isFinite(fala.duration) || !fala.duration) return;
  const fr = fala.currentTime / fala.duration; linha.value = Math.round(fr * 1000); pinta(fr);
  $("tAgora").textContent = mmss(fala.currentTime);
}, 200);
/* r107b: setas de "arraste para olhar em volta" */
const setas = $("setas"); let setasFim = null;
function mostraSetas() { setas.classList.add("ativa"); clearTimeout(setasFim); setasFim = setTimeout(() => setas.classList.remove("ativa"), 12000); }
cena.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") { if (setas.classList.contains("ativa")) { clearTimeout(setasFim); setasFim = setTimeout(() => setas.classList.remove("ativa"), 600); } } });
/* r117: a barra de controles aparece em fade ao tocar na cena e some sozinha */
let tBarra = null, toque0 = null;
function mostraBarra(ms) {
  barra.classList.add("visivel"); document.body.classList.add("com-barra"); clearTimeout(tBarra);
  tBarra = setTimeout(() => { if (arrastando || fala.paused) mostraBarra(ms); else escondeBarra(); }, ms || 3500);
}
function escondeBarra() { clearTimeout(tBarra); barra.classList.remove("visivel"); document.body.classList.remove("com-barra"); }
cena.addEventListener("pointerdown", (e) => { toque0 = [e.clientX, e.clientY, performance.now()]; });
cena.addEventListener("pointerup", (e) => {
  if (!toque0 || !emCena) return;
  const curto = Math.hypot(e.clientX - toque0[0], e.clientY - toque0[1]) < 10 && performance.now() - toque0[2] < 400; toque0 = null;
  if (curto) { if (barra.classList.contains("visivel")) escondeBarra(); else mostraBarra(); }
});
["pointerdown", "input", "click"].forEach((ev) => barra.addEventListener(ev, () => { if (emCena) mostraBarra(); }));
const lista = $("pessoas");
PESSOAS.forEach((p) => {
  const b = document.createElement("button"); b.type = "button"; b.className = "pessoa"; b.dataset.id = p.id;
  const im = document.createElement("img"); im.src = "media/retrato_" + p.id + ".jpg"; im.alt = ""; im.loading = "lazy";
  const n = document.createElement("b"); n.textContent = p.nome;
  b.append(im, n); b.addEventListener("click", () => escolhe(p)); lista.append(b);
});
$("comecar").addEventListener("click", comecar);
$("voltar").addEventListener("click", menu);
$("legBotao").addEventListener("click", () => { legOn = !legOn; rot("legBotao", legOn ? "legSim" : "legNao"); legAtual = -2; });
$("centro").addEventListener("click", () => { pedeCentro = true; yaw = 0; pitch = 0; zoomToque = 1; xMov = 0; vMov = 0; if (!temGiro) semGiro(); });
$("pausa").addEventListener("click", () => {
  const v = fala;
  if (v.paused) { v.play().catch(() => {}); rot("pausa", "pausar"); } else { v.pause(); rot("pausa", "tocar"); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden && emCena && !fala.paused) { fala.pause(); rot("pausa", "tocar"); } });
if (!document.documentElement.requestFullscreen) $("opCheia").style.display = "none";
if (!gl) $("erro").textContent = "Este navegador não tem WebGL; use a versão clássica.";
requestAnimationFrame(desenha);
