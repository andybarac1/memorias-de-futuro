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
const T_FICHA = 11000, T_PERGUNTA = 5500, T_FIM = 7000;
const OPAC_FUNDO = 0.6, FADE_FUNDO = 3.0, GIRO = 0.6 * Math.PI / 180;      // como no visor
/* gravado com a camera na altura dos olhos do artista e nivelada: o horizonte da cena passa pelos olhos dele */
const ARTISTA = { az: 0, tx: 0.383, y0: -1.066, y1: 0.256 };                           // enquadramento da gravacao, em graus
const RAD = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const camera = $("camera"), cena = $("cena"), fala = $("fala"), barra = $("barra"), veu = $("veu"), dica = $("dica");
fala.style.cssText = "position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
const ouvidas = new Set();
let DADOS = null, espera = null, atual = null, emCena = false;
/* abertura em 360: adinkras cintilando em volta, logo a frente, musica */
const musica = new Audio("media/ar/abertura.m4a"); musica.preload = "none";
const PALETA = [[0.94, 0.66, 0.11], [0.78, 0.26, 0.12], [0.96, 0.93, 0.86], [0.18, 0.62, 0.38], [0.23, 0.34, 0.72]];
let rnd = 93; const sorte = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };
const SIMBOLOS = Array.from({ length: 84 }, (_, i) => ({ az: sorte() * 360, el: -28 + sorte() * 78, s: 3 + sorte() * 5, k: i % 16, cor: PALETA[i % 5],
  d: (sorte() - 0.5) * 1.6, f: 0.15 + sorte() * 0.5, p: sorte() * 6.28 }));
const LOGO = { az: 0, el: 6, w: 27, h: 27 / 2.2523 };
let ceu = 0, ceuAlvo = 0, abIni = -1, somAlvo = 0;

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
let arrasto = null;
cena.addEventListener("pointerdown", (e) => { arrasto = [e.clientX, e.clientY]; });
window.addEventListener("pointerup", () => { arrasto = null; });
window.addEventListener("pointermove", (e) => {
  if (!arrasto || temGiro) return;
  yaw -= (e.clientX - arrasto[0]) * 0.004; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - arrasto[1]) * 0.004));
  arrasto = [e.clientX, e.clientY]; semGiro();
});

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
let pCeu, pQuad, buf, tVideo;
if (gl) {
  pCeu = prog("attribute vec2 a; varying vec2 p; void main(){ p = a; gl_Position = vec4(a, 0.0, 1.0); }",
    "precision highp float; varying vec2 p; uniform mat3 uR; uniform vec2 uTan; uniform float uGiro, uAlfa; uniform sampler2D uT;" +
    "void main(){ vec3 d = uR * normalize(vec3(p * uTan, -1.0)); float lon = atan(d.x, -d.z) + uGiro;" +
    " vec2 uv = vec2(lon / 6.2831853 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927);" +
    " gl_FragColor = vec4(texture2D(uT, uv).rgb * uAlfa, uAlfa); }");
  pQuad = prog("attribute vec3 a; attribute vec2 b; varying vec2 uv; uniform vec2 uTan; void main(){ uv = b; gl_Position = vec4(a.x / uTan.x, a.y / uTan.y, 0.0, -a.z); }",
    "precision mediump float; varying vec2 uv; uniform sampler2D uT; uniform float uAlfa, uVerde; uniform vec4 uUV; uniform vec3 uCor;" +
    "void main(){ vec4 c = texture2D(uT, uv * uUV.zw + uUV.xy); float a = c.a; c.rgb *= uCor;" +
    " if (uVerde > 0.5) { float k = c.g - max(c.r, c.b); a = 1.0 - smoothstep(0.07, 0.22, k); c.g = min(c.g, max(c.r, c.b) + 0.04);" +
    "   vec2 e = smoothstep(vec2(0.0), vec2(0.012), uv) * smoothstep(vec2(0.0), vec2(0.012), 1.0 - uv); a *= e.x * e.y * smoothstep(0.0, 0.02, 1.0 - uv.y); }" +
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
  return [tv * w / h, tv];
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
let entrada = 0;
function desenha() {
  requestAnimationFrame(desenha);
  if (!gl) return;
  const tan = ajusta();
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  ceu += (ceuAlvo - ceu) * 0.04; musica.volume = Math.max(0, Math.min(1, musica.volume + Math.sign(somAlvo - musica.volume) * 0.012));
  if (somAlvo === 0 && musica.volume < 0.02 && !musica.paused) musica.pause();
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
  /* fundo 360 */
  for (const f of d.fundos) {
    if (t < f.ini || t >= f.fim) continue;
    const o = imagem(f.img, true); if (!o.ok) continue;
    const alfa = OPAC_FUNDO * geral * Math.max(0, Math.min(1, (t - f.ini) / FADE_FUNDO, (f.fim - t) / FADE_FUNDO));
    gl.useProgram(pCeu); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.DYNAMIC_DRAW);
    const la = gl.getAttribLocation(pCeu, "a"); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix3fv(gl.getUniformLocation(pCeu, "uR"), false, new Float32Array(R));
    gl.uniform2f(gl.getUniformLocation(pCeu, "uTan"), tan[0], tan[1]);
    gl.uniform1f(gl.getUniformLocation(pCeu, "uGiro"), t * GIRO); gl.uniform1f(gl.getUniformLocation(pCeu, "uAlfa"), alfa);
    gl.bindTexture(gl.TEXTURE_2D, o.t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.useProgram(pQuad);
  /* fotos, atras do artista */
  for (const c of d.cartoes) {
    const ini = c.op[0][0], fim = c.op[c.op.length - 1][0];
    if (t < ini - 12 || t > fim) continue;
    const o = imagem(c.img, false);             // comeca a baixar 12 s antes
    if (t < ini || !o.ok) continue;
    quad(c, o.t, interp(c.op, t) * geral, false, tan);
  }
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
  clearTimeout(espera); emCena = false; fala.pause(); abIni = -1;
  barra.classList.remove("ativa"); dica.classList.remove("ativa");
}
function menu() {
  parar(); atual = null; ceuAlvo = 0.55;
  document.querySelectorAll(".pessoa").forEach((b) => b.classList.toggle("ouvida", ouvidas.has(b.dataset.id)));
  tela("menu");
}
function tocaAbertura() {
  tela(""); pedeCentro = true; yaw = 0; pitch = 0; if (!temGiro) semGiro();
  ceu = 0; ceuAlvo = 1; abIni = performance.now() / 1000; imagem("adinkra.webp", false); imagem("logo.webp", false);
  musica.currentTime = 0; musica.volume = 0.9; somAlvo = 0.9; const p = musica.play(); if (p && p.catch) p.catch(() => {});
  barra.classList.add("ativa"); $("pausa").style.display = "none"; $("centro").style.display = "none"; $("voltar").textContent = "Pular a abertura";
  dica.textContent = temGiro ? "Mova o celular para olhar em volta" : "Arraste para olhar em volta"; dica.classList.add("ativa"); setTimeout(() => dica.classList.remove("ativa"), 6000);
  depois(19000, menu);
}
function escolhe(p) {
  parar(); atual = p; somAlvo = 0;
  fala.src = "media/ar/fala_" + p.id + ".mp4?v=95"; fala.load();
  const d = fala.play();                        // o toque libera o som; a fala comeca depois da pergunta
  if (d && d.then) d.then(() => { if (!emCena) { fala.pause(); fala.currentTime = 0; } }).catch(() => {});
  const dd = DADOS[p.id]; dd.fundos.slice(0, 1).forEach((f) => imagem(f.img, true));
  $("fichaNome").textContent = p.nome; $("fichaBio").textContent = p.bio; tela("ficha");
  depois(T_FICHA, () => {
    tela("pergunta");
    depois(T_PERGUNTA, () => {
      tela(""); pedeCentro = true; yaw = 0; pitch = 0; if (!temGiro) semGiro(); ceuAlvo = 0;
      emCena = true; entrada = performance.now(); fala.currentTime = 0;
      barra.classList.add("ativa"); $("pausa").style.display = ""; $("pausa").textContent = "Pausar"; $("voltar").textContent = "Voltar aos nomes"; $("centro").style.display = "";
      dica.textContent = temGiro ? "Mova o celular para olhar em volta" : "Arraste para olhar em volta"; dica.classList.add("ativa"); setTimeout(() => dica.classList.remove("ativa"), 6000);
      fala.onended = () => { ouvidas.add(p.id); parar(); tela("fim"); depois(T_FIM, menu); };
      fala.onerror = () => { $("erro").textContent = "Não consegui abrir a fala."; menu(); };
      const q = fala.play(); if (q && q.catch) q.catch(() => { $("pausa").textContent = "Tocar"; });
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
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    camera.srcObject = s; await camera.play().catch(() => {}); camera.classList.add("ligada");
  } catch (e) { $("erro").textContent = "Sem acesso à câmera: a experiência segue sobre fundo escuro."; }
  try { if (!DADOS) DADOS = await (await fetch("media/ar/dados.json")).json(); }
  catch (e) { $("erro").textContent = "Não consegui carregar os dados. Verifique a conexão e tente de novo."; $("comecar").disabled = false; return; }
  tocaAbertura();
}
const lista = $("pessoas");
PESSOAS.forEach((p) => {
  const b = document.createElement("button"); b.type = "button"; b.className = "pessoa"; b.dataset.id = p.id;
  const im = document.createElement("img"); im.src = "media/retrato_" + p.id + ".jpg"; im.alt = ""; im.loading = "lazy";
  const n = document.createElement("b"); n.textContent = p.nome;
  b.append(im, n); b.addEventListener("click", () => escolhe(p)); lista.append(b);
});
$("comecar").addEventListener("click", comecar);
$("voltar").addEventListener("click", menu);
$("centro").addEventListener("click", () => { pedeCentro = true; yaw = 0; pitch = 0; if (!temGiro) semGiro(); });
$("pausa").addEventListener("click", () => {
  const v = fala;
  if (v.paused) { v.play().catch(() => {}); $("pausa").textContent = "Pausar"; } else { v.pause(); $("pausa").textContent = "Tocar"; }
});
document.addEventListener("visibilitychange", () => { if (document.hidden && emCena && !fala.paused) { fala.pause(); $("pausa").textContent = "Tocar"; } });
if (!document.documentElement.requestFullscreen) $("opCheia").style.display = "none";
if (!gl) $("erro").textContent = "Este navegador não tem WebGL; use a versão clássica.";
requestAnimationFrame(desenha);
