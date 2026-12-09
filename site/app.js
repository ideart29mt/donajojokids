/* Dona Jojo Kids: loja (catálogo atualizado pelo robô em dados/) */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const app = $("#app");
  const POR_PAGINA = 40;
  const st = { cat: null, loja: {}, porId: new Map(), cats: new Map(), detalhes: new Map(), timers: [] };

  const brl = (v) => v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const nomeTam = (o) => Object.values(o || {}).join(" / ");
  const ordTam = (a, b) => { const x = parseFloat(a), y = parseFloat(b); return isNaN(x) || isNaN(y) ? String(a).localeCompare(String(b)) : x - y; };
  const img90 = (u) => String(u).replace("/1544939/", "/1544939/90_").replace("/90_180_", "/90_");
  const img180 = (u) => String(u).replace("/1544939/", "/1544939/180_").replace("/180_180_", "/180_");
  const avisar = (txt) => { const a = $("[data-aviso]"); a.textContent = txt; a.classList.add("on"); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove("on"), 2200); };
  const ico = {
    esq: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
    dir: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
    coracao: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-8.6C1.2 8.2 3.2 4.5 6.8 4.5c2 0 3.4 1.1 5.2 3 1.8-1.9 3.2-3 5.2-3 3.6 0 5.6 3.7 4 6.9C19 15.6 12 20 12 20z"/></svg>',
    regua: '<svg viewBox="0 0 24 24"><path d="m3 17 14-14 4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/></svg>',
    caminhao: '<svg viewBox="0 0 48 48"><path d="M4 12h24v20H4zM28 20h9l7 7v5H28z"/><circle cx="12" cy="35" r="4"/><circle cx="36" cy="35" r="4"/></svg>',
    relogio: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17"/><path d="M24 14v10l7 5"/></svg>',
    fita: '<svg viewBox="0 0 48 48"><path d="m6 32 26-26 10 10-26 26z"/><path d="m14 26 3 3M19 21l3 3M24 16l3 3"/></svg>',
    vestido: '<svg viewBox="0 0 48 48"><path d="M18 5v6l-3 7h18l-3-7V5M15 18 8 41h32l-7-23"/></svg>',
    zap: '<svg viewBox="0 0 48 48"><path d="M24 6a18 18 0 0 0-15.4 27.2L6 42l9-2.4A18 18 0 1 0 24 6z"/><path d="M17 18c1 6 6 11 12 12l2-3-4-2-2 2c-2-1-4-3-5-5l2-2-2-4z"/></svg>',
  };
  const rabiscos = [
    '<svg viewBox="0 0 60 60"><path d="M30 5l7 16 17 2-13 11 4 17-15-9-15 9 4-17L6 23l17-2z"/></svg>',
    '<svg viewBox="0 0 90 60"><path d="M20 50h52a14 14 0 0 0 0-28 20 20 0 0 0-38-6 15 15 0 0 0-14 34z"/></svg>',
    '<svg viewBox="0 0 60 60"><path d="M30 52S6 38 6 21a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 17-24 31-24 31z"/></svg>',
    '<svg viewBox="0 0 60 60"><path d="M30 4v52M4 30h52M12 12l36 36M48 12 12 48"/></svg>',
  ];

  async function json(caminho) {
    if (window.__DADOS && window.__DADOS[caminho]) return window.__DADOS[caminho];
    const r = await fetch("dados/" + caminho, { cache: caminho === "catalogo.json" ? "no-cache" : "default" });
    if (!r.ok) throw new Error(caminho + " " + r.status);
    return r.json();
  }
  const guarda = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const le = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? padrao; } catch { return padrao; } };

  // ------------------------------------------------------- favoritos e sacola
  const favs = new Set(le("djk_favs", []));
  function alternaFav(id) {
    favs.has(id) ? favs.delete(id) : favs.add(id);
    guarda("djk_favs", [...favs]); contaFav();
    $$(`[data-fav="${id}"]`).forEach((b) => b.classList.toggle("on", favs.has(id)));
    avisar(favs.has(id) ? "Adicionado aos favoritos 💖" : "Removido dos favoritos");
  }
  function contaFav() { const el = $("[data-qtd-fav]"); el.textContent = favs.size; el.hidden = !favs.size; }

  const sacola = {
    itens: le("djk_sacola", []),
    salvar() { guarda("djk_sacola", this.itens); contaSacola(); },
    add(item) {
      const ex = this.itens.find((i) => i.id === item.id && i.v === item.v);
      if (ex) ex.q = Math.min(ex.q + item.q, item.max || 99); else this.itens.push(item);
      this.salvar();
    },
    total() { return this.itens.reduce((s, i) => s + i.p * i.q, 0); },
  };
  function contaSacola() { $("[data-qtd-sacola]").textContent = sacola.itens.reduce((s, i) => s + i.q, 0); }
  function abrirSacola(on = true) {
    $("[data-sacola]").classList.toggle("on", on); $("[data-veu]").classList.toggle("on", on);
    $("[data-sacola]").setAttribute("aria-hidden", on ? "false" : "true");
    if (on) desenhaSacola();
  }
  const numeroZap = () => { const d = (st.loja.whatsapp_pedidos || "").replace(/\D/g, ""); return d && d.length <= 11 ? "55" + d : d; };

  function desenhaSacola(etapa = "itens") {
    const box = $("[data-sacola-itens]"), rod = $("[data-sacola-rodape]");
    if (!sacola.itens.length) {
      box.innerHTML = `<div class="vazio"><b>Ops! Seu carrinho está vazio</b><br><br><a class="btn-borda" href="#/c/${esc(destaque())}" data-acao="fechar-sacola">Ver vestidos</a></div>`;
      rod.innerHTML = ""; return;
    }
    box.innerHTML = sacola.itens.map((i, k) => `
      <div class="item">
        <a href="#/p/${i.id}"><img src="${esc(i.img)}" alt=""></a>
        <div><div class="n">${esc(i.n)}</div><div class="t">${i.t ? "Tamanho: " + esc(i.t) : ""}</div>
          <div class="t"><b>${brl(i.p)}</b></div><button class="rm" data-rm="${k}">remover</button></div>
        <div class="qtd-box"><button data-q="${k}:-1" aria-label="Menos">−</button><span>${i.q}</span><button data-q="${k}:1" aria-label="Mais">+</button></div>
      </div>`).join("");
    const zap = numeroZap();
    if (etapa === "itens") {
      rod.innerHTML = `<div class="linha-total"><span>Subtotal</span><span>${brl(sacola.total())}</span></div>
        <p class="nota">O frete é calculado e combinado ao finalizar o pedido.</p>
        <button class="btn-comprar" data-acao="finalizar">Finalizar pedido</button>`;
    } else {
      rod.innerHTML = `<form class="form-pedido" data-form-pedido>
          <input name="nome" required placeholder="Seu nome" autocomplete="name">
          <input name="cep" required placeholder="CEP de entrega" inputmode="numeric" autocomplete="postal-code">
          <textarea name="obs" rows="2" placeholder="Observações (opcional)"></textarea>
          <div class="linha-total"><span>Subtotal</span><span>${brl(sacola.total())}</span></div>
          <button class="btn-comprar" ${zap ? "" : "disabled"}>Enviar pedido pelo WhatsApp</button>
          <p class="nota">${zap ? "Você será levada ao nosso WhatsApp com o pedido pronto. Lá combinamos o frete e o pagamento." : "O pagamento online estará disponível em breve."}</p>
        </form>`;
    }
  }
  function enviarPedido(form) {
    const d = Object.fromEntries(new FormData(form));
    const linhas = sacola.itens.map((i) => `• ${i.q}x ${i.n}${i.t ? " | Tam. " + i.t : ""} | Cód. DJ${i.id}${i.v ? "-" + i.v : ""} | ${brl(i.p * i.q)}`);
    const txt = `Olá, Dona Jojo Kids! Quero fazer este pedido:\n\n${linhas.join("\n")}\n\nSubtotal: ${brl(sacola.total())}\nNome: ${d.nome}\nCEP: ${d.cep}${d.obs ? "\nObs.: " + d.obs : ""}`;
    window.open(`https://wa.me/${numeroZap()}?text=${encodeURIComponent(txt)}`, "_blank", "noopener");
  }

  // ------------------------------------------------------------------ dados
  const destaque = () => st.loja.categoria_destaque || "vestidos";
  const filhas = (s) => [...st.cats.values()].filter((c) => c.pai === s && c.q > 0).sort((a, b) => b.q - a.q);
  const daCat = (s) => st.cat.produtos.filter((p) => p.c.includes(s));
  const nomeCat = (s) => (st.cats.get(s) || {}).n || s;
  const ehVestido = (p) => /vestido/i.test(p.n) && !/faixa|saiote|an[aá]gua|tiara|la[cç]o\b|cinto|bolsa|coroa/i.test(p.n);
  const vestidos = () => daCat(destaque()).filter((p) => p.q > 0 && ehVestido(p));
  const fotoDe = (p) => p.i.replace("/180_", "/");
  const subPorNome = (re) => filhas(destaque()).find((c) => re.test(c.n));

  // ---------------------------------------------------------------- blocos
  function card(p) {
    const off = p.pd ? Math.round((1 - p.p / p.pd) * 100) : 0;
    const tams = (p.tm || []).slice().sort(ordTam).slice(0, 6);
    return `<div class="card">
      <a class="foto" href="#/p/${p.id}">
        ${off ? `<span class="off">${off}% OFF</span>` : ""}
        ${p.q > 0 && p.q <= 3 ? `<span class="ult">Últimas unidades</span>` : ""}
        <img src="${esc(p.i)}" alt="${esc(p.n)}" loading="lazy">${p.i2 ? `<img class="alt" src="${esc(p.i2)}" alt="" loading="lazy">` : ""}
      </a>
      <button class="fav ${favs.has(p.id) ? "on" : ""}" data-fav="${p.id}" aria-label="Favoritar">${ico.coracao}</button>
      <a href="#/p/${p.id}" class="nome">${esc(p.n)}</a>
      <div class="circulos">${tams.map((t) => `<i>${esc(t.length > 4 ? t.slice(0, 3) : t)}</i>`).join("")}</div>
      ${p.pd ? `<div class="de">${brl(p.pd)}</div>` : ""}
      <div class="preco">${brl(p.p)}</div>
      <a class="comprar" href="#/p/${p.id}">Comprar</a>
    </div>`;
  }

  function vitrine(titulo, lista, id, sub = "") {
    if (!lista.length) return "";
    return `<section class="cont"><div class="titulo"><h2>${esc(titulo)}</h2>${sub ? `<p>${sub}</p>` : ""}</div>
      <div class="vitrine" data-vitrine="${id}">
        <button class="seta esq" data-rola="-1" aria-label="Anteriores">${ico.esq}</button>
        <div class="trilho">${lista.map(card).join("")}</div>
        <button class="seta dir" data-rola="1" aria-label="Próximos">${ico.dir}</button>
        <div class="pontos"></div>
      </div></section>`;
  }
  function ativaVitrines() {
    $$("[data-vitrine]").forEach((v) => {
      const t = $(".trilho", v), pts = $(".pontos", v);
      const paginas = () => Math.max(1, Math.round(t.scrollWidth / t.clientWidth));
      const desenha = () => {
        const n = paginas(), atual = Math.round(t.scrollLeft / t.clientWidth);
        pts.innerHTML = n > 1 ? Array.from({ length: n }, (_, k) => `<button class="${k === atual ? "on" : ""}" data-pg="${k}" aria-label="Página ${k + 1}"></button>`).join("") : "";
      };
      $$("[data-rola]", v).forEach((b) => b.addEventListener("click", () => t.scrollBy({ left: +b.dataset.rola * t.clientWidth, behavior: "smooth" })));
      pts.addEventListener("click", (e) => { const b = e.target.closest("[data-pg]"); if (b) t.scrollTo({ left: +b.dataset.pg * t.clientWidth, behavior: "smooth" }); });
      t.addEventListener("scroll", () => { clearTimeout(t._t); t._t = setTimeout(desenha, 80); });
      desenha();
    });
  }

  function slider(slides) {
    return `<section class="slider" data-slider>
      <div class="slides">${slides.map((s, k) => `
        <div class="slide" aria-roledescription="slide" aria-label="${k + 1} de ${slides.length}">
          ${s.rabiscos.map((r, j) => `<span class="rabisco" style="${r}">${rabiscos[(k + j) % rabiscos.length]}</span>`).join("")}
          <div class="txt"><h2 class="chamada"><small>${s.pre}</small>${s.l1}<span>${s.l2}</span></h2>
            <p>${s.texto}</p><a class="btn-amarelo" href="${s.link}">Comprar</a></div>
          <div class="fotos">${s.fotos.map((p) => `<a href="#/p/${p.id}"><img src="${esc(fotoDe(p))}" alt="${esc(p.n)}" ${k ? 'loading="lazy"' : ""}></a>`).join("")}</div>
        </div>`).join("")}</div>
      <button class="seta esq" data-slide="-1" aria-label="Anterior">${ico.esq}</button>
      <button class="seta dir" data-slide="1" aria-label="Próximo">${ico.dir}</button>
      <div class="pontos">${slides.map((_, k) => `<button data-ir="${k}" aria-label="Slide ${k + 1}"></button>`).join("")}</div>
    </section>`;
  }
  function ativaSlider() {
    const sl = $("[data-slider]"); if (!sl) return;
    const faixa = $(".slides", sl), n = faixa.children.length; let i = 0;
    const vai = (k) => { i = (k + n) % n; faixa.style.transform = `translateX(-${i * 100}%)`; $$(".pontos button", sl).forEach((b, j) => b.classList.toggle("on", j === i)); };
    const auto = () => { clearInterval(sl._t); sl._t = setInterval(() => vai(i + 1), 6000); st.timers.push(sl._t); };
    $$("[data-slide]", sl).forEach((b) => b.addEventListener("click", () => { vai(i + +b.dataset.slide); auto(); }));
    $$("[data-ir]", sl).forEach((b) => b.addEventListener("click", () => { vai(+b.dataset.ir); auto(); }));
    let x0 = null;
    sl.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
    sl.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) { vai(i + (dx < 0 ? 1 : -1)); auto(); } x0 = null; });
    vai(0); auto();
  }

  function banner(cls, l1, l2, link, p) {
    return `<a class="banner ${cls}" href="${link}">
      <span class="rabisco" style="width:70px;height:70px;left:24px;bottom:24px">${rabiscos[cls === "b2" ? 1 : 0]}</span>
      <div class="txt"><h3>${l1}<span>${l2}</span></h3><span class="btn-pilula">Garantir</span></div>
      <div class="foto">${p ? `<img src="${esc(fotoDe(p))}" alt="${esc(p.n)}" loading="lazy">` : ""}</div></a>`;
  }

  function menu() {
    const d = destaque();
    const raiz = [...st.cats.values()].filter((c) => !c.pai && c.q > 0).sort((a, b) => (a.s === d ? -1 : b.s === d ? 1 : b.q - a.q));
    const itens = [`<div class="mitem"><a href="#/novidades">Lançamentos</a></div>`]
      .concat(raiz.slice(0, 8).map((c) => {
        const subs = filhas(c.s);
        return `<div class="mitem ${c.s === d ? "destaque" : ""}"><a href="#/c/${c.s}">${esc(c.n)}</a>${subs.length ? `<div class="sub">${subs.map((x) => `<a href="#/c/${x.s}">${esc(x.n)}</a>`).join("")}</div>` : ""}</div>`;
      }))
      .concat([`<div class="mitem"><a href="#/promocoes">Promoções</a></div>`]);
    $("[data-menu]").innerHTML = itens.join("");
    $("[data-rodape-cats]").innerHTML = raiz.slice(0, 7).map((c) => `<li><a href="#/c/${c.s}">${esc(c.n)}</a></li>`).join("");
  }

  // ----------------------------------------------------------------- páginas
  function paginaInicio() {
    const v = vestidos();
    const porEstoque = v.slice().sort((a, b) => b.q - a.q);
    const longos = subPorNome(/long/i), tema = subPorNome(/tem[aá]t/i), rendas = subPorNome(/renda|lis/i);
    const deSub = (c) => (c ? daCat(c.s).filter((p) => p.q > 0 && ehVestido(p)).sort((a, b) => b.q - a.q) : []);
    const ofertas = v.filter((p) => p.pd).sort((a, b) => (1 - b.p / b.pd) - (1 - a.p / a.pd));
    const maxOff = ofertas.length ? Math.round((1 - ofertas[0].p / ofertas[0].pd) * 100) : 0;
    const usados = new Set();
    const pega = (lista, n) => { const r = []; for (const p of lista) { if (!usados.has(p.id)) { r.push(p); usados.add(p.id); } if (r.length === n) break; } return r; };
    const posR = ["left:4%;top:9%;width:62px;height:62px", "left:38%;bottom:7%;width:84px;height:56px", "right:3%;top:12%;width:70px;height:70px"];
    const slides = [
      { pre: "Coleção festa", l1: "Vestidos", l2: "de festa", texto: `São ${v.length.toLocaleString("pt-BR")} modelos com pronta entrega, para aniversários, batizados e casamentos.`, link: `#/c/${destaque()}`, fotos: pega(porEstoque, 3), rabiscos: posR },
      longos && { pre: "Daminhas e formaturas", l1: "Vestidos", l2: "longos", texto: "Tule com brilho, rendas e pérolas para entrar na cerimônia como uma princesa.", link: `#/c/${longos.s}`, fotos: pega(deSub(longos), 3), rabiscos: posR },
      ofertas.length && { pre: `Até ${maxOff}% off`, l1: "Ofertas", l2: "especiais", texto: "Vestidos selecionados com preço especial enquanto durar o estoque.", link: "#/promocoes", fotos: pega(ofertas, 3), rabiscos: posR },
    ].filter((s) => s && s.fotos.length);

    const sizes = ["1", "2", "3", "4", "6", "8", "10", "12", "14", "16"].filter((t) => v.some((p) => (p.tm || []).includes(t)));
    const calc = daCat("calcados").filter((p) => p.q > 0), aces = daCat("acessorios").filter((p) => p.q > 0);
    const novos = v.slice().sort((a, b) => b.ord - a.ord);

    app.innerHTML = `
      ${slider(slides)}
      <section class="beneficios"><div class="cont">
        <div class="beneficio">${ico.caminhao}<b>Envio para todo Brasil</b><span>frete combinado no pedido</span></div>
        <div class="beneficio">${ico.relogio}<b>Pronta entrega</b><span>estoque atualizado a cada hora</span></div>
        <div class="beneficio">${ico.vestido}<b>${v.length >= 100 ? "+" + Math.floor(v.length / 100) * 100 : v.length} vestidos</b><span>festas, daminhas e formaturas</span></div>
        <div class="beneficio">${ico.fita}<b>Tabela de medidas</b><span>nas fotos de cada produto</span></div>
        <div class="beneficio">${ico.zap}<b>Atendimento</b><span>direto pelo WhatsApp</span></div>
      </div></section>
      ${sizes.length ? `<section class="cont"><div class="titulo"><h2>Compre por Tamanho</h2></div>
        <div class="tamanhos">${sizes.map((t) => `<a href="#/tamanho/${t}">${t}</a>`).join("")}</div></section>` : ""}
      <section class="cont"><div class="banners">
        ${longos ? banner("b1", "Vestidos", "longos", `#/c/${longos.s}`, deSub(longos)[3]) : ""}
        ${tema ? banner("b2", "Vestidos", "temáticos", `#/c/${tema.s}`, deSub(tema)[0]) : ""}
      </div></section>
      ${vitrine("Favoritos das Mamães", pega(porEstoque, 15), "fav")}
      <section class="cont"><div class="banners">
        ${rendas ? banner("b1", "Rendas", "e pérolas", `#/c/${rendas.s}`, deSub(rendas)[2]) : ""}
        ${calc.length ? banner("b2", "Sapatinhos", "de festa", "#/c/calcados", calc.find((p) => /sapat/i.test(p.n)) || calc[0]) : ""}
      </div></section>
      ${vitrine("Novidades Incríveis", pega(novos, 15), "novos")}
      ${ofertas.length ? vitrine("Ofertas", pega(ofertas, 15), "ofertas") : ""}
      ${aces.length ? vitrine("Complete o look", aces.slice(0, 15), "aces", "Tiaras, laços, saiotes e acessórios") : ""}`;
    ativaSlider(); ativaVitrines();
  }

  function paginaLista(titulo, lista, { slug = null, trilha = [] } = {}) {
    const q = new URLSearchParams(location.hash.split("?")[1] || "");
    const tam = q.get("tam") || "", ord = q.get("ord") || "rel", pg = +q.get("pg") || 1;
    let itens = lista.filter((p) => p.q > 0);
    if (tam) itens = itens.filter((p) => (p.tm || []).includes(tam));
    if (ord === "menor") itens.sort((a, b) => a.p - b.p);
    else if (ord === "maior") itens.sort((a, b) => b.p - a.p);
    else if (ord === "novos") itens.sort((a, b) => b.ord - a.ord);
    else if (ord === "oferta") itens.sort((a, b) => (b.pd ? 1 - b.p / b.pd : 0) - (a.pd ? 1 - a.p / a.pd : 0));
    const tamanhos = [...new Set(lista.flatMap((p) => p.tm || []))].filter((t) => t.length <= 4).sort(ordTam);
    const pai = slug && (st.cats.get(slug) || {}).pai;
    const subs = slug ? (filhas(slug).length ? filhas(slug) : pai ? filhas(pai) : []) : [];
    const link = (mud) => { const n = new URLSearchParams(q); Object.entries(mud).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); return location.hash.split("?")[0] + (n.toString() ? "?" + n : ""); };
    app.innerHTML = `<div class="cont">
      ${trilhaHtml(trilha, titulo)}
      <div class="lista">
        <aside class="lateral" data-lateral>
          ${subs.length ? `<div class="bloco"><h4>Categorias</h4>${subs.map((c) => `<a class="sub ${c.s === slug ? "on" : ""}" href="#/c/${c.s}">${esc(c.n)} (${c.q})</a>`).join("")}</div>` : ""}
          ${tamanhos.length ? `<div class="bloco"><h4>Tamanho</h4><div class="circulos">${tamanhos.map((t) => `<a class="${t === tam ? "on" : ""}" href="${link({ tam: t === tam ? "" : t, pg: "" })}">${esc(t)}</a>`).join("")}</div></div>` : ""}
        </aside>
        <div>
          <div class="lista-topo"><div><h1>${esc(titulo)}</h1><span class="n">${itens.length.toLocaleString("pt-BR")} produtos</span></div>
            <div style="display:flex;gap:10px;align-items:center">
              <button class="btn-borda filtro-mobile" data-acao="filtros">Filtrar</button>
              <select data-ordem aria-label="Ordenar">${[["rel", "Mais relevantes"], ["novos", "Lançamentos"], ["menor", "Menor preço"], ["maior", "Maior preço"], ["oferta", "Maiores descontos"]].map(([v, t]) => `<option value="${v}" ${v === ord ? "selected" : ""}>${t}</option>`).join("")}</select>
            </div></div>
          ${itens.length ? `<div class="grade">${itens.slice(0, pg * POR_PAGINA).map(card).join("")}</div>` : `<div class="vazio">Nenhum produto encontrado.</div>`}
          ${itens.length > pg * POR_PAGINA ? `<div class="mais"><a class="btn-borda" href="${link({ pg: pg + 1 })}">Carregar mais produtos</a></div>` : ""}
        </div>
      </div></div>`;
    $("[data-ordem]").addEventListener("change", (e) => { location.hash = link({ ord: e.target.value === "rel" ? "" : e.target.value, pg: "" }); });
  }

  function trilhaHtml(slugs, atual) {
    return `<div class="trilha"><a href="#/">Início</a>${slugs.map((s) => ` / <a href="#/c/${s}">${esc(nomeCat(s))}</a>`).join("")}${atual ? ` / ${esc(atual)}` : ""}</div>`;
  }

  async function paginaProduto(id) {
    const resumo = st.porId.get(id);
    if (!resumo) { app.innerHTML = `<div class="cont vazio">Produto indisponível no momento.<br><br><a class="btn-borda" href="#/c/${destaque()}">Ver vestidos</a></div>`; return; }
    app.innerHTML = `<div class="carregando">Carregando…</div>`;
    let p = st.detalhes.get(id);
    if (!p) { p = await json(`p/${id}.json`); st.detalhes.set(id, p); }
    const vs = (p.vs || []).slice().sort((a, b) => ordTam(nomeTam(a.o), nomeTam(b.o)));
    let escolhida = vs.length === 1 && vs[0].q > 0 ? vs[0] : null, qtd = 1, atual = 0;
    const midias = p.img.map((u) => ({ t: "img", u })).concat((p.vid || []).map((v) => ({ t: "vid", u: v })));
    const opcaoNome = vs.length ? Object.keys(vs[0].o)[0] || "Tamanho" : "";
    document.title = `${p.n} | Dona Jojo Kids`;
    const t = p.t || [];

    app.innerHTML = `<div class="cont">${trilhaHtml(t)}
      <div class="produto">
        <div class="miniaturas">${midias.map((m, k) => `<button data-midia="${k}" aria-label="Mídia ${k + 1}">${m.t === "img" ? `<img src="${esc(img90(m.u))}" alt="" loading="lazy">` : `<span class="play">▶</span>`}</button>`).join("")}</div>
        <div class="foto-grande" data-foto></div>
        <div class="det">
          <h1>${esc(p.n)} <small>(Cód. DJ${esc(p.id)})</small></h1>
          <div class="preco-box"><span class="de" data-de></span><span class="preco" data-preco></span></div>
          ${vs.length ? `<div class="rotulo">${esc(opcaoNome)}: <span data-tam-nome></span></div>
            <div class="opcoes">${vs.map((v, k) => `<button data-var="${k}" ${v.q > 0 ? "" : "disabled title='Esgotado'"}>${esc(nomeTam(v.o))}</button>`).join("")}</div>
            <div class="estq" data-estq></div>` : `<div class="estq">${p.q > 0 ? (p.q <= 3 ? "Últimas unidades!" : "") : "Esgotado"}</div>`}
          ${p.img.length > 1 ? `<button class="btn-medidas" data-acao="medidas">${ico.regua} Ver tabela de medidas</button>` : ""}
          <div class="compra">
            <button class="btn-comprar" data-add ${!vs.length && p.q <= 0 ? "disabled" : ""}>Comprar</button>
            <div class="qtd-box"><button data-qtd="-1" aria-label="Menos">−</button><span data-qtd-v>1</span><button data-qtd="1" aria-label="Mais">+</button></div>
          </div>
          <div class="caixa"><b>Escolha pelo tamanho, não pela idade.</b><br>Compare as medidas da criança com a tabela que está nas fotos do produto.</div>
          <button class="btn-fav ${favs.has(p.id) ? "on" : ""}" data-fav="${p.id}">${ico.coracao} Adicionar aos favoritos</button>
        </div>
      </div>
      ${p.d ? `<section class="descricao"><h2>Descrição</h2>${p.d}</section>` : ""}
    </div>
    ${relacionados(p)}`;
    ativaVitrines();

    const foto = $("[data-foto]");
    const mostra = (k) => {
      atual = (k + midias.length) % midias.length; const m = midias[atual];
      foto.innerHTML = (m.t === "img" ? `<img src="${esc(m.u)}" alt="${esc(p.n)}">` : `<iframe src="https://www.youtube-nocookie.com/embed/${esc(m.u)}" allowfullscreen title="Vídeo do produto"></iframe>`)
        + (midias.length > 1 ? `<button class="seta esq" data-foto-seta="-1" aria-label="Anterior">${ico.esq}</button><button class="seta dir" data-foto-seta="1" aria-label="Próxima">${ico.dir}</button>` : "");
      $$("[data-midia]").forEach((b) => b.classList.toggle("on", +b.dataset.midia === atual));
    };
    mostra(0);
    foto.addEventListener("click", (e) => { const b = e.target.closest("[data-foto-seta]"); if (b) mostra(atual + +b.dataset.fotoSeta); });
    const preco = () => {
      const v = escolhida || vs[0];
      $("[data-preco]").textContent = brl(v ? v.p : p.p);
      $("[data-de]").textContent = (v ? v.pd : p.pd) ? brl(v ? v.pd : p.pd) : "";
      $("[data-qtd-v]").textContent = qtd;
      if ($("[data-estq]")) $("[data-estq]").textContent = escolhida && escolhida.q <= 3 ? `Só ${escolhida.q} ${escolhida.q === 1 ? "unidade" : "unidades"} neste tamanho!` : "";
      if ($("[data-tam-nome]")) $("[data-tam-nome]").textContent = escolhida ? nomeTam(escolhida.o) : "selecione";
      return escolhida ? escolhida.q : vs.length ? 0 : p.q;
    };
    preco();
    $$("[data-midia]").forEach((b) => b.addEventListener("click", () => mostra(+b.dataset.midia)));
    $$("[data-var]").forEach((b) => b.addEventListener("click", () => {
      escolhida = vs[+b.dataset.var]; qtd = 1;
      $$("[data-var]").forEach((x) => x.classList.toggle("on", x === b)); preco();
    }));
    $$("[data-qtd]").forEach((b) => b.addEventListener("click", () => { const lim = preco() || 1; qtd = Math.max(1, Math.min(lim, qtd + +b.dataset.qtd)); preco(); }));
    const med = $("[data-acao=medidas]");
    if (med) med.addEventListener("click", () => { mostra(p.img.length - 1); foto.scrollIntoView({ behavior: "smooth", block: "center" }); });
    $("[data-add]").addEventListener("click", () => {
      if (vs.length && !escolhida) { avisar(`Selecione o ${opcaoNome.toLowerCase()}`); return; }
      const v = escolhida;
      sacola.add({ id: p.id, v: v ? v.v : "", n: p.n, t: v ? nomeTam(v.o) : "", p: v ? v.p : p.p, q: qtd, max: v ? v.q : p.q, img: img180(p.img[0]) });
      avisar("Produto adicionado ao carrinho 💖"); abrirSacola(true);
    });
  }

  function relacionados(p) {
    const ultima = (p.t || [])[(p.t || []).length - 1];
    if (!ultima) return "";
    return vitrine("Você também vai amar", daCat(ultima).filter((x) => x.id !== p.id && x.q > 0).slice(0, 15), "rel");
  }

  function paginaComoComprar() {
    app.innerHTML = `<div class="cont">${trilhaHtml([], "Como comprar")}<div class="pagina-texto"><h1>Como comprar</h1><ol>
      <li>Escolha o produto e o <b>tamanho</b>, comparando as medidas da criança com a tabela nas fotos.</li>
      <li>Clique em <b>Comprar</b> e confira o carrinho.</li>
      <li>Em <b>Finalizar pedido</b>, informe seu nome e CEP. O pedido segue pronto para o nosso WhatsApp.</li>
      <li>Pelo WhatsApp confirmamos a disponibilidade, o frete e a forma de pagamento.</li></ol></div></div>`;
  }

  // --------------------------------------------------------------- roteador
  async function rota() {
    st.timers.forEach(clearInterval); st.timers = [];
    const [caminho] = location.hash.replace(/^#/, "").split("?");
    const partes = caminho.split("/").filter(Boolean).map(decodeURIComponent);
    $("[data-menu]").classList.remove("on");
    document.title = "Dona Jojo Kids | Vestidos infantis para festas, daminhas e formaturas";
    try {
      if (partes[0] === "p") await paginaProduto(partes[1]);
      else if (partes[0] === "c") {
        const s = partes.slice(1).join("/");
        const anc = []; let x = (st.cats.get(s) || {}).pai; while (x) { anc.unshift(x); x = (st.cats.get(x) || {}).pai; }
        paginaLista(nomeCat(s), daCat(s), { slug: s, trilha: anc });
        document.title = `${nomeCat(s)} | Dona Jojo Kids`;
      } else if (partes[0] === "busca") {
        const termo = partes.slice(1).join("/"); const t = norm(termo).split(/\s+/).filter(Boolean);
        paginaLista(`Busca: ${termo}`, st.cat.produtos.filter((p) => { const n = norm(p.n); return t.every((w) => n.includes(w)); }));
      } else if (partes[0] === "tamanho") paginaLista(`Tamanho ${partes[1]}`, st.cat.produtos.filter((p) => (p.tm || []).includes(partes[1])).sort((a, b) => ehVestido(b) - ehVestido(a)));
      else if (partes[0] === "novidades") paginaLista("Lançamentos", st.cat.produtos.slice().sort((a, b) => b.ord - a.ord).slice(0, 200));
      else if (partes[0] === "promocoes") paginaLista("Promoções", st.cat.produtos.filter((p) => p.pd));
      else if (partes[0] === "favoritos") paginaLista("Meus favoritos", st.cat.produtos.filter((p) => favs.has(p.id)));
      else if (partes[0] === "como-comprar") paginaComoComprar();
      else paginaInicio();
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="cont vazio">Não foi possível carregar esta página. Tente novamente.</div>`;
    }
    if (!location.hash.includes("pg=")) window.scrollTo(0, 0);
    $$(".menu .mitem").forEach((el) => { const a = $("a", el); el.classList.toggle("ativo", location.hash.split("?")[0] === a.getAttribute("href")); });
  }

  // ------------------------------------------------------------------ início
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-acao]");
    if (a) {
      const acao = a.dataset.acao;
      if (acao === "sacola") abrirSacola(true);
      if (acao === "fechar-sacola") abrirSacola(false);
      if (acao === "menu") $("[data-menu]").classList.toggle("on");
      if (acao === "finalizar") desenhaSacola("dados");
      if (acao === "filtros") $("[data-lateral]").classList.toggle("on");
    }
    if (e.target.matches("[data-veu]")) abrirSacola(false);
    const fav = e.target.closest("[data-fav]");
    if (fav) { e.preventDefault(); alternaFav(fav.dataset.fav); }
    const rm = e.target.closest("[data-rm]");
    if (rm) { sacola.itens.splice(+rm.dataset.rm, 1); sacola.salvar(); desenhaSacola(); }
    const q = e.target.closest("[data-q]");
    if (q) { const [k, d] = q.dataset.q.split(":").map(Number); const i = sacola.itens[k]; i.q = Math.max(1, Math.min(i.max || 99, i.q + d)); sacola.salvar(); desenhaSacola(); }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.matches("[data-busca]")) { e.preventDefault(); const t = e.target.q.value.trim(); if (t) location.hash = "#/busca/" + encodeURIComponent(t); }
    if (e.target.matches("[data-form-pedido]")) { e.preventDefault(); enviarPedido(e.target); }
  });
  window.addEventListener("hashchange", rota);

  (async () => {
    $("[data-ano]").textContent = new Date().getFullYear();
    contaSacola(); contaFav();
    try {
      [st.cat, st.loja] = await Promise.all([json("catalogo.json"), json("loja.json").catch(() => ({}))]);
    } catch (e) {
      app.innerHTML = `<div class="cont vazio">A loja está sendo atualizada. Volte em alguns minutos.</div>`; return;
    }
    st.cat.produtos.forEach((p) => st.porId.set(p.id, p));
    st.cat.categorias.forEach((c) => st.cats.set(c.s, c));
    sacola.itens = sacola.itens.filter((i) => st.porId.has(i.id)); sacola.salvar();
    const zap = numeroZap();
    $$("[data-link-zap]").forEach((a) => { if (zap) a.href = `https://wa.me/${zap}`; else a.hidden = true; });
    if (zap) $("[data-contato]").innerHTML = `WhatsApp: <a href="https://wa.me/${zap}" style="color:var(--rosa);font-weight:700">${esc(st.loja.whatsapp_pedidos)}</a>`;
    menu();
    rota();
  })();
})();
