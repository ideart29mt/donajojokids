"""Leitura do site do fornecedor (Rosa Charmosa, plataforma Tray).

Só lê páginas públicas, as mesmas que um visitante vê.
"""
from __future__ import annotations

import html as htmlmod
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

BASE = "https://www.rosacharmosa.com.br"
SITEMAP_INDEX = BASE + "/sitemap.xml"
PAGINA_INEXISTENTE = "sem-resultados-na-busca"
UA = "Mozilla/5.0 (compatible; DonaJojoKids-Sync/1.0)"


class FornecedorIndisponivel(RuntimeError):
    """O site do fornecedor está bloqueando ou fora do ar: nada deve ser alterado."""


class Fornecedor:
    def __init__(self, workers: int = 3, pausa: float = 0.25, limite_falhas: int = 25):
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9"})
        self.workers = workers
        self.pausa = pausa
        self.falhas = 0
        self.sucessos = 0
        self.limite_falhas = limite_falhas

    def get(self, url: str) -> tuple[str, str]:
        """Devolve (html, url_final). O site usa ISO-8859-1/Windows-1252.
        Qualquer resposta que não seja 200 conta como falha (nunca como "produto removido")."""
        if self.falhas >= self.limite_falhas and self.falhas > self.sucessos:
            raise FornecedorIndisponivel("Fornecedor bloqueando ou fora do ar; execução interrompida sem alterar nada.")
        ultimo = None
        for tentativa in range(3):
            try:
                r = self.s.get(url, timeout=(10, 25))
                if r.status_code != 200:
                    raise requests.HTTPError(f"HTTP {r.status_code}")
                html = r.content.decode("cp1252", errors="replace")
                if "dataLayer" not in html and PAGINA_INEXISTENTE not in r.url and "<loc>" not in html:
                    raise requests.HTTPError("resposta sem conteúdo da loja (possível bloqueio)")
                self.sucessos += 1
                if self.pausa:
                    time.sleep(self.pausa)
                return html, r.url
            except requests.RequestException as e:
                ultimo = e
                time.sleep(3 * (tentativa + 1))
        self.falhas += 1
        raise RuntimeError(f"Falha ao abrir {url}: {ultimo}")

    def mapa(self, func, itens):
        with ThreadPoolExecutor(self.workers) as ex:
            return list(ex.map(func, itens))

    def urls_sitemap(self) -> list[str]:
        idx, _ = self.get(SITEMAP_INDEX)
        urls = []
        for sm in re.findall(r"<loc>\s*([^<]+?)\s*</loc>", idx):
            xml, _ = self.get(sm)
            urls += re.findall(r"<loc>\s*([^<]+?)\s*</loc>", xml)
        return list(dict.fromkeys(u.strip() for u in urls))


# ---------------------------------------------------------------- análise


def datalayer(html: str) -> dict | None:
    """Extrai o primeiro objeto de `dataLayer = [...]` contando colchetes."""
    m = re.search(r"dataLayer\s*=\s*\[", html)
    if not m:
        return None
    ini = m.end() - 1
    prof, em_str, esc = 0, False, False
    for i in range(ini, len(html)):
        c = html[i]
        if em_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                em_str = False
            continue
        if c == '"':
            em_str = True
        elif c in "[{":
            prof += 1
        elif c in "]}":
            prof -= 1
            if prof == 0:
                try:
                    return json.loads(html[ini : i + 1])[0]
                except (ValueError, IndexError):
                    return None
    return None


def corrige_acentos(s: str) -> str:
    """'LilÃ¡s' -> 'Lilás' (texto UTF-8 lido como Latin-1)."""
    if not s or "Ã" not in s:
        return s
    try:
        return s.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return s


def opcoes_do_nome(nome_sku: str) -> dict[str, str]:
    """'Tamanho: 4 | Cor: Vermelho' -> {'Tamanho': '4', 'Cor': 'Vermelho'}"""
    out = {}
    for parte in (nome_sku or "").split("|"):
        if ":" in parte:
            k, v = parte.split(":", 1)
            out[k.strip()] = v.strip()
    return out


def _preco(v) -> float | None:
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


TERMOS_FORNECEDOR = re.compile(r"rosa\s*charmosa|whats\s*app|\(\d{2}\)\s*\d{4,5}-?\d{4}", re.I)


def limpa_descricao(fragmento_html: str) -> tuple[str, list[str]]:
    """Remove estilos do editor e linhas que citam o fornecedor ou contatos dele.
    Devolve (html_limpo, linhas_removidas)."""
    soup = BeautifulSoup(fragmento_html or "", "html.parser")
    removidas = []
    for tag in soup.find_all(True):
        for att in ("style", "class", "lang", "face", "color", "size", "id"):
            tag.attrs.pop(att, None)
    for tag in soup.find_all(["span", "font"]):
        tag.unwrap()
    for tag in soup.find_all(["p", "li", "div", "h1", "h2", "h3", "h4"]):
        texto = tag.get_text(" ", strip=True)
        if TERMOS_FORNECEDOR.search(texto):
            removidas.append(texto)
            tag.decompose()
        elif not texto.replace("\xa0", "").strip() and not tag.find("img"):
            tag.decompose()
    limpo = re.sub(r"\n\s*\n+", "\n", str(soup)).strip()
    return limpo, removidas


def analisa_produto(url: str, html: str, url_final: str) -> dict | None:
    """Página de produto -> dicionário. None se não for página de produto."""
    if PAGINA_INEXISTENTE in url_final:
        return None
    dl = datalayer(html)
    if not dl or dl.get("pageCategory") != "Produto":
        return None
    soup = BeautifulSoup(html, "html.parser")
    pid = str(dl.get("idProduct"))

    imagens = []
    gal = soup.select_one("#imagem-principal")
    if gal:
        for img in gal.select("img"):
            src = img.get("data-src") or img.get("src")
            if src:
                src = "https:" + src if src.startswith("//") else src
                if src not in imagens:
                    imagens.append(src)
    if not imagens and dl.get("urlImage") and "/img_prod/1544939/" in dl["urlImage"] and "?" not in dl["urlImage"]:
        imagens.append(dl["urlImage"])

    videos = []
    for m in soup.select('meta[property="og:video"]'):
        mm = re.search(r"(?:embed/|watch\?v=|youtu\.be/)([\w-]{6,})", m.get("content", ""))
        if mm and mm.group(1) not in videos:
            videos.append(mm.group(1))

    desc_html, desc_removidas = "", []
    for sec in soup.select(".section-box"):
        titulo = sec.select_one(".title")
        if titulo and "descri" in titulo.get_text().lower():
            corpo = sec.select_one(".board_htm")
            if corpo:
                desc_html, desc_removidas = limpa_descricao(corpo.decode_contents())
            break

    estoque_ficha = None
    ficha = soup.select_one("#ficha")
    if ficha:
        for tr in ficha.select("tr"):
            tds = [td.get_text(strip=True) for td in tr.select("td")]
            if len(tds) == 2 and tds[0].lower() == "estoque":
                try:
                    estoque_ficha = int(tds[1])
                except ValueError:
                    pass

    trilha = [b.get("name") for b in dl.get("breadcrumbDetails") or [] if b.get("name")]
    if not trilha:
        trilha = [a.get_text(strip=True) for a in soup.select(".breadcrumb a") if a.get_text(strip=True) != "Home"]

    variantes = []
    for s in dl.get("listSku") or []:
        vid = str(s.get("idSku", "")).split("-")[-1]
        variantes.append(
            {
                "vid": vid,
                "nome": s.get("nameSku", ""),
                "opcoes": opcoes_do_nome(s.get("nameSku", "")),
                "ref": (s.get("reference") or "").strip(),
                "preco": _preco(s.get("price")),
                "preco_venda": _preco(s.get("sellPrice")),
                "disponivel": s.get("availability") == "YES",
                "estoque": None,  # vem das listagens
            }
        )

    return {
        "id": pid,
        "nome": (dl.get("nameProduct") or "").strip(),
        "url": url,
        "url_final": url_final,
        "categoria": dl.get("category"),
        "trilha": trilha,
        "marca": dl.get("brand"),
        "ref": (dl.get("reference") or "").strip(),
        "preco": _preco(dl.get("price")),
        "preco_venda": _preco(dl.get("priceSell")),
        "promocao": dl.get("promotion") == "YES",
        "disponivel": dl.get("availability") == "YES",
        "estoque": estoque_ficha,
        "imagens": imagens,
        "videos": videos,
        "descricao_html": desc_html,
        "descricao_linhas_removidas": desc_removidas,
        "variantes": variantes,
    }


def analisa_listagem(html: str) -> tuple[dict, list[dict], bool]:
    """Página de categoria -> (dataLayer, cartões, tem_proxima_pagina)."""
    dl = datalayer(html) or {}
    soup = BeautifulSoup(html, "html.parser")
    cartoes = []
    for form in soup.select("form.list-variants[data-id]"):
        card = form.find_parent(class_="product")
        link = card.select_one("a[href]") if card else None
        bruto = htmlmod.unescape(form.get("data-variants") or "")
        try:
            vars_ = json.loads(bruto) if bruto.strip() else []
        except ValueError:
            vars_ = []
        variantes = []
        for v in vars_:
            try:
                est = int(v.get("stock"))
            except (TypeError, ValueError):
                est = None
            preco = v.get("price", {}).get("price") if isinstance(v.get("price"), dict) else v.get("price")
            variantes.append(
                {
                    "vid": str(v.get("id")),
                    "estoque": est,
                    "opcao": corrige_acentos(str(v.get("option") or "")),
                    "opcao2": corrige_acentos(str(v.get("option2") or "")),
                    "preco": _preco(preco),
                }
            )
        cartoes.append(
            {
                "id": str(form["data-id"]),
                "url": urljoin(BASE, link["href"]) if link else None,
                "variantes": variantes,
            }
        )
    tem_proxima = any("próxima" in a.get_text().lower() for a in soup.select("a"))
    return dl, cartoes, tem_proxima


def percorre_categoria(forn: Fornecedor, url_cat: str, max_paginas: int = 300) -> dict:
    """Percorre todas as páginas (?pg=N) de uma categoria."""
    vistos, cartoes, paginas, nome, nivel = set(), [], 0, None, None
    for pg in range(1, max_paginas + 1):
        sep = "&" if "?" in url_cat else "?"
        html, final = forn.get(f"{url_cat}{sep}pg={pg}")
        dl, cs, prox = analisa_listagem(html)
        if pg == 1:
            nome, nivel = dl.get("category"), dl.get("levelCategory")
        paginas += 1
        novos = [c for c in cs if c["id"] not in vistos]
        for c in novos:
            vistos.add(c["id"])
            cartoes.append(c)
        if not novos or not prox:
            break
    return {"url": url_cat, "nome": nome, "nivel": nivel, "paginas": paginas, "cartoes": cartoes}
