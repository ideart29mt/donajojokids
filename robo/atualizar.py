"""Robô de sincronização Dona Jojo Kids  <-  Rosa Charmosa.

Uso:
  python robo/atualizar.py completo   # varre o site inteiro (1x por dia)
  python robo/atualizar.py rapido     # só estoque, preços e produtos novos (de hora em hora)

Gera:
  dados_internos/catalogo.json   estado completo (inclui links do fornecedor; não vai para o site)
  dados_internos/relatorio.csv   uma linha por produto (auditoria)
  dados_internos/mudancas.csv    histórico do que mudou em cada execução
  site/dados/catalogo.json       índice leve usado pela loja
  site/dados/p/<id>.json         detalhes de cada produto
"""
from __future__ import annotations

import csv
import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from fornecedor import BASE, PAGINA_INEXISTENTE, Fornecedor, FornecedorIndisponivel, analisa_produto, datalayer, percorre_categoria  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
CONFIG = json.loads((RAIZ / "config.json").read_text(encoding="utf-8"))
INTERNO = RAIZ / "dados_internos"
PUBLICO = RAIZ / "site" / "dados"
IMG_PREFIXO = "https://images.tcdn.com.br/img/img_prod/1544939/"
EXCLUIR_NOME = re.compile(CONFIG.get("excluir_produtos_regex", r"produto de teste"), re.I)


def agora() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def slug(txt: str) -> str:
    t = unicodedata.normalize("NFD", txt or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def preco_loja(custo) -> float | None:
    """Preço Dona Jojo = custo x multiplicador + taxa (config.json)."""
    if custo is None:
        return None
    v = Decimal(str(custo)) * Decimal(str(CONFIG["multiplicador"])) + Decimal(str(CONFIG["taxa_por_pedido"]))
    return float(v.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def bonito(nome: str) -> str:
    pequenas = {"e", "de", "da", "do", "das", "dos", "com", "c/", "em"}
    pal = (nome or "").lower().split()
    return " ".join(p if (i and p in pequenas) else p[:1].upper() + p[1:] for i, p in enumerate(pal))


def miniatura(url: str, tam: int = 180) -> str:
    """O CDN do fornecedor só serve versões menores com prefixo 180_ (450px) e 90_ (300px)."""
    if url.startswith(IMG_PREFIXO):
        return IMG_PREFIXO + f"{tam}_" + url[len(IMG_PREFIXO):]
    return url


# ------------------------------------------------------------------ estado


def carrega_estado() -> dict:
    f = INTERNO / "catalogo.json"
    if f.exists():
        est = json.loads(f.read_text(encoding="utf-8"))
        ps = est.get("produtos", {})
        removidos = [p for p in ps.values() if p.get("removido")]
        if ps and len(removidos) > 0.5 * len(ps):
            print(f"Estado suspeito: {len(removidos)} de {len(ps)} marcados como removidos. Desfazendo a marcação.")
            for p in removidos:
                p.pop("removido", None)
        return est
    return {"produtos": {}, "categorias_nivel1": [], "categorias": {}, "atualizado": None}


def salva_estado(est: dict):
    INTERNO.mkdir(exist_ok=True)
    tmp = INTERNO / "catalogo.json.tmp"
    tmp.write_text(json.dumps(est, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(INTERNO / "catalogo.json")


class Mudancas:
    def __init__(self):
        self.linhas = []

    def add(self, pid, nome, tipo, detalhe=""):
        self.linhas.append([agora(), pid, nome, tipo, detalhe])

    def grava(self):
        if not self.linhas:
            return
        f = INTERNO / "mudancas.csv"
        novo = not f.exists()
        with f.open("a", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            if novo:
                w.writerow(["quando_utc", "id_fornecedor", "produto", "mudanca", "detalhe"])
            w.writerows(self.linhas)


def compara(antigo: dict | None, novo: dict, mud: Mudancas):
    pid, nome = novo["id"], novo["nome"]
    if antigo is None:
        mud.add(pid, nome, "produto novo")
        return
    if antigo.get("removido") and not novo.get("removido"):
        mud.add(pid, nome, "produto voltou")
    if antigo.get("preco_venda") != novo.get("preco_venda"):
        mud.add(pid, nome, "preço do fornecedor", f"{antigo.get('preco_venda')} -> {novo.get('preco_venda')}")
    av = {v["vid"]: v for v in antigo.get("variantes", [])}
    for v in novo.get("variantes", []):
        a = av.get(v["vid"])
        rot = v["nome"] or v["vid"]
        if a is None:
            mud.add(pid, nome, "tamanho novo", rot)
        elif a.get("disponivel") and not v.get("disponivel"):
            mud.add(pid, nome, "esgotou", rot)
        elif not a.get("disponivel") and v.get("disponivel"):
            mud.add(pid, nome, "voltou ao estoque", rot)
    for vid in set(av) - {v["vid"] for v in novo.get("variantes", [])}:
        mud.add(pid, nome, "tamanho removido", av[vid].get("nome") or vid)
    if len(antigo.get("imagens", [])) != len(novo.get("imagens", [])):
        mud.add(pid, nome, "fotos alteradas", f"{len(antigo.get('imagens', []))} -> {len(novo.get('imagens', []))}")


def aplica_cartao(p: dict, cartao: dict):
    """Atualiza estoque e preço das variantes com os dados do cartão da listagem."""
    por_vid = {v["vid"]: v for v in cartao["variantes"]}
    for v in p.get("variantes", []):
        c = por_vid.get(v["vid"])
        if c is None:
            continue
        v["estoque"] = c["estoque"]
        if c["estoque"] is not None:
            v["disponivel"] = c["estoque"] > 0
        if c["preco"] is not None:
            v["preco_venda"] = c["preco"]
    if p.get("variantes"):
        p["disponivel"] = any(v["disponivel"] for v in p["variantes"])


# ------------------------------------------------------------------- modos


def modo_completo(forn: Fornecedor, est: dict, mud: Mudancas):
    urls = forn.urls_sitemap()
    print(f"sitemap: {len(urls)} URLs")

    def baixa(u):
        try:
            html, final = forn.get(u)
            return u, html, final, None
        except FornecedorIndisponivel:
            raise
        except Exception as e:  # noqa: BLE001
            return u, None, None, str(e)

    produtos, categorias, falhas = {}, [], []
    for u, html, final, erro in forn.mapa(baixa, urls):
        if erro:
            falhas.append(u)
            continue
        p = analisa_produto(u, html, final)
        if p:
            produtos[p["id"]] = p
            continue
        dl = datalayer(html) or {}
        if dl.get("pageCategory") == "catalogo":
            categorias.append({"url": u, "nome": dl.get("category"), "id": str(dl.get("idCategory")), "nivel": dl.get("levelCategory")})
    print(f"produtos nas páginas: {len(produtos)}  categorias: {len(categorias)}  falhas: {len(falhas)}")
    if len(falhas) > 0.05 * len(urls):
        raise SystemExit("Muitas falhas de acesso ao fornecedor; nada foi alterado.")

    # percorre todas as categorias (com paginação): estoque por tamanho e produtos fora do sitemap
    membros: dict[str, set] = {}
    extras = {}
    listas = forn.mapa(lambda c: (c, percorre_categoria(forn, c["url"])), categorias)
    for cat, lista in listas:
        for card in lista["cartoes"]:
            membros.setdefault(card["id"], set()).add(cat["id"])
            if card["id"] in produtos:
                aplica_cartao(produtos[card["id"]], card)
            elif card["url"]:
                extras[card["id"]] = card
    for pid, card in extras.items():
        u, html, final, erro = baixa(card["url"])
        p = analisa_produto(u, html, final) if html else None
        if p:
            aplica_cartao(p, card)
            produtos[p["id"]] = p
    print(f"produtos só nas listagens: {len(extras)}  total: {len(produtos)}")

    for pid, p in produtos.items():
        p["categorias_ids"] = sorted(membros.get(pid, set()))
        p["visto_em"] = agora()
        compara(est["produtos"].get(pid), p, mud)
    for pid, antigo in est["produtos"].items():
        if pid not in produtos and not antigo.get("removido"):
            antigo["removido"] = True
            mud.add(pid, antigo["nome"], "saiu do fornecedor")
            produtos[pid] = antigo
        elif pid not in produtos:
            produtos[pid] = antigo

    est["produtos"] = produtos
    est["categorias"] = {c["id"]: c for c in categorias}
    est["categorias_nivel1"] = [c["url"] for c in categorias if c["nivel"] == 1]


def modo_rapido(forn: Fornecedor, est: dict, mud: Mudancas):
    if not est["categorias_nivel1"]:
        print("Sem estado anterior: executando o modo completo.")
        return modo_completo(forn, est, mud)
    produtos = est["produtos"]
    vistos, novos = set(), {}
    for lista in forn.mapa(lambda u: percorre_categoria(forn, u), est["categorias_nivel1"]):
        for card in lista["cartoes"]:
            vistos.add(card["id"])
            p = produtos.get(card["id"])
            if p is None or p.get("removido"):
                novos[card["id"]] = card
                continue
            antes = json.loads(json.dumps(p))
            aplica_cartao(p, card)
            compara(antes, p, mud)

    # páginas a abrir: produtos novos, sem tamanhos (estoque só na página) e os não vistos nas listagens
    abrir = {pid: c["url"] for pid, c in novos.items() if c["url"]}
    for pid, p in produtos.items():
        if p.get("removido"):
            continue
        if not p.get("variantes") or pid not in vistos:
            abrir.setdefault(pid, p.get("url_final") or p["url"])

    def baixa(item):
        pid, u = item
        try:
            html, final = forn.get(u)
            return pid, u, analisa_produto(u, html, final), final, None
        except FornecedorIndisponivel:
            raise
        except Exception as e:  # noqa: BLE001
            return pid, u, None, None, str(e)

    for pid, u, p, final, erro in forn.mapa(baixa, list(abrir.items())):
        if erro:
            continue  # tenta de novo na próxima execução
        antigo = produtos.get(pid)
        if p is None:
            if PAGINA_INEXISTENTE not in (final or ""):
                continue  # página diferente do esperado: não remove
            if antigo and not antigo.get("removido"):
                antigo["removido"] = True
                mud.add(pid, antigo["nome"], "saiu do fornecedor")
            continue
        if pid in novos:
            aplica_cartao(p, novos[pid])
        elif antigo:
            # mantém o estoque por tamanho vindo das listagens
            est_ant = {v["vid"]: v.get("estoque") for v in antigo.get("variantes", [])}
            for v in p["variantes"]:
                if v.get("estoque") is None and v["vid"] in est_ant and v["disponivel"]:
                    v["estoque"] = est_ant[v["vid"]]
            p["categorias_ids"] = antigo.get("categorias_ids", [])
        p["visto_em"] = agora()
        compara(antigo, p, mud)
        produtos[pid] = p
    print(f"listagens: {len(vistos)} produtos vistos; páginas abertas: {len(abrir)}; novos: {len(novos)}")


# --------------------------------------------------------- saída para a loja


def publica(est: dict):
    PUBLICO.mkdir(parents=True, exist_ok=True)
    pasta_p = PUBLICO / "p"
    pasta_p.mkdir(exist_ok=True)

    # árvore de categorias a partir das trilhas dos produtos
    cats: dict[str, dict] = {}
    for p in est["produtos"].values():
        if p.get("removido"):
            continue
        pai = None
        for nome in p.get("trilha") or []:
            s = slug(nome) if pai is None else f"{pai}/{slug(nome)}"
            if s not in cats:
                cats[s] = {"s": s, "n": bonito(nome), "pai": pai, "nivel": s.count("/") + 1, "q": 0}
            pai = s
    nome_para_slug = {}
    for s, c in cats.items():
        nome_para_slug.setdefault(c["n"].lower(), s)
    id_para_slug = {}
    for cid, c in est.get("categorias", {}).items():
        s = nome_para_slug.get(bonito(c.get("nome") or "").lower())
        if s:
            id_para_slug[cid] = s

    indice, ok_ids, pendentes = [], set(), []
    for pid, p in sorted(est["produtos"].items(), key=lambda kv: -int(kv[0])):
        if p.get("removido") or EXCLUIR_NOME.search(p["nome"]):
            continue
        if not p.get("imagens"):
            pendentes.append((pid, p["nome"], "sem foto"))
            continue
        trilha = []
        pai = None
        for nome in p.get("trilha") or []:
            s = slug(nome) if pai is None else f"{pai}/{slug(nome)}"
            trilha.append(s)
            pai = s
        todas = set(trilha) | {id_para_slug[c] for c in p.get("categorias_ids", []) if c in id_para_slug}
        for s in list(todas):  # inclui os ancestrais
            while s and "/" in s:
                s = s.rsplit("/", 1)[0]
                todas.add(s)
        for s in todas:
            if s in cats:
                cats[s]["q"] += 1

        variantes = []
        for v in p.get("variantes", []):
            custo = v.get("preco_venda") or p.get("preco_venda")
            cheio = v.get("preco") or p.get("preco")
            variantes.append(
                {
                    "v": v["vid"],
                    "o": v["opcoes"],
                    "q": (v["estoque"] if v.get("estoque") is not None else (1 if v["disponivel"] else 0)) if v["disponivel"] else 0,
                    "p": preco_loja(custo),
                    "pd": preco_loja(cheio) if cheio and custo and cheio > custo else None,
                }
            )
        preco = preco_loja(p.get("preco_venda"))
        preco_de = preco_loja(p["preco"]) if p.get("preco") and p.get("preco_venda") and p["preco"] > p["preco_venda"] else None
        if variantes:
            disponiveis = [v for v in variantes if v["q"] > 0]
            estoque_total = sum(v["q"] for v in variantes)
            tamanhos = [next(iter(v["o"].values()), "") for v in disponiveis]
        else:
            estoque_total = p.get("estoque") if p.get("estoque") is not None else (1 if p.get("disponivel") else 0)
            tamanhos = []
        marca = p.get("marca") if p.get("marca") and "rosa charmosa" not in p["marca"].lower() else None

        detalhe = {
            "id": pid,
            "n": p["nome"],
            "t": trilha,
            "c": sorted(todas),
            "p": preco,
            "pd": preco_de,
            "img": p["imagens"],
            "vid": p.get("videos", []),
            "d": p.get("descricao_html", ""),
            "m": marca,
            "vs": variantes,
            "q": estoque_total,
        }
        (pasta_p / f"{pid}.json").write_text(json.dumps(detalhe, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        indice.append(
            {
                "id": pid,
                "n": p["nome"],
                "c": sorted(todas),
                "p": preco,
                "pd": preco_de,
                "i": miniatura(p["imagens"][0]),
                "i2": miniatura(p["imagens"][1]) if len(p["imagens"]) > 1 else None,
                "tm": list(dict.fromkeys(tamanhos)),
                "q": estoque_total,
                "v": 1 if p.get("videos") else 0,
                "ord": int(pid),
            }
        )
        ok_ids.add(pid)

    for f in pasta_p.glob("*.json"):
        if f.stem not in ok_ids:
            f.unlink()
    saida = {
        "atualizado": agora(),
        "categorias": sorted(cats.values(), key=lambda c: (c["nivel"], -c["q"])),
        "produtos": indice,
    }
    (PUBLICO / "catalogo.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    loja = {k: CONFIG.get(k) for k in ("nome_loja", "whatsapp_pedidos", "categoria_destaque")}
    (PUBLICO / "loja.json").write_text(json.dumps(loja, ensure_ascii=False), encoding="utf-8")
    return indice, pendentes


def relatorio(est: dict, pendentes):
    pend = {pid: motivo for pid, _, motivo in pendentes}
    with (INTERNO / "relatorio.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(
            ["id_fornecedor", "produto", "categoria", "subcategoria", "url_fornecedor", "custo", "custo_cheio",
             "preco_dona_jojo", "variacoes", "tamanhos_disponiveis", "estoque_total", "fotos", "videos",
             "descricao", "status"]
        )
        for pid, p in sorted(est["produtos"].items(), key=lambda kv: int(kv[0])):
            trilha = p.get("trilha") or []
            vs = p.get("variantes", [])
            disp = [v["nome"] for v in vs if v.get("disponivel")]
            estq = sum(v.get("estoque") or 0 for v in vs) if vs else p.get("estoque")
            if p.get("removido"):
                status = "SAIU DO FORNECEDOR"
            elif EXCLUIR_NOME.search(p["nome"]):
                status = "EXCLUÍDO (teste)"
            elif pid in pend:
                status = "PENDENTE: " + pend[pid]
            elif not p.get("descricao_html"):
                status = "PUBLICADO (sem descrição)"
            else:
                status = "PUBLICADO"
            w.writerow(
                [pid, p["nome"], trilha[0] if trilha else "", " > ".join(trilha[1:]), p.get("url_final") or p["url"],
                 p.get("preco_venda"), p.get("preco"), preco_loja(p.get("preco_venda")), len(vs), "; ".join(disp),
                 estq, len(p.get("imagens", [])), len(p.get("videos", [])), "sim" if p.get("descricao_html") else "PENDENTE", status]
            )


def main():
    modo = (sys.argv[1] if len(sys.argv) > 1 else "rapido").lower()
    forn = Fornecedor(workers=int(os.environ.get("WORKERS", CONFIG.get("acessos_simultaneos", 4))))
    est = carrega_estado()
    mud = Mudancas()
    ativos_antes = sum(1 for p in est["produtos"].values() if not p.get("removido"))
    if modo == "publicar":
        if not est["produtos"]:
            raise SystemExit("Sem dados salvos para publicar; rode o modo completo.")
        print("Só republicando a loja com os dados salvos.")
    elif modo == "completo":
        modo_completo(forn, est, mud)
    else:
        modo_rapido(forn, est, mud)
    ativos_depois = sum(1 for p in est["produtos"].values() if not p.get("removido"))
    if modo != "publicar" and ativos_antes and ativos_depois < 0.9 * ativos_antes:
        raise SystemExit(f"Trava de segurança: produtos ativos cairiam de {ativos_antes} para {ativos_depois}. Nada foi salvo.")
    if modo != "publicar":
        est["atualizado"] = agora()
        salva_estado(est)
    indice, pendentes = publica(est)
    relatorio(est, pendentes)
    mud.grava()
    print(f"loja: {len(indice)} produtos publicados; {len(pendentes)} pendentes; {len(mud.linhas)} mudanças registradas")


if __name__ == "__main__":
    main()
