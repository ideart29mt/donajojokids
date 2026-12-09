/* Dona Jojo Kids: loja (catálogo atualizado pelo robô em dados/) */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const POR_PAGINA = 48;
  const st = { cat: null, loja: {}, porId: new Map(), cats: new Map(), detalhes: new Map() };

  const brl = (v) => v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const nomeTam = (o) => Object.values(o || {}).join(" / ");
  const avisar = (txt) => { const a = $("[data-aviso]"); a.textContent = txt; a.classList.add("on"); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove("on"), 2200); };
  const ordTam = (a, b) => { const x = parseFloat(a), y = parseFloat(b); return isNaN(x) || isNaN(y) ? String(a).localeCompare(String(b)) : x - y; };

  async function json(caminho) {
    if (window.__DADOS && window.__DADOS[caminho]) return window.__DADOS[caminho];
    const r = await fetch("dados/" + caminho, { cache: caminho === "catalogo.json" ? "no-cache" : "default" });
    if (!r.ok) throw new Error(caminho + " " + r.status);
    return r.json();
  }

  // ------------------------------------------------------------- sacola
  const sacola = {
    itens: (() => { try { return JSON.parse(localStorage.getItem("djk_sacola") || "[]"); } catch { return []; } })(),
    salvar() { try { localStorage.setItem("djk_sacola", JSON.stringify(this.itens)); } catch {} contaSacola(); },
    add(item) {
      const ex = this.itens.find((i) => i.id === item.id && i.v === item.v);
      if (ex) ex.q = Math.min(ex.q + item.q, item.max || 99); else this.itens.push(item);
      this.salvar();
    },
    total() { return this.itens.reduce((s, i) => s + i.p * i.q, 0); },
  };
  function contaSacola() { $("[data-qtd-sacola]").textContent = sacola.itens.reduce((s, i) => s + i.q, 0); }

  function abrirSacola(on = true) {
    $("[data-sacola]").classList.toggle("on", on);
    $("[data-veu]").classList.toggle("on", on);
    $("[data-sacola]").setAttribute("aria-hidden", on ? "false" : "true");
    if (on) desenhaSacola();
  }

  function desenhaSacola(etapa = "itens") {
    const box = $("[data-sacola-itens]"), rod = $("[data-sacola-rodape]");
    if (!sacola.itens.length) {
      box.innerHTML = `<div class="vazio">Sua sacola está vazia.<br><br><a class="btn" href="#/c/${esc(destaque())}">Ver vestidos</a></div>`;
      rod.innerHTML = ""; return;
    }
    box.innerHTML = sacola.itens.map((i, k) => `
      <div class="item">
        <a href="#/p/${i.id}"><img src="${esc(i.img)}" alt=""></a>
        <div><div class="n">${esc(i.n)}</div><div class="t">${i.t ? "Tamanho: " + esc(i.t) : ""}</div>
          <div class="t">${brl(i.p)}</div><button class="rm" data-rm="${k}">remover</button></div>
        <div class="qtd-box"><button data-q="${k}:-1" aria-label="Menos">−</button><span>${i.q}</span><button data-q="${k}:1" aria-label="Mais">+</button></div>
      </div>`).join("");
    const zap = numeroZap();
    if (etapa === "itens") {
      rod.innerHTML = `<div class="linha-total"><span>Subtotal</span><span>${brl(sacola.total())}</span></div>
        <p class="nota">O frete é calculado e combinado ao finalizar o pedido.</p>
        <button class="btn" data-acao="finalizar">Finalizar pedido</button>`;
    } else {
      rod.innerHTML = `<form class="form-pedido" data-form-pedido>
          <input name="nome" required placeholder="Seu nome" autocomplete="name">
          <input name="cep" required placeholder="CEP de entrega" inputmode="numeric" autocomplete="postal-code">
          <textarea name="obs" rows="2" placeholder="Observações (opcional)"></textarea>
          <div class="linha-total"><span>Subtotal</span><span>${brl(sacola.total())}</span></div>
          <button class="btn" ${zap ? "" : "disabled"}>Enviar pedido pelo WhatsApp</button>
          ${zap ? `<p class="nota">Você será levada ao WhatsApp da loja com o pedido pronto. Lá combinamos o frete e o pagamento.</p>`
                : `<p class="nota">O pagamento online estará disponível em breve.</p>`}
        </form>`;
    }
  }

  function enviarPedido(form) {
    const d = Object.fromEntries(new FormData(form));
    const linhas = sacola.itens.map((i) => `• ${i.q}x ${i.n}${i.t ? " | Tam. " + i.t : ""} | Cód. DJ${i.id}${i.v ? "-" + i.v : ""} | ${brl(i.p * i.q)}`);
    const txt = `Olá, Dona Jojo Kids! Quero fazer este pedido:\n\n${linhas.join("\n")}\n\nSubtotal: ${brl(sacola.total())}\nNome: ${d.nome}\nCEP: ${d.cep}${d.obs ? "\nObs.: " + d.obs : ""}`;
    const zap = numeroZap();
    window.open(`https://wa.me/${zap}?text=${encodeURIComponent(txt)}`, "_blank", "noopener");
  }

  // -------------------------------------------------------------- dados
  // número do WhatsApp com DDI 55 do Brasil
  const numeroZap = () => { const d = (st.loja.whatsapp_pedidos || "").replace(/\D/g, ""); return d && d.length <= 11 ? "55" + d : d; };
  const destaque = () => st.loja.categoria_destaque || "vestidos";
  const filhas = (s) => [...st.cats.values()].filter((c) => c.pai === s && c.q > 0).sort((a, b) => b.q - a.q);
  const daCat = (s) => st.cat.produtos.filter((p) => p.c.includes(s));
  // só vestidos de verdade (o fornecedor também põe faixas, saiotes e acessórios na categoria)
  const ehVestido = (p) => /vestido/i.test(p.n) && !/faixa|saiote|an[aá]gua|tiara|la[cç]o\b|cinto|bolsa|coroa/i.test(p.n);
  const nomeCat = (s) => (st.cats.get(s) || {}).n || s;

  function card(p) {
    const etq = [];
    if (p.pd) etq.push(`<b>-${Math.round((1 - p.p / p.pd) * 100)}%</b>`);
    if (p.q > 0 && p.q <= 3) etq.push(`<b class="ult">Últimas unidades</b>`);
    if (p.v) etq.push(`<b class="az">Vídeo</b>`);
    const tams = (p.tm || []).slice().sort(ordTam).slice(0, 7);
    return `<a class="card" href="#/p/${p.id}">
      <div class="foto"><div class="etq">${etq.join("")}</div>
        <img src="${esc(p.i)}" alt="${esc(p.n)}" loading="lazy">${p.i2 ? `<img class="alt" src="${esc(p.i2)}" alt="" loading="lazy">` : ""}</div>
      <div class="info"><div class="nome">${esc(p.n)}</div>
        <div class="precos"><span class="preco">${brl(p.p)}</span>${p.pd ? `<span class="de">${brl(p.pd)}</span>` : ""}</div>
        ${tams.length ? `<div class="tams">${tams.map((t) => `<i>${esc(t)}</i>`).join("")}</div>` : ""}</div></a>`;
  }

  function menu() {
    const d = destaque();
    const raiz = [...st.cats.values()].filter((c) => !c.pai && c.q > 0).sort((a, b) => (a.s === d ? -1 : b.s === d ? 1 : b.q - a.q));
    $("[data-menu]").innerHTML = `<a href="#/">Início</a>` + raiz.map((c) => `<a href="#/c/${c.s}" class="${c.s === d ? "destaque" : ""}">${esc(c.n)}</a>`).join("");
  }

  // ------------------------------------------------------------- páginas
  function paginaInicio() {
    const d = destaque();
    const vest = daCat(d).filter((p) => p.q > 0 && ehVestido(p));
    const melhores = vest.slice().sort((a, b) => b.q - a.q);
    const fotosHero = melhores.slice(0, 3);
    const subs = filhas(d);
    const outras = [...st.cats.values()].filter((c) => !c.pai && c.s !== d && c.q > 0).sort((a, b) => b.q - a.q);
    const capa = (s) => { const l = daCat(s); const p = l.find((x) => x.q > 0 && ehVestido(x)) || l.find((x) => x.q > 0) || l[0]; return p ? p.i : ""; };
    const promos = vest.filter((p) => p.pd).slice(0, 16);
    const novos = vest.slice().sort((a, b) => b.ord - a.ord).slice(0, 16);

    app.innerHTML = `
      <section class="hero"><div class="hero-in">
        <div><h1>Vestidos que viram <span>memória</span> de festa</h1>
          <p>Daminhas, aniversários, formaturas e temas encantados. São ${vest.length.toLocaleString("pt-BR")} modelos com pronta entrega, do 1 ao 16.</p>
          <p style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn" href="#/c/${d}">Ver todos os vestidos</a>
          ${subs[0] ? `<a class="btn sec" href="#/c/${subs[0].s}">${esc(subs[0].n)}</a>` : ""}</p></div>
        <div class="hero-fotos">${fotosHero.map((p) => `<a href="#/p/${p.id}"><img src="${esc(p.i)}" alt="${esc(p.n)}"></a>`).join("")}</div>
      </div></section>
      <div class="selos">
        <div class="selo"><b>👗</b> Especialistas em vestidos de festa</div>
        <div class="selo"><b>📏</b> Tabela de medidas em cada produto</div>
        <div class="selo"><b>🚚</b> Enviamos para todo o Brasil</div>
      </div>
      <div class="cont">
        ${subs.length ? `<section class="secao"><div class="secao-cab"><h2>Escolha o estilo do vestido<small>Do batizado à formatura</small></h2><a class="ver-tudo" href="#/c/${d}">Ver todos →</a></div>
          <div class="tiles">${subs.map((c) => `<a class="tile" href="#/c/${c.s}"><img src="${esc(capa(c.s))}" alt="" loading="lazy"><span>${esc(c.n)}<em>${c.q} modelos</em></span></a>`).join("")}</div></section>` : ""}
        <section class="secao"><div class="secao-cab"><h2>Vestidos queridinhos<small>Os modelos com mais tamanhos disponíveis</small></h2><a class="ver-tudo" href="#/c/${d}">Ver mais →</a></div>
          <div class="trilho">${melhores.slice(0, 16).map(card).join("")}</div></section>
        <section class="secao faixa-vestidos"><div><h2>Daminhas e formaturas</h2><p>Vestidos longos, rendas, pérolas e tule com brilho.</p></div>
          <a class="btn" href="#/c/${(subs.find((c) => /long/i.test(c.n)) || subs[0] || { s: d }).s}">Quero ver</a></section>
        ${novos.length ? `<section class="secao"><div class="secao-cab"><h2>Novidades em vestidos</h2></div><div class="trilho">${novos.map(card).join("")}</div></section>` : ""}
        ${promos.length ? `<section class="secao"><div class="secao-cab"><h2>Vestidos em oferta</h2></div><div class="trilho">${promos.map(card).join("")}</div></section>` : ""}
        <section class="secao"><div class="secao-cab"><h2>Complete o look</h2></div>
          <div class="tiles">${outras.map((c) => `<a class="tile" href="#/c/${c.s}"><img src="${esc(capa(c.s))}" alt="" loading="lazy"><span>${esc(c.n)}<em>${c.q} produtos</em></span></a>`).join("")}</div></section>
      </div>`;
  }

  function paginaLista(titulo, lista, { slug = null, trilha = "" } = {}) {
    const q = new URLSearchParams(location.hash.split("?")[1] || "");
    const tam = q.get("tam") || "", ord = q.get("ord") || "rel", pg = +q.get("pg") || 1;
    let itens = lista.slice();
    if (q.get("disp") !== "todos") itens = itens.filter((p) => p.q > 0);
    if (tam) itens = itens.filter((p) => (p.tm || []).includes(tam));
    if (ord === "menor") itens.sort((a, b) => a.p - b.p);
    else if (ord === "maior") itens.sort((a, b) => b.p - a.p);
    else if (ord === "novos") itens.sort((a, b) => b.ord - a.ord);
    else if (ord === "oferta") itens.sort((a, b) => (b.pd ? 1 - b.p / b.pd : 0) - (a.pd ? 1 - a.p / a.pd : 0));
    const tamanhos = [...new Set(lista.flatMap((p) => p.tm || []))].sort(ordTam);
    const subs = slug ? filhas(slug) : [];
    const link = (mud) => { const n = new URLSearchParams(q); Object.entries(mud).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); return location.hash.split("?")[0] + (n.toString() ? "?" + n : ""); };
    app.innerHTML = `<div class="cont">
      <div class="cab-lista">${trilha}<h1>${esc(titulo)}</h1>
        ${subs.length ? `<div class="chips">${subs.map((c) => `<a class="chip" href="#/c/${c.s}">${esc(c.n)}</a>`).join("")}</div>` : ""}</div>
      <div class="filtros">
        <strong>${itens.length.toLocaleString("pt-BR")} produtos</strong>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          ${tamanhos.length ? `<label>Tamanho <select data-filtro="tam"><option value="">Todos</option>${tamanhos.map((t) => `<option ${t === tam ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` : ""}
          <label>Ordenar <select data-filtro="ord">
            ${[["rel", "Destaques"], ["novos", "Novidades"], ["menor", "Menor preço"], ["maior", "Maior preço"], ["oferta", "Maiores descontos"]].map(([v, t]) => `<option value="${v}" ${v === ord ? "selected" : ""}>${t}</option>`).join("")}
          </select></label></div></div>
      ${itens.length ? `<div class="grade">${itens.slice(0, pg * POR_PAGINA).map(card).join("")}</div>` : `<div class="vazio">Nenhum produto encontrado com esses filtros.</div>`}
      ${itens.length > pg * POR_PAGINA ? `<div class="mais"><a class="btn sec" href="${link({ pg: pg + 1 })}" data-manter-rolagem>Carregar mais produtos</a></div>` : ""}
    </div>`;
    app.querySelectorAll("[data-filtro]").forEach((s) => s.addEventListener("change", () => { location.hash = link({ [s.dataset.filtro]: s.value, pg: "" }); }));
  }

  function trilhaHtml(slugs) {
    return `<div class="trilha"><a href="#/">Início</a>${slugs.map((s) => ` › <a href="#/c/${s}">${esc(nomeCat(s))}</a>`).join("")}</div>`;
  }

  async function paginaProduto(id) {
    const resumo = st.porId.get(id);
    if (!resumo) { app.innerHTML = `<div class="cont vazio">Produto indisponível no momento. <a class="ver-tudo" href="#/c/${destaque()}">Ver vestidos</a></div>`; return; }
    app.innerHTML = `<div class="cont carregando">Carregando…</div>`;
    let p = st.detalhes.get(id);
    if (!p) { p = await json(`p/${id}.json`); st.detalhes.set(id, p); }
    const vs = (p.vs || []).slice().sort((a, b) => ordTam(nomeTam(a.o), nomeTam(b.o)));
    let escolhida = vs.length === 1 && vs[0].q > 0 ? vs[0] : null, qtd = 1;
    const midias = p.img.map((u) => ({ t: "img", u })).concat((p.vid || []).map((v) => ({ t: "vid", u: v })));
    const opcaoNome = vs.length ? Object.keys(vs[0].o)[0] || "Tamanho" : "";
    document.title = `${p.n} | Dona Jojo Kids`;

    app.innerHTML = `<div class="cont">${trilhaHtml(p.t || [])}
      <div class="produto">
        <div class="galeria">
          <div class="miniaturas">${midias.map((m, k) => `<button data-midia="${k}" class="${k ? "" : "on"}" aria-label="Foto ${k + 1}">${m.t === "img" ? `<img src="${esc(m.u.replace("/1544939/", "/1544939/90_"))}" alt="" loading="lazy">` : "▶️"}</button>`).join("")}</div>
          <div class="foto-grande" data-foto></div>
        </div>
        <div class="det">
          <h1>${esc(p.n)}</h1>
          <div class="precos"><span class="preco" data-preco></span><span class="de" data-de></span></div>
          ${vs.length ? `<div class="bloco"><h3>${esc(opcaoNome)}: <span data-tam-nome style="color:var(--rosa)">escolha</span></h3>
            <div class="tam-btns">${vs.map((v, k) => `<button data-var="${k}" ${v.q > 0 ? "" : "disabled title='Esgotado'"}>${esc(nomeTam(v.o))}</button>`).join("")}</div>
            <div class="estoque-msg" data-estq></div></div>` : `<div class="estoque-msg">${p.q > 0 ? (p.q <= 3 ? "Últimas unidades!" : "") : "Esgotado"}</div>`}
          <div class="bloco qtd-linha">
            <div class="qtd-box"><button data-qtd="-1" aria-label="Menos">−</button><span data-qtd-v>1</span><button data-qtd="1" aria-label="Mais">+</button></div>
            <button class="btn" data-add ${!vs.length && p.q <= 0 ? "disabled" : ""}>Adicionar à sacola</button>
          </div>
          <div class="dicas">📏 Compare as medidas da criança com a <b>tabela de medidas</b> nas fotos. Escolha pelo tamanho, não pela idade.</div>
          ${p.d ? `<div class="bloco descricao"><h3>Descrição</h3>${p.d}</div>` : ""}
        </div>
      </div>
      ${relacionados(p)}
    </div>`;

    const foto = $("[data-foto]");
    const mostra = (k) => {
      const m = midias[k];
      foto.innerHTML = m.t === "img" ? `<img src="${esc(m.u)}" alt="${esc(p.n)}">` : `<iframe src="https://www.youtube-nocookie.com/embed/${esc(m.u)}" allowfullscreen title="Vídeo do produto"></iframe>`;
      app.querySelectorAll("[data-midia]").forEach((b) => b.classList.toggle("on", +b.dataset.midia === k));
    };
    mostra(0);
    const preco = () => {
      const v = escolhida || vs[0];
      $("[data-preco]").textContent = brl(v ? v.p : p.p);
      $("[data-de]").textContent = (v ? v.pd : p.pd) ? brl(v ? v.pd : p.pd) : "";
      const limite = escolhida ? escolhida.q : vs.length ? 0 : p.q;
      $("[data-qtd-v]").textContent = qtd;
      if ($("[data-estq]")) $("[data-estq]").textContent = escolhida && escolhida.q <= 3 ? `Só ${escolhida.q} ${escolhida.q === 1 ? "unidade" : "unidades"} neste tamanho!` : "";
      return limite;
    };
    preco();
    app.querySelectorAll("[data-midia]").forEach((b) => b.addEventListener("click", () => mostra(+b.dataset.midia)));
    app.querySelectorAll("[data-var]").forEach((b) => b.addEventListener("click", () => {
      escolhida = vs[+b.dataset.var]; qtd = 1;
      app.querySelectorAll("[data-var]").forEach((x) => x.classList.toggle("on", x === b));
      $("[data-tam-nome]").textContent = nomeTam(escolhida.o); preco();
    }));
    app.querySelectorAll("[data-qtd]").forEach((b) => b.addEventListener("click", () => {
      const lim = preco() || 1; qtd = Math.max(1, Math.min(lim, qtd + +b.dataset.qtd)); preco();
    }));
    $("[data-add]").addEventListener("click", () => {
      if (vs.length && !escolhida) { avisar(`Escolha o ${opcaoNome.toLowerCase()} primeiro`); return; }
      const v = escolhida;
      sacola.add({ id: p.id, v: v ? v.v : "", n: p.n, t: v ? nomeTam(v.o) : "", p: v ? v.p : p.p, q: qtd, max: v ? v.q : p.q, img: p.img[0].replace("/1544939/", "/1544939/180_") });
      avisar("Adicionado à sacola 💖"); abrirSacola(true);
    });
  }

  function relacionados(p) {
    const ultima = (p.t || [])[(p.t || []).length - 1];
    if (!ultima) return "";
    const rel = daCat(ultima).filter((x) => x.id !== p.id && x.q > 0).slice(0, 12);
    return rel.length ? `<section class="secao"><div class="secao-cab"><h2>Você também vai amar</h2><a class="ver-tudo" href="#/c/${ultima}">Ver mais →</a></div><div class="trilho">${rel.map(card).join("")}</div></section>` : "";
  }

  // ------------------------------------------------------------ roteador
  async function rota() {
    const [caminho] = location.hash.replace(/^#/, "").split("?");
    const partes = caminho.split("/").filter(Boolean).map(decodeURIComponent);
    $("[data-menu]").classList.remove("on");
    document.title = "Dona Jojo Kids | Vestidos infantis para festas, daminhas e formaturas";
    try {
      if (partes[0] === "p") await paginaProduto(partes[1]);
      else if (partes[0] === "c") {
        const s = partes.slice(1).join("/");
        const anc = []; let x = s; while (x) { anc.unshift(x); x = x.includes("/") ? x.slice(0, x.lastIndexOf("/")) : ""; }
        paginaLista(nomeCat(s), daCat(s), { slug: s, trilha: trilhaHtml(anc.slice(0, -1)) });
        document.title = `${nomeCat(s)} | Dona Jojo Kids`;
      } else if (partes[0] === "busca") {
        const termo = partes.slice(1).join("/");
        const t = norm(termo).split(/\s+/).filter(Boolean);
        paginaLista(`Busca: “${termo}”`, st.cat.produtos.filter((p) => { const n = norm(p.n); return t.every((w) => n.includes(w)); }));
      } else paginaInicio();
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="cont vazio">Não foi possível carregar esta página. Tente novamente.</div>`;
    }
    if (!location.hash.includes("pg=")) window.scrollTo(0, 0);
    document.querySelectorAll(".menu a").forEach((a) => a.classList.toggle("ativo", location.hash.startsWith(a.getAttribute("href")) && a.getAttribute("href") !== "#/"));
  }

  // ---------------------------------------------------------------- início
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-acao]");
    if (a) {
      const acao = a.dataset.acao;
      if (acao === "sacola") abrirSacola(true);
      if (acao === "fechar-sacola") abrirSacola(false);
      if (acao === "menu") $("[data-menu]").classList.toggle("on");
      if (acao === "finalizar") desenhaSacola("dados");
    }
    if (e.target.matches("[data-veu]")) abrirSacola(false);
    const rm = e.target.closest("[data-rm]");
    if (rm) { sacola.itens.splice(+rm.dataset.rm, 1); sacola.salvar(); desenhaSacola(); }
    const q = e.target.closest("[data-q]");
    if (q) {
      const [k, d] = q.dataset.q.split(":").map(Number); const i = sacola.itens[k];
      i.q = Math.max(1, Math.min(i.max || 99, i.q + d)); sacola.salvar(); desenhaSacola();
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.matches("[data-busca]")) { e.preventDefault(); const t = e.target.q.value.trim(); if (t) location.hash = "#/busca/" + encodeURIComponent(t); }
    if (e.target.matches("[data-form-pedido]")) { e.preventDefault(); enviarPedido(e.target); }
  });
  window.addEventListener("hashchange", rota);

  (async () => {
    $("[data-ano]").textContent = new Date().getFullYear();
    contaSacola();
    try {
      [st.cat, st.loja] = await Promise.all([json("catalogo.json"), json("loja.json").catch(() => ({}))]);
    } catch (e) {
      app.innerHTML = `<div class="cont vazio">A loja está sendo atualizada. Volte em alguns minutos.</div>`; return;
    }
    st.cat.produtos.forEach((p) => st.porId.set(p.id, p));
    st.cat.categorias.forEach((c) => st.cats.set(c.s, c));
    // sacola: retira itens que saíram do catálogo
    sacola.itens = sacola.itens.filter((i) => st.porId.has(i.id)); sacola.salvar();
    const zap = numeroZap();
    if (zap) $("[data-contato]").innerHTML = `WhatsApp: <a href="https://wa.me/${zap}" style="color:var(--rosa);font-weight:800">${esc(st.loja.whatsapp_pedidos)}</a>`;
    menu();
    rota();
  })();
})();
