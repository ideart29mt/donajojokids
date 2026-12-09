# Dona Jojo Kids

Loja online com os produtos do fornecedor Rosa Charmosa, atualizada sozinha.

## Como funciona
- **De hora em hora**, o robô (`robo/atualizar.py`) lê o site do fornecedor e atualiza o estoque de cada tamanho, os preços e os produtos novos.
- **Uma vez por dia**, de madrugada, faz uma varredura completa: todas as páginas e categorias. Produtos que saíram do fornecedor somem da loja.
- **Preço de venda** = custo do fornecedor × 2 + R$ 3,30 (taxa de dropshipping). Para mudar, edite `multiplicador` e `taxa_por_pedido` em `config.json`.
- A loja (pasta `site/`) é publicada no GitHub Pages a cada atualização.

## Pedidos
A cliente monta a sacola e envia o pedido pelo WhatsApp configurado em `config.json` (`whatsapp_pedidos`).
Cada item vem com um código, por exemplo **DJ4511-27645**. O número antes do traço é o produto no fornecedor:
abra `https://www.rosacharmosa.com.br/loja/produto.php?IdProd=4511`, escolha o mesmo tamanho e
finalize com o frete **DROPSHIPPING**. Depois envie a etiqueta e o número do pedido à vendedora pelo WhatsApp.

## Relatórios
Em **Actions → Atualizar loja → (execução) → Artifacts → relatorios** há dois arquivos:
- `relatorio.csv`: uma linha por produto, com categoria, custo, preço Dona Jojo, tamanhos, fotos e status.
- `mudancas.csv`: o que mudou em cada atualização (tamanho esgotou, voltou, produto novo, saiu, preço mudou).

## Atualizar agora
Actions → Atualizar loja → Run workflow (modo `completo` ou `rapido`).
